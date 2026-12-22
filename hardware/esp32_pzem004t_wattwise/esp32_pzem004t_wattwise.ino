/*
 * WattWise — ESP32 + PZEM-004T v3 Smart Energy Monitor Firmware
 *
 * SAFETY & LEGAL WARNING (MANDATORY):
 * 1. A LICENSED ELECTRICIAN MUST perform all mains AC wiring inside your distribution board.
 * 2. NEVER tamper with, open, unseal, or modify the official TNEB / TANGEDCO EB energy meter.
 * 3. Install the split-core Current Transformer (CT) clamp ONLY on the consumer-side Live (Phase)
 *    wire AFTER the main isolator / MCB inside your home distribution box.
 *
 * Features:
 * - Reads PZEM-004T v3 every 3 seconds (within 2-5s target) via UART2 (GPIO16/17).
 * - Computes 1-minute averages (watts, voltage, current, pf, kwh_total).
 * - Syncs IST timestamps via NTP (UTC+5:30).
 * - Sends HTTPS POST with X-API-Key header to WattWise FastAPI backend.
 * - Offline ring/append buffer on LittleFS (/offline_queue.jsonl) flushed upon reconnect.
 * - Configurable local CORRECTION_FACTOR (or server-side correction_factor).
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <PZEM004Tv30.h>
#include <time.h>

// ===================== USER CONFIGURATION =====================
const char* WIFI_SSID         = "YOUR_HOME_WIFI_SSID";
const char* WIFI_PASSWORD     = "YOUR_HOME_WIFI_PASSWORD";

// Replace with your WattWise backend HTTPS URL
const char* API_ENDPOINT      = "https://your-wattwise-server.example.com/api/telemetry/ingest";
// Copy your meter_api_key from WattWise -> Settings
const char* METER_API_KEY     = "ww_paste_your_meter_api_key_here";

// Set false if server applies correction_factor, or set local multiplier here
const float LOCAL_CORRECTION_FACTOR = 1.00f;
const bool  SERVER_APPLIES_CORRECTION = true;

// PZEM-004T v3 UART2 pins (ESP32)
#define PZEM_RX_PIN 16
#define PZEM_TX_PIN 17

// Sampling & upload intervals
const unsigned long SAMPLE_INTERVAL_MS = 3000;   // Read every 3 seconds (2-5s range)
const unsigned long AVG_WINDOW_MS      = 60000;  // Send 1-minute average

// Root CA certificate (replace with your server's Root CA in production!)
// For local testing with self-signed TLS, use client.setInsecure() ONLY on trusted LAN.
const char* ROOT_CA = nullptr;

// NTP (India Standard Time: UTC +5:30 = 19800 seconds)
const long  GMT_OFFSET_SEC = 19800;
const int   DAYLIGHT_OFFSET_SEC = 0;
const char* NTP_SERVER_1 = "pool.ntp.org";
const char* NTP_SERVER_2 = "time.google.com";

const char* OFFLINE_QUEUE_PATH = "/offline_queue.jsonl";
const size_t MAX_OFFLINE_BYTES = 256 * 1024; // 256 KB cap
// ==============================================================

PZEM004Tv30 pzem(Serial2, PZEM_RX_PIN, PZEM_TX_PIN);

unsigned long lastSampleMs = 0;
unsigned long windowStartMs = 0;

double sumWatts = 0.0;
double sumVoltage = 0.0;
double sumCurrent = 0.0;
double sumPf = 0.0;
float  lastKwhTotal = 0.0f;
int    sampleCount = 0;

String getIsoTimestamp() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo, 2000)) {
    // Fallback if NTP hasn't synced yet
    return "";
  }
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%S+05:30", &timeinfo);
  return String(buf);
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("Wi-Fi connected. IP: ");
    Serial.println(WiFi.localIP());
    configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, NTP_SERVER_1, NTP_SERVER_2);
  } else {
    Serial.println("Wi-Fi offline; readings will be buffered in LittleFS.");
  }
}

bool postPayload(const String& jsonPayload) {
  if (WiFi.status() != WL_CONNECTED) return false;

  WiFiClientSecure client;
  if (ROOT_CA != nullptr) {
    client.setCACert(ROOT_CA);
  } else {
    // Replace with ROOT_CA for production certificate pinning
    client.setInsecure();
  }

  HTTPClient http;
  if (!http.begin(client, API_ENDPOINT)) {
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-API-Key", METER_API_KEY);
  http.setTimeout(8000);

  int code = http.POST(jsonPayload);
  http.end();
  if (code >= 200 && code < 300) {
    Serial.printf("POST OK (%d)\n", code);
    return true;
  }
  Serial.printf("POST failed (%d)\n", code);
  return false;
}

void appendOfflineQueue(const String& jsonPayload) {
  File f = LittleFS.open(OFFLINE_QUEUE_PATH, FILE_APPEND);
  if (!f) {
    Serial.println("LittleFS open append failed");
    return;
  }
  if (f.size() > MAX_OFFLINE_BYTES) {
    f.close();
    Serial.println("Offline queue full; dropping oldest overflow or rotating.");
    LittleFS.remove(OFFLINE_QUEUE_PATH);
    f = LittleFS.open(OFFLINE_QUEUE_PATH, FILE_APPEND);
    if (!f) return;
  }
  f.println(jsonPayload);
  f.close();
  Serial.println("Buffered reading offline to LittleFS.");
}

void flushOfflineQueue() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (!LittleFS.exists(OFFLINE_QUEUE_PATH)) return;

  File f = LittleFS.open(OFFLINE_QUEUE_PATH, FILE_READ);
  if (!f) return;

  std::vector<String> remaining;
  bool uploadFailed = false;
  while (f.available()) {
    String line = f.readStringUntil('\n');
    line.trim();
    if (line.length() == 0) continue;
    if (!uploadFailed && postPayload(line)) {
      delay(50);
    } else {
      uploadFailed = true;
      remaining.push_back(line);
    }
  }
  f.close();

  if (remaining.empty()) {
    LittleFS.remove(OFFLINE_QUEUE_PATH);
    Serial.println("Offline queue flushed completely.");
  } else {
    File wf = LittleFS.open(OFFLINE_QUEUE_PATH, FILE_WRITE);
    if (wf) {
      for (const String& item : remaining) {
        wf.println(item);
      }
      wf.close();
    }
  }
}

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, PZEM_RX_PIN, PZEM_TX_PIN);

  if (!LittleFS.begin(true)) {
    Serial.println("LittleFS mount failed!");
  }

  connectWiFi();
  windowStartMs = millis();
  lastSampleMs = millis();
}

void loop() {
  unsigned long now = millis();

  if (now - lastSampleMs >= SAMPLE_INTERVAL_MS) {
    lastSampleMs = now;

    float v = pzem.voltage();
    float c = pzem.current();
    float w = pzem.power();
    float e = pzem.energy();
    float pf = pzem.pf();

    if (!isnan(w) && !isnan(v) && !isnan(e)) {
      sumWatts   += (w * LOCAL_CORRECTION_FACTOR);
      sumVoltage += v;
      sumCurrent += c;
      sumPf      += isnan(pf) ? 0.95f : pf;
      lastKwhTotal = e * LOCAL_CORRECTION_FACTOR;
      sampleCount++;
    } else {
      Serial.println("PZEM read NaN — check split-core CT & 230V reference.");
    }
  }

  if (now - windowStartMs >= AVG_WINDOW_MS) {
    windowStartMs = now;

    if (sampleCount > 0) {
      float avgWatts   = (float)(sumWatts / sampleCount);
      float avgVoltage = (float)(sumVoltage / sampleCount);
      float avgCurrent = (float)(sumCurrent / sampleCount);
      float avgPf      = (float)(sumPf / sampleCount);

      String ts = getIsoTimestamp();
      String payload = "{";
      if (ts.length() > 0) {
        payload += "\"timestamp\":\"" + ts + "\",";
      }
      payload += "\"watts\":" + String(avgWatts, 2) + ",";
      payload += "\"voltage\":" + String(avgVoltage, 1) + ",";
      payload += "\"current\":" + String(avgCurrent, 2) + ",";
      payload += "\"pf\":" + String(avgPf, 2) + ",";
      payload += "\"kwh_total\":" + String(lastKwhTotal, 4) + ",";
      payload += "\"is_simulated\":false,";
      payload += "\"source\":\"esp32\",";
      payload += "\"raw_uncorrected\":" + String(SERVER_APPLIES_CORRECTION ? "true" : "false");
      payload += "}";

      connectWiFi();
      if (postPayload(payload)) {
        flushOfflineQueue();
      } else {
        appendOfflineQueue(payload);
      }
    }

    sumWatts = 0.0;
    sumVoltage = 0.0;
    sumCurrent = 0.0;
    sumPf = 0.0;
    sampleCount = 0;
  }
}
