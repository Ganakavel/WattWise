# WattWise Hardware Wiring & Safety Guide (ESP32 + PZEM-004T v3)

> **CRITICAL SAFETY & LEGAL NOTICE**
> - **A licensed electrician MUST perform the mains AC installation.** Working inside a 230V AC distribution board carries severe risk of electrocution and fire.
> - **NEVER tamper with, open, unseal, or modify the TNEB / TANGEDCO EB meter.** Tampering with the utility meter or its seals is illegal and unsafe.
> - Always install the **split-core Current Transformer (CT)** clamp **only on the consumer side** (downstream of your main MCB/isolator inside your home distribution box).

---

## Bill of Materials
1. **ESP32 DevKit v1** (Wi-Fi + LittleFS flash storage)
2. **PZEM-004T v3.0** AC Power Meter module with **100A split-core CT clamp** (non-invasive!)
3. **5V USB power supply** for the ESP32
4. Insulated enclosure for the PZEM-004T v3 module (mounted cleanly inside/beside the DB by a licensed electrician)

## Low-Voltage UART Wiring (ESP32 ↔ PZEM-004T v3)
*Note: PZEM-004T v3 optocouplers require 5V or 3.3V-tolerant logic; many users power PZEM TTL `5V` from ESP32 `VIN` (5V) with a simple 1kΩ/2kΩ voltage divider on PZEM `TX -> ESP32 RX` (GPIO16) to keep GPIO at 3.3V.*

| PZEM-004T v3 Pin | ESP32 Pin | Notes |
|---|---|---|
| **VCC (5V TTL)** | `VIN` (5V) | Powers the optocoupled TTL interface |
| **GND** | `GND` | Common low-voltage reference |
| **TX** | `GPIO16` (RX2) | Use 3.3V level shifting / resistor divider |
| **RX** | `GPIO17` (TX2) | ESP32 UART2 TX |

## Mains Side (LICENSED ELECTRICIAN ONLY)
1. Switch **OFF** the main DP isolator / RCCB and verify zero voltage with a calibrated multimeter.
2. Clamp the **split-core CT** around the **single Live (Phase)** incoming consumer cable *after* the main isolator (do **not** clamp both Live and Neutral together, and do **not** touch the TNEB meter seals).
3. Connect the PZEM-004T v3 voltage sense terminals across **Live** and **Neutral** protected by a 2A/6A MCB.
4. Close the distribution enclosure before restoring power.

## Firmware Setup
1. Install Arduino libraries: `PZEM004Tv30` (by Jakub Mandula), `LittleFS` (built into ESP32 core).
2. Open `esp32_pzem004t_wattwise.ino`, fill in:
   - `WIFI_SSID` / `WIFI_PASSWORD`
   - `API_ENDPOINT` (`https://<your-host>/api/telemetry/ingest`)
   - `METER_API_KEY` (from **WattWise → Settings**)
3. Flash to ESP32 and verify readings appear live in **WattWise → Live usage** (and calibrate `correction_factor` in Settings if comparing against your TNEB meter).
