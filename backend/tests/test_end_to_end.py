import io
import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Point database to an isolated temporary SQLite file for tests
_tmp_dir = tempfile.mkdtemp(prefix="wattwise_test_")
os.environ["DATABASE_PATH"] = str(Path(_tmp_dir) / "test_wattwise.db")
os.environ["JWT_SECRET"] = "test-jwt-secret-for-pytest-only-32bytes-minimum-key"

from app.database import init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.services.weather_service import evaluate_weather_rules  # noqa: E402


@pytest.fixture(scope="module")
def client() -> TestClient:
    init_db()
    with TestClient(app) as c:
        yield c


def test_full_wattwise_end_to_end_flow(client: TestClient) -> None:
    # 1. Register & Login (JWT auth)
    reg_resp = client.post(
        "/api/auth/register",
        json={
            "email": "anand@tn.test",
            "password": "Password123!",
            "full_name": "Anand Raman",
            "home_name": "Velachery Home",
            "city": "Chennai",
        },
    )
    assert reg_resp.status_code == 200
    reg_data = reg_resp.json()
    token = reg_data["access_token"]
    meter_api_key = reg_data["user"]["meter_api_key"]
    headers = {"Authorization": f"Bearer {token}"}

    # Verify tariff slabs start EMPTY (never hardcoded)
    settings_resp = client.get("/api/settings", headers=headers)
    assert settings_resp.status_code == 200
    assert settings_resp.json()["slabs"] == []
    assert "official TNEB" in settings_resp.json()["tariff_notice"]

    # 2. Upload Bill Extract (returns editable schema even without GEMINI_API_KEY)
    fake_pdf = io.BytesIO(b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")
    ext_resp = client.post(
        "/api/bills/extract",
        headers=headers,
        files={"file": ("tneb_bill.pdf", fake_pdf, "application/pdf")},
    )
    assert ext_resp.status_code == 200
    ext_data = ext_resp.json()
    assert "fields" in ext_data
    assert "units" in ext_data["fields"]

    # 3. Save 1st bill -> single_bill method
    b1 = client.post(
        "/api/bills",
        headers=headers,
        json={
            "invoice_id": "INV-01",
            "units": 240,
            "billing_days": 60,
            "amount": 0,
            "start_date": "2026-01-01",
            "end_date": "2026-03-01",
            "source": "manual",
        },
    )
    assert b1.status_code == 200
    assert b1.json()["bill"]["daily_avg"] == 4.0

    p1 = client.get("/api/predictions", headers=headers).json()
    assert p1["prediction"]["method"] == "single_bill"
    assert p1["prediction"]["daily_avg"] == 4.0
    assert p1["prediction"]["predicted_units"] == 240.0
    assert p1["prediction"]["bill_calculation"]["slabs_configured"] is False

    # 4. Save 2nd & 3rd bills -> weighted_average (0.5 / 0.3 / 0.2)
    client.post(
        "/api/bills",
        headers=headers,
        json={
            "invoice_id": "INV-02",
            "units": 300,
            "billing_days": 60,
            "amount": 0,
            "start_date": "2026-03-02",
            "end_date": "2026-05-01",
        },
    )
    client.post(
        "/api/bills",
        headers=headers,
        json={
            "invoice_id": "INV-03",
            "units": 360,
            "billing_days": 60,
            "amount": 0,
            "start_date": "2026-05-02",
            "end_date": "2026-06-30",
        },
    )
    p3 = client.get("/api/predictions", headers=headers).json()
    assert p3["prediction"]["method"] == "weighted_average"
    # Latest 3 daily_avgs: 6.0 (0.5), 5.0 (0.3), 4.0 (0.2) => 3.0 + 1.5 + 0.8 = 5.3
    assert p3["prediction"]["daily_avg"] == pytest.approx(5.3, abs=0.01)

    # 5. Add 3 more bills (total 6) -> RandomForestRegressor
    for idx, (u, s, e) in enumerate(
        [
            (330, "2026-07-01", "2026-08-29"),
            (310, "2026-08-30", "2026-10-28"),
            (280, "2026-10-29", "2026-12-27"),
        ],
        start=4,
    ):
        client.post(
            "/api/bills",
            headers=headers,
            json={
                "invoice_id": f"INV-0{idx}",
                "units": u,
                "billing_days": 60,
                "amount": 0,
                "start_date": s,
                "end_date": e,
            },
        )
    p6 = client.get("/api/predictions", headers=headers).json()
    assert p6["prediction"]["bill_count"] == 6
    assert p6["prediction"]["method"] == "random_forest"

    # 6. Configure user-editable tariff slabs & verify Slab Guard + bill calculation
    slab_resp = client.put(
        "/api/slabs",
        headers=headers,
        json={
            "slabs": [
                {"from_unit": 0, "to_unit": 100, "rate_per_kwh": 0.0, "fixed_charge": 0, "label": "Slab 1 (0-100)"},
                {"from_unit": 101, "to_unit": 200, "rate_per_kwh": 2.5, "fixed_charge": 0, "label": "Slab 2 (101-200)"},
                {"from_unit": 201, "to_unit": 500, "rate_per_kwh": 5.0, "fixed_charge": 0, "label": "Slab 3 (201-500)"},
            ]
        },
    )
    assert slab_resp.status_code == 200
    assert len(slab_resp.json()["slabs"]) == 3

    p_with_slabs = client.get("/api/predictions", headers=headers).json()
    bc = p_with_slabs["prediction"]["bill_calculation"]
    assert bc["slabs_configured"] is True
    assert bc["slab_crossed"] is True  # ~300 kWh crosses Slab 1 & Slab 2 into Slab 3
    assert bc["total_amount"] > 0

    # Verify Slab Guard alert was created
    alerts_resp = client.get("/api/alerts", headers=headers).json()
    assert any(a["category"] == "slab_warning" for a in alerts_resp["alerts"])

    # 7. Appliances (name + watts only, essentials marked) + Calibration + Rule-Based Tips
    for app_payload in [
        {"name": "Refrigerator", "watts": 150, "is_essential": True},
        {"name": "Wi-Fi Router", "watts": 15, "is_essential": True},
        {"name": "Split AC 1.5T", "watts": 1500, "is_essential": False},
        {"name": "Storage Geyser", "watts": 2000, "is_essential": False},
    ]:
        r = client.post("/api/appliances", headers=headers, json=app_payload)
        assert r.status_code == 200

    p_tips = client.get("/api/predictions?target_units=100", headers=headers).json()
    cal_items = p_tips["calibration"]["items"]
    assert p_tips["calibration"]["calibrated"] is True
    assert sum(i["calibrated_units"] for i in cal_items) == pytest.approx(280.0, abs=0.5)

    tips = p_tips["tips"]["tips"]
    assert len(tips) == 2
    # Essentials must NEVER appear in turn-off tips
    tip_names = [t["appliance_name"] for t in tips]
    assert "Refrigerator" not in tip_names
    assert "Wi-Fi Router" not in tip_names
    # Highest watts non-essential first (Storage Geyser 2000W before Split AC 1500W)
    assert tip_names[0] == "Storage Geyser"
    assert tip_names[1] == "Split AC 1.5T"
    assert tips[0]["hours_off_per_day"] == 2.0
    assert tips[0]["likely_units_saved"] == 120.0
    assert "likely" in tips[0]["recommendation"].lower()

    # 8. Telemetry ingest (midnight + live), WebSocket /ws/live, High/Normal/Low +-20%, CSV import
    # Verify expanded profile fields update cleanly
    prof_up = client.put(
        "/api/settings",
        headers=headers,
        json={
            "full_name": "Anand R.",
            "electricity_provider": "TNEB / TANGEDCO (Bimonthly Smart Meter)",
            "smart_meter_id": "SM-TN-9988",
            "correction_factor": 1.05,
        },
    )
    assert prof_up.status_code == 200
    assert prof_up.json()["user"]["smart_meter_id"] == "SM-TN-9988"

    from datetime import datetime, timedelta, timezone
    ist = timezone(timedelta(hours=5, minutes=30))
    now_dt = datetime.now(ist)
    yesterday_ts = (now_dt - timedelta(days=1)).replace(hour=23, minute=59, second=0).isoformat(timespec="seconds")
    today_ts = now_dt.isoformat(timespec="seconds")

    # WebSocket live connection check (telemetry + real-time appliance create/delete)
    with client.websocket_connect(f"/ws/live?token={token}") as ws:
        snap = ws.receive_json()
        assert snap["type"] == "telemetry_snapshot"

        # Creating and deleting an appliance broadcasts real-time updates to Overview
        rt_add = client.post(
            "/api/appliances",
            headers=headers,
            json={"name": "Mixer Grinder", "watts": 750, "is_essential": False},
        )
        assert rt_add.status_code == 200
        assert "calibration" in rt_add.json()
        ws_app_add = ws.receive_json()
        assert ws_app_add["type"] == "appliances_updated"
        assert any(a["name"] == "Mixer Grinder" for a in ws_app_add["calibration"]["items"])

        rt_del = client.delete(
            f"/api/appliances/{rt_add.json()['appliance']['id']}",
            headers=headers,
        )
        assert rt_del.status_code == 200
        ws_app_del = ws.receive_json()
        assert ws_app_del["type"] == "appliances_updated"
        assert all(a["name"] != "Mixer Grinder" for a in ws_app_del["calibration"]["items"])

        # Post baseline before today & current reading today (delta = 10 raw * 1.05 = 10.5 kWh => High vs ~4.67 avg)
        ing1 = client.post(
            "/api/telemetry/ingest",
            headers={"X-API-Key": meter_api_key},
            json={
                "timestamp": yesterday_ts,
                "watts": 220,
                "kwh_total": 1000.0,
                "is_simulated": True,
                "source": "simulator",
            },
        )
        assert ing1.status_code == 200
        _ = ws.receive_json()

        ing2 = client.post(
            "/api/telemetry/ingest",
            headers={"X-API-Key": meter_api_key},
            json={
                "timestamp": today_ts,
                "watts": 1850,
                "kwh_total": 1010.0,
                "is_simulated": True,
                "source": "simulator",
            },
        )
        assert ing2.status_code == 200
        ws_update = ws.receive_json()
        assert ws_update["type"] == "telemetry_update"
        summary = ws_update["summary"]
        assert summary["has_simulated"] is True
        assert summary["today_daily_units"] == pytest.approx(10.5, abs=0.05)
        assert summary["daily_status"]["status"] == "High"

    # CSV Import check (1-min volts/amps format + daily units_kwh format)
    csv_bytes = io.BytesIO(
        b"timestamp,watts,volts,amps,kwh_total\n2026-12-10T12:00:00+05:30,450,231.2,1.95,990.0\n"
    )
    csv_resp = client.post(
        "/api/telemetry/csv",
        headers=headers,
        files={"file": ("daily.csv", csv_bytes, "text/csv")},
    )
    assert csv_resp.status_code == 200
    assert csv_resp.json()["imported_rows"] == 1

    daily_csv_bytes = io.BytesIO(
        b"date,units_kwh,weekday\n2026-12-11,6.4,Fri\n2026-12-12,6.8,Sat\n"
    )
    daily_csv_resp = client.post(
        "/api/telemetry/csv",
        headers=headers,
        files={"file": ("daily_units.csv", daily_csv_bytes, "text/csv")},
    )
    assert daily_csv_resp.status_code == 200
    assert daily_csv_resp.json()["imported_rows"] == 2

    # 9. Schedule (Open-Meteo live call + deterministic rule unit checks)
    sched_resp = client.get("/api/schedule", headers=headers)
    assert sched_resp.status_code == 200
    forecast = sched_resp.json()["forecast"]
    assert forecast["city"] == "Chennai"
    if forecast["source"] == "open-meteo":
        assert len(forecast["days"]) >= 7

    # Direct weather rules check (fixed thermal logic + appliance filtering & watt scaling)
    hot_warm_morning = evaluate_weather_rules(
        "2026-12-19", tmax=33.0, tmin=25.0, precip=0.0, code=0
    )
    hot_badges = [r["badge"] for r in hot_warm_morning]
    assert "AC 26°C + fan" in hot_badges
    assert "Geyser 20 min earlier" in hot_badges
    assert "Batch washing & ironing" in hot_badges  # 2026-12-19 is Saturday

    cool_morning_rules = evaluate_weather_rules(
        "2026-12-19", tmax=33.0, tmin=22.0, precip=0.0, code=0
    )
    assert all(r["type"] != "geyser_eco" for r in cool_morning_rules)

    warm_rules = evaluate_weather_rules(
        "2026-12-21",
        tmax=30.2,
        tmin=25.0,
        precip=0.0,
        code=1,
        appliances=[{"name": "Split AC", "watts": 2000, "is_essential": 0}],
    )
    ac_warm = next(r for r in warm_rules if r["badge"] == "AC 1 hr less")
    assert ac_warm["estimated_units_saved"] == 2.0  # 2000W * 1h / 1000
    assert all(r["type"] != "geyser_eco" for r in warm_rules)  # no geyser in user's list

    rainy_rules = evaluate_weather_rules("2026-12-22", tmax=28.0, tmin=24.0, precip=5.2, code=63)
    assert any(r["badge"] == "AC off, use fan" for r in rainy_rules)

    # Essential AC should never be suggested for turn-off or cutback
    essential_only_rules = evaluate_weather_rules(
        "2026-12-22",
        tmax=28.0,
        tmin=24.0,
        precip=5.2,
        code=63,
        appliances=[{"name": "AC", "watts": 1500, "is_essential": 1}],
    )
    assert essential_only_rules == []

    # 10. AI Coach endpoint responds cleanly
    coach_resp = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "How can I save units without touching my fridge?"},
    )
    assert coach_resp.status_code == 200
    assert "reply" in coach_resp.json()


def test_sample_dataset_endpoint(client: TestClient) -> None:
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "sample_user@tn.test",
            "password": "Password123!",
            "full_name": "Sample Tester",
            "home_name": "Coimbatore Home",
            "city": "Coimbatore",
        },
    ).json()
    headers = {"Authorization": f"Bearer {reg['access_token']}"}

    sd = client.post("/api/sample-data", headers=headers)
    assert sd.status_code == 200
    payload = sd.json()
    assert payload["bills_inserted"] == 7
    assert payload["appliances_inserted"] == 9
    assert payload["telemetry_inserted"] >= 36

    # Tariff slabs remain EMPTY (never hardcoded)
    settings_data = client.get("/api/settings", headers=headers).json()
    assert settings_data["slabs"] == []

    # 7 bills -> random_forest active, 36 days daily history, 24 hourly slots ending at current IST hour
    ov = client.get("/api/overview", headers=headers).json()
    assert ov["prediction"]["method"] == "random_forest"
    assert ov["calibration"]["calibrated"] is True
    assert ov["telemetry"]["has_simulated"] is True
    assert len(ov["telemetry"]["daily_history"]) == 36
    assert len(ov["telemetry"]["recent_readings"]) == 24
    assert 0.0 < ov["telemetry"]["today_daily_units"] <= 7.7
    assert ov["telemetry"]["daily_status"]["status"] in ("Low", "Normal", "High")

    # Global search endpoint returns matching appliances, bills & pages
    s_res = client.get("/api/search?q=Geyser", headers=headers)
    assert s_res.status_code == 200
    assert any("Geyser" in a["name"] for a in s_res.json()["appliances"])

    # Adding a duplicate/same appliance merges automatically and totals its watts
    merge_res = client.post(
        "/api/appliances",
        headers=headers,
        json={"name": "Ceiling fans", "watts": 80, "is_essential": False},
    )
    assert merge_res.status_code == 200
    m_data = merge_res.json()
    assert m_data["merged"] is True
    assert m_data["appliance"]["name"] == "Ceiling fans (4)"
    assert m_data["appliance"]["watts"] == 305.0

    # AI Coach responds with grounded numbers/tips even when GEMINI_API_KEY is unset
    coach_res = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "How do I cut 40 units this month?"},
    )
    assert coach_res.status_code == 200
    reply = coach_res.json()["reply"]
    assert "kWh" in reply
    assert "Refrigerator" in reply  # Protected essential noted

    # AI Energy Audit & Apply Plan to Schedule endpoints
    ins_res = client.post("/api/ai/insights", headers=headers)
    assert ins_res.status_code == 200
    ins_data = ins_res.json()
    assert len(ins_data["drivers"]) >= 2
    assert isinstance(ins_data["ev_tip"], str) and len(ins_data["ev_tip"]) > 0

    plan_res = client.post("/api/ai/apply-plan", headers=headers)
    assert plan_res.status_code == 200
    assert plan_res.json()["added_rules"] >= 1

    # Clearing simulated telemetry & importing daily_units.csv still preserves all 36 days and a 24h curve
    clr = client.delete("/api/telemetry/simulated", headers=headers)
    assert clr.status_code == 200
    daily_path = Path(__file__).resolve().parents[2] / "sample_dataset" / "sample_daily_units_36days.csv"
    with daily_path.open("rb") as df:
        imp = client.post(
            "/api/telemetry/csv",
            headers=headers,
            files={"file": ("daily_units.csv", df, "text/csv")},
        )
    assert imp.status_code == 200
    imp_sum = imp.json()["summary"]
    assert len(imp_sum["daily_history"]) == 36
    assert imp_sum["daily_history"][0]["daily_units"] == pytest.approx(6.5, abs=0.05)
    assert imp_sum["daily_history"][-1]["daily_units"] == pytest.approx(7.6, abs=0.05)
    assert len(imp_sum["recent_readings"]) == 24
    assert imp_sum["hourly_mode"] == "estimated_from_daily"

    # Configure ONLY phone_number -> SMS & thresholds auto-enable and compute from appliances
    upd_sms = client.put(
        "/api/settings",
        headers=headers,
        json={"phone_number": "9876543210"},
    )
    assert upd_sms.status_code == 200
    assert upd_sms.json()["user"]["phone_number"] == "+919876543210"
    assert upd_sms.json()["user"]["sms_alerts_enabled"] is True
    assert upd_sms.json()["user"]["voltage_low_limit"] == 185.0
    assert upd_sms.json()["user"]["voltage_high_limit"] == 255.0
    assert upd_sms.json()["user"]["watts_spike_limit"] == 3000.0

    surge_res = client.post(
        "/api/alerts/simulate-voltage",
        headers=headers,
        json={"voltage": 259.5, "watts": 1800.0},
    )
    assert surge_res.status_code == 200
    surge_payload = surge_res.json()
    assert len(surge_payload["sms_notifications"]) >= 1
    assert surge_payload["sms_notifications"][0]["provider"] == "twilio"
    assert surge_payload["sms_notifications"][0]["status"] in ("sent", "not_configured")
    assert "259.5V" in surge_payload["sms_notifications"][0]["record"]["message"]

    # Test Twilio REST API dispatch with mocked Twilio credentials & transport
    from app.services import sms_service  # noqa: E402

    captured_twilio: dict = {}

    class _FakeResp:
        status_code = 201
        text = '{"sid":"SM123test"}'

        def json(self) -> dict:
            return {"sid": "SM123test", "status": "queued"}

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, auth=None, data=None):
            captured_twilio["url"] = url
            captured_twilio["auth"] = auth
            captured_twilio["data"] = data
            return _FakeResp()

    orig_sid = sms_service.settings.TWILIO_ACCOUNT_SID
    orig_tok = sms_service.settings.TWILIO_AUTH_TOKEN
    orig_from = sms_service.settings.TWILIO_FROM_NUMBER
    orig_client = sms_service.httpx.AsyncClient
    try:
        sms_service.settings.TWILIO_ACCOUNT_SID = "ACtest123"
        sms_service.settings.TWILIO_AUTH_TOKEN = "toktest123"
        sms_service.settings.TWILIO_FROM_NUMBER = "+15005550006"
        sms_service.httpx.AsyncClient = _FakeClient
        test_sms_res = client.post("/api/alerts/test-sms", headers=headers, json={})
    finally:
        sms_service.settings.TWILIO_ACCOUNT_SID = orig_sid
        sms_service.settings.TWILIO_AUTH_TOKEN = orig_tok
        sms_service.settings.TWILIO_FROM_NUMBER = orig_from
        sms_service.httpx.AsyncClient = orig_client

    assert test_sms_res.status_code == 200
    t_payload = test_sms_res.json()
    assert t_payload["sent"] is True
    assert t_payload["status"] == "sent"
    assert t_payload["provider"] == "twilio"
    assert t_payload["record"]["provider_sid"] == "SM123test"
    assert t_payload["record"]["phone_number"] == "+919876543210"
    assert "api.twilio.com/2010-04-01/Accounts/ACtest123/Messages.json" in captured_twilio["url"]
    assert captured_twilio["data"]["To"] == "+919876543210"
    assert captured_twilio["data"]["From"] == "+15005550006"

    alerts_after = client.get("/api/alerts", headers=headers).json()
    assert any(a["category"] == "voltage_alert" for a in alerts_after["alerts"])
    assert len(alerts_after["sms_logs"]) >= 2
