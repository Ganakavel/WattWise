import re
from datetime import datetime
from typing import Any, Optional

import httpx

RAIN_CODES = {
    51, 53, 55, 56, 57,
    61, 63, 65, 66, 67,
    71, 73, 75, 77,
    80, 81, 82,
    95, 96, 99,
}


def weather_code_label(code: int, precip: float) -> str:
    if code in {95, 96, 99}:
        return "Thunderstorm"
    if code in RAIN_CODES or precip >= 1.0:
        return "Rainy"
    if code in {1, 2, 3}:
        return "Partly Cloudy"
    if code in {45, 48}:
        return "Foggy"
    return "Sunny / Clear"


_AC_RE = re.compile(
    r"\b(?:ac|a/c|air\s*-?\s*conditioner|split\s*ac|window\s*ac|inverter\s*ac|hvac|cooler)\b",
    re.IGNORECASE,
)
_GEYSER_RE = re.compile(
    r"\b(?:geyser|water\s*-?\s*heater|immersion)\b",
    re.IGNORECASE,
)
_WASHER_RE = re.compile(
    r"\b(?:washing\s*machine|washer|laundry)\b",
    re.IGNORECASE,
)
_IRON_RE = re.compile(
    r"\b(?:iron|iron\s*box|steam\s*iron|ironing)\b",
    re.IGNORECASE,
)
_FAN_RE = re.compile(
    r"\b(?:ceiling\s*fan|fan|fans|ceiling\s*fans)\b",
    re.IGNORECASE,
)


def _match_weather_appliances(appliances: Optional[list[dict]]) -> dict[str, float]:
    """
    Sum watts of controllable (non-essential) appliances by category.
    When `appliances` is None (legacy standalone caller), assume standard defaults.
    When `appliances` is provided (even empty), strictly respect the user's saved list
    and never include appliances marked as essential.
    """
    if appliances is None:
        return {
            "ac_watts": 1500.0,
            "geyser_watts": 2000.0,
            "washer_watts": 500.0,
            "iron_watts": 1000.0,
            "fan_watts": 75.0,
        }

    ac_watts = 0.0
    geyser_watts = 0.0
    washer_watts = 0.0
    iron_watts = 0.0
    fan_watts = 0.0

    for app in appliances:
        name = str(app.get("name") or "").strip()
        watts = float(app.get("watts") or 0.0)
        if not name or watts <= 0:
            continue
        if _FAN_RE.search(name):
            fan_watts += watts
        if bool(app.get("is_essential")):
            continue
        if _AC_RE.search(name):
            ac_watts += watts
        elif _GEYSER_RE.search(name):
            geyser_watts += watts
        elif _WASHER_RE.search(name):
            washer_watts += watts
        elif _IRON_RE.search(name):
            iron_watts += watts

    return {
        "ac_watts": ac_watts,
        "geyser_watts": geyser_watts,
        "washer_watts": washer_watts,
        "iron_watts": iron_watts,
        "fan_watts": fan_watts,
    }


def evaluate_weather_rules(
    date_str: str,
    tmax: float,
    tmin: float,
    precip: float,
    code: int,
    appliances: Optional[list[dict]] = None,
) -> list[dict[str, Any]]:
    """
    Evaluate logical Tamil Nadu weather schedule rules filtered to the user's
    non-essential appliances and scaled by their rated watts:
    - Mild or rainy (tmax < 30 or rainy) -> AC off, use fan
    - Warm day (30.0 <= tmax < 31.0) -> AC 1 hr less
    - Hot day (tmax >= 31.0) -> Set AC to 26°C + ceiling fan (no aggressive shutoff in peak heat)
    - Warm morning (tmin > 23.0) -> Geyser off 20 min earlier (skip on cool mornings <= 23°C)
    - Weekend -> Batch washing machine and/or ironing loads
    """
    matched = _match_weather_appliances(appliances)
    ac_watts = matched["ac_watts"]
    geyser_watts = matched["geyser_watts"]
    washer_watts = matched["washer_watts"]
    iron_watts = matched["iron_watts"]
    fan_watts = matched["fan_watts"]

    rules: list[dict[str, Any]] = []
    is_rainy = code in RAIN_CODES or precip >= 1.0

    if ac_watts > 0:
        fan_offset_w = min(fan_watts if fan_watts > 0 else 75.0, 150.0)
        if is_rainy or tmax < 30.0:
            saved_u = round(max(0.3, (ac_watts * 2.5 - fan_offset_w * 2.5) / 1000.0), 2)
            rules.append(
                {
                    "type": "ac_off_fan",
                    "badge": "AC off, use fan",
                    "estimated_units_saved": saved_u,
                    "detail": (
                        f"{'Rainy' if is_rainy else 'Mild'} weather (max {tmax:.1f}°C): "
                        f"keep AC ({ac_watts:.0f} W) off and run ceiling fan instead."
                    ),
                }
            )
        elif tmax >= 31.0:
            # Raising setpoint to 26°C + fan cuts ~25% compressor duty over ~3 hrs
            saved_u = round(max(0.2, (ac_watts * 0.75) / 1000.0), 2)
            rules.append(
                {
                    "type": "ac_26_fan",
                    "badge": "AC 26°C + fan",
                    "estimated_units_saved": saved_u,
                    "detail": (
                        f"Hot day (max {tmax:.1f}°C >= 31°C): set AC ({ac_watts:.0f} W) to 26°C "
                        "with ceiling fan instead of turning it off in peak heat."
                    ),
                }
            )
        else:
            # 30.0 <= tmax < 31.0: easier to switch AC off 1 hr earlier
            saved_u = round(max(0.2, (ac_watts * 1.0) / 1000.0), 2)
            rules.append(
                {
                    "type": "ac_eco_1h",
                    "badge": "AC 1 hr less",
                    "estimated_units_saved": saved_u,
                    "detail": (
                        f"Warm day (max {tmax:.1f}°C): reduce AC ({ac_watts:.0f} W) runtime by 1 hr "
                        "and rely on a fan."
                    ),
                }
            )

    if geyser_watts > 0 and tmin > 23.0:
        saved_u = round(max(0.1, (geyser_watts * (20.0 / 60.0)) / 1000.0), 2)
        rules.append(
            {
                "type": "geyser_eco",
                "badge": "Geyser 20 min earlier",
                "estimated_units_saved": saved_u,
                "detail": (
                    f"Warm morning (min {tmin:.1f}°C > 23°C): incoming water is warmer, "
                    f"switch geyser ({geyser_watts:.0f} W) off 20 min earlier."
                ),
            }
        )

    if washer_watts > 0 or iron_watts > 0:
        try:
            dt = datetime.strptime(date_str[:10], "%Y-%m-%d")
            if dt.weekday() in (5, 6):
                saved_u = round(
                    max(0.1, (washer_watts * 0.4 + iron_watts * 0.3) / 1000.0), 2
                )
                if washer_watts > 0 and iron_watts > 0:
                    badge = "Batch washing & ironing"
                    detail = (
                        f"Weekend: batch washing ({washer_watts:.0f} W) and ironing "
                        f"({iron_watts:.0f} W) loads together to save warm-up energy."
                    )
                elif washer_watts > 0:
                    badge = "Batch washing loads"
                    detail = (
                        f"Weekend: combine laundry into full washing machine batches "
                        f"({washer_watts:.0f} W) to avoid partial cycles."
                    )
                else:
                    badge = "Batch ironing"
                    detail = (
                        f"Weekend: iron clothes in a single batch ({iron_watts:.0f} W) "
                        "to save repeat pre-heat power."
                    )
                rules.append(
                    {
                        "type": "weekend_batch",
                        "badge": badge,
                        "estimated_units_saved": saved_u,
                        "detail": detail,
                    }
                )
        except Exception:
            pass

    return rules


async def fetch_weather_schedule(
    latitude: float,
    longitude: float,
    city: str,
    appliances: Optional[list[dict]] = None,
) -> dict[str, Any]:
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code",
        "timezone": "Asia/Kolkata",
        "forecast_days": 14,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()

        daily = data.get("daily", {})
        dates = daily.get("time", [])
        tmax_list = daily.get("temperature_2m_max", [])
        tmin_list = daily.get("temperature_2m_min", [])
        precip_list = daily.get("precipitation_sum", [])
        code_list = daily.get("weather_code", [])

        days = []
        for i, d_str in enumerate(dates):
            tmax = float(tmax_list[i]) if i < len(tmax_list) and tmax_list[i] is not None else 31.0
            tmin = float(tmin_list[i]) if i < len(tmin_list) and tmin_list[i] is not None else 24.0
            precip = float(precip_list[i]) if i < len(precip_list) and precip_list[i] is not None else 0.0
            wcode = int(code_list[i]) if i < len(code_list) and code_list[i] is not None else 0
            rules = evaluate_weather_rules(
                d_str, tmax, tmin, precip, wcode, appliances=appliances
            )
            days.append(
                {
                    "date": d_str,
                    "tmax": round(tmax, 1),
                    "tmin": round(tmin, 1),
                    "precipitation_mm": round(precip, 1),
                    "weather_code": wcode,
                    "condition": weather_code_label(wcode, precip),
                    "estimated_units_saved": round(
                        sum(float(r.get("estimated_units_saved", 0.0)) for r in rules), 2
                    ),
                    "rules": rules,
                }
            )

        return {
            "source": "open-meteo",
            "city": city,
            "latitude": latitude,
            "longitude": longitude,
            "days": days,
        }
    except Exception as exc:
        return {
            "source": "unavailable",
            "city": city,
            "latitude": latitude,
            "longitude": longitude,
            "error": f"Unable to fetch Open-Meteo forecast: {exc}",
            "days": [],
        }
