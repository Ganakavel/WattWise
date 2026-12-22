"""
WattWise Hardware Telemetry Simulator
Sends realistic Tamil Nadu household 1-minute smart-meter readings (is_simulated=True)
to the WattWise FastAPI backend via POST /api/telemetry/ingest with X-API-Key.

Usage:
    python simulator/simulate_meter.py --api-key ww_your_key_here --url http://127.0.0.1:8000 --interval 5 --count 10
"""

import argparse
import math
import random
import time
from datetime import datetime, timedelta, timezone

import httpx

IST = timezone(timedelta(hours=5, minutes=30))


def realistic_tn_home_watts(hour: int) -> float:
    """Model a typical Tamil Nadu home load curve (fridge + router baseline + AC/fan/geyser)."""
    baseline = 210.0  # Fridge compressor cycle + Wi-Fi router + standby
    if 6 <= hour < 8:
        # Morning geyser + kitchen mixer/kettle
        baseline += random.uniform(900, 1850)
    elif 8 <= hour < 13:
        # Fans + WFH electronics + washing machine occasional
        baseline += random.uniform(220, 680)
    elif 13 <= hour < 17:
        # Hot afternoon AC + fans
        baseline += random.uniform(1100, 1750)
    elif 17 <= hour < 22:
        # Evening lights, TV, kitchen, AC
        baseline += random.uniform(650, 1600)
    else:
        # Night bedroom AC + fridge
        baseline += random.uniform(750, 1300)

    jitter = random.uniform(-65, 85)
    return round(max(120.0, baseline + jitter), 2)


def main() -> None:
    parser = argparse.ArgumentParser(description="WattWise Smart Meter Simulator")
    parser.add_argument("--api-key", required=True, help="Meter API key from Settings")
    parser.add_argument(
        "--url",
        default="http://127.0.0.1:8000",
        help="Backend base URL (default: http://127.0.0.1:8000)",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=5.0,
        help="Seconds between simulated 1-minute readings (default: 5s for live demo, 60s for real-time)",
    )
    parser.add_argument(
        "--count",
        type=int,
        default=0,
        help="Number of readings to send (0 = run continuously until Ctrl+C)",
    )
    parser.add_argument(
        "--start-kwh",
        type=float,
        default=1240.5,
        help="Starting cumulative kwh_total counter",
    )
    args = parser.parse_args()

    endpoint = args.url.rstrip("/") + "/api/telemetry/ingest"
    kwh_total = args.start_kwh
    sent = 0

    print(f"Starting WattWise SIMULATOR -> {endpoint}")
    print("Note: All readings are flagged is_simulated=true and labeled SIMULATED in the UI.")

    with httpx.Client(timeout=10.0) as client:
        while args.count == 0 or sent < args.count:
            now = datetime.now(IST)
            watts = realistic_tn_home_watts(now.hour)
            voltage = round(random.uniform(226.0, 236.0), 1)
            pf = round(random.uniform(0.92, 0.98), 2)
            current = round(watts / (voltage * pf), 2)
            # Increment kwh_total as 1-minute average energy (watts / 1000 / 60)
            kwh_total = round(kwh_total + (watts / 60000.0), 4)

            payload = {
                "timestamp": now.isoformat(timespec="seconds"),
                "watts": watts,
                "voltage": voltage,
                "current": current,
                "pf": pf,
                "kwh_total": kwh_total,
                "is_simulated": True,
                "source": "simulator",
                "raw_uncorrected": True,
            }

            try:
                resp = client.post(
                    endpoint,
                    json=payload,
                    headers={"X-API-Key": args.api_key},
                )
                resp.raise_for_status()
                data = resp.json()
                sent += 1
                print(
                    f"[{sent}] {payload['timestamp']} | {data['watts']} W | "
                    f"{voltage} V | kwh_total={data['kwh_total']} (SIMULATED)"
                )
            except Exception as exc:
                print(f"Error sending reading: {exc}")

            if args.count == 0 or sent < args.count:
                time.sleep(args.interval)


if __name__ == "__main__":
    main()
