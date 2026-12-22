import base64
import json
import re
from typing import Any, Optional

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import settings


class BillExtractionSchema(BaseModel):
    units: Optional[float] = Field(
        default=None, description="Total electricity units consumed in kWh."
    )
    billing_days: Optional[int] = Field(
        default=None, description="Number of days in the billing period."
    )
    amount: Optional[float] = Field(
        default=None, description="Total bill amount in INR / Rupees."
    )
    start_date: Optional[str] = Field(
        default=None, description="Billing period start date in YYYY-MM-DD format."
    )
    end_date: Optional[str] = Field(
        default=None, description="Billing period end date in YYYY-MM-DD format."
    )
    invoice_id: Optional[str] = Field(
        default="", description="Bill / receipt / consumer invoice identifier if visible."
    )
    notes: str = Field(
        default="", description="Brief extraction notes or uncertainty."
    )


def _get_client() -> Optional[genai.Client]:
    if not settings.GEMINI_API_KEY:
        return None
    return genai.Client(api_key=settings.GEMINI_API_KEY)


def extract_bill_with_gemini(
    file_bytes: bytes, mime_type: str, filename: str
) -> dict[str, Any]:
    """
    Use Gemini Vision (google-genai) to extract TNEB/electricity bill fields.
    Returns extracted fields for user review/editing prior to saving.
    """
    client = _get_client()
    if client is None:
        return {
            "extracted": False,
            "reason": (
                "GEMINI_API_KEY is not configured in backend/.env. "
                "Add your Gemini API key in backend/.env for automatic PDF/photo OCR, "
                "or enter/edit the bill fields below manually before saving."
            ),
            "fields": {
                "units": None,
                "billing_days": 60,
                "amount": None,
                "start_date": "",
                "end_date": "",
                "invoice_id": "",
                "notes": f"Manual entry fallback for {filename}",
            },
        }

    b64_data = base64.b64encode(file_bytes).decode("utf-8")
    part_type = "document" if mime_type == "application/pdf" else "image"

    prompt = (
        "You are an expert OCR parser for Indian / Tamil Nadu (TNEB / TANGEDCO) electricity bills. "
        "Extract the total units consumed (kWh), billing_days (integer), total payable amount (INR), "
        "billing start_date (YYYY-MM-DD), billing end_date (YYYY-MM-DD), and invoice/bill number. "
        "If billing_days is not explicitly printed, compute it from start_date and end_date if both exist. "
        "Return null for any field not clearly visible."
    )

    try:
        interaction = client.interactions.create(
            model=settings.GEMINI_MODEL,
            input=[
                {"type": part_type, "data": b64_data, "mime_type": mime_type},
                {"type": "text", "text": prompt},
            ],
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": BillExtractionSchema.model_json_schema(),
            },
        )
        parsed = BillExtractionSchema.model_validate_json(interaction.output_text)
        return {
            "extracted": True,
            "model": settings.GEMINI_MODEL,
            "reason": "Extracted via Gemini Vision. Please review and edit fields before saving.",
            "fields": parsed.model_dump(),
        }
    except Exception:
        # Fallback to generate_content if Interactions API is unavailable for the key/region
        try:
            resp = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=[
                    types.Part.from_bytes(data=file_bytes, mime_type=mime_type),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=BillExtractionSchema,
                ),
            )
            parsed = BillExtractionSchema.model_validate_json(resp.text)
            return {
                "extracted": True,
                "model": settings.GEMINI_MODEL,
                "reason": "Extracted via Gemini Vision. Please review and edit fields before saving.",
                "fields": parsed.model_dump(),
            }
        except Exception as exc:
            return {
                "extracted": False,
                "reason": f"Gemini extraction error: {exc}. You can enter/edit the fields manually.",
                "fields": {
                    "units": None,
                    "billing_days": 60,
                    "amount": None,
                    "start_date": "",
                    "end_date": "",
                    "invoice_id": "",
                    "notes": "",
                },
            }


def _build_grounded_coach_reply(
    question: str, context_data: dict[str, Any], notice: str
) -> str:
    """
    Build an accurate, data-grounded response from the homeowner's real SQLite
    bills, prediction, calibrated appliances, rule-based tips, slabs, and live telemetry.
    """
    q = question.lower()
    home = context_data.get("home", {})
    bills = context_data.get("bills_summary", [])
    pred = context_data.get("prediction", {})
    bc = pred.get("bill_calculation", {})
    cal = context_data.get("calibrated_appliances", {})
    cal_items = cal.get("items", [])
    tips_data = context_data.get("rule_based_tips", {})
    tips = tips_data.get("tips", [])
    live = context_data.get("live_telemetry", {})
    ds = live.get("daily_status", {})

    pred_units = pred.get("predicted_units")
    daily_avg = pred.get("daily_avg")
    method_label = pred.get("method_label", "forecast engine")

    if not bills:
        return (
            f"Hi! I checked **{home.get('home_name', 'your home')}** in {home.get('city', 'Tamil Nadu')}, "
            "and you don't have any electricity bills saved yet.\n\n"
            "• Upload a TNEB bill PDF/photo on **Upload Bill** (or click **Load Sample Dataset** on Overview) so I can compute your daily average and calibrated appliance breakdown.\n"
            "• Add your appliances (name + watts only) on **Appliances**.\n\n"
            f"_{notice}_"
        )

    lines: list[str] = []

    # Parse custom target cut request like "cut 40 units"
    cut_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:units|kwh)", q)
    requested_cut = float(cut_match.group(1)) if cut_match else None

    if any(w in q for w in ["cut", "save", "reduce", "trim", "lower", "tip"]):
        target_str = (
            f"to cut **{requested_cut:.0f} kWh**"
            if requested_cut
            else f"to reach your target of **{tips_data.get('target_units', 'lower')} kWh**"
        )
        lines.append(
            f"Based on your **{len(bills)} saved bill(s)** ({method_label}), your predicted cycle usage is "
            f"**{pred_units} kWh** ({daily_avg} kWh/day). Here is the likely plan {target_str}:"
        )
        if tips:
            for idx, t in enumerate(tips[:4], start=1):
                lines.append(f"{idx}. {t['recommendation']}")
        elif cal_items:
            non_ess = [i for i in cal_items if not i.get("is_essential")]
            for idx, i in enumerate(non_ess[:3], start=1):
                lines.append(
                    f"{idx}. **{i['name']} ({i['watts']:.0f} W)** accounts for ~{i['share_pct']}% of your calibrated load — trimming runtime will likely reduce your monthly kWh."
                )
        essentials = [i["name"] for i in cal_items if i.get("is_essential")]
        if essentials:
            lines.append(
                f"• **Protected essentials** ({', '.join(essentials)}) are kept on and never suggested to turn off."
            )

    elif any(w in q for w in ["slab", "tariff", "rate", "jump", "tier", "bill"]):
        lines.append(
            f"Your **{method_label}** predicts **{pred_units} kWh** for your {home.get('cycle_days', 60)}-day cycle."
        )
        if bc.get("slabs_configured"):
            curr = bc.get("current_slab") or {}
            lines.append(
                f"• Estimated bill: **₹{bc.get('total_amount', 0):,.2f}** in **{curr.get('label', 'current slab')}** (₹{curr.get('rate_per_kwh', 0)}/kWh)."
            )
            if bc.get("slab_crossed"):
                lines.append(
                    "• **Slab Guard Alert:** Your predicted usage crosses into a higher tariff slab. Cutting non-essential AC/geyser hours can likely bring you back below the threshold."
                )
            elif bc.get("next_slab"):
                lines.append(
                    f"• You are **{bc.get('units_to_next_slab')} kWh** away from **{bc['next_slab'].get('label')}**."
                )
        else:
            lines.append(
                "• Your **tariff slab table is currently empty** (WattWise never hardcodes utility rates). Check official TNEB rates and enter them in **Settings** to calculate exact ₹ amounts and Slab Guard thresholds."
            )

    elif any(w in q for w in ["live", "today", "meter", "high", "why", "spike"]):
        latest = live.get("latest")
        today_u = live.get("today_daily_units")
        lines.append(
            f"Here is your live & recent snapshot for **{home.get('home_name', 'your home')}**:"
        )
        if latest:
            sim_tag = " *(SIMULATED)*" if latest.get("is_simulated") else ""
            lines.append(
                f"• Live load: **{latest['watts']} W**{sim_tag}, today's units = **{today_u} kWh** (**{ds.get('status', 'Unknown')}** vs your bill avg of {ds.get('baseline_daily_avg')} kWh/day using ±20% threshold)."
            )
        else:
            lines.append("• No live meter readings recorded yet today.")
        if cal_items:
            top = cal_items[0]
            lines.append(
                f"• Highest calibrated contributor: **{top['name']}** ({top['watts']:.0f} W, ~{top['share_pct']}% / {top.get('calibrated_units')} kWh of your latest bill)."
            )

    else:
        # Comprehensive summary
        lines.append(
            f"**Home Energy Summary ({home.get('home_name', 'My Home')}, {home.get('city', 'Chennai')}):**"
        )
        lines.append(
            f"• **Prediction:** {pred_units} kWh over {home.get('cycle_days', 60)} days ({daily_avg} kWh/day via {method_label})."
        )
        if bc.get("slabs_configured"):
            lines.append(
                f"• **Estimated Bill:** ₹{bc.get('total_amount', 0):,.2f} ({(bc.get('current_slab') or {}).get('label', '')})."
            )
        else:
            lines.append(
                "• **Tariff Slabs:** Empty — check official TNEB rates and configure slabs in Settings for ₹ estimates."
            )
        if cal_items:
            top2 = ", ".join(f"{i['name']} ({i['share_pct']}%)" for i in cal_items[:2])
            lines.append(f"• **Top calibrated loads:** {top2}.")
        if tips:
            lines.append(f"• **Top rule-based action:** {tips[0]['recommendation']}")

    lines.append(f"\n_{notice}_")
    return "\n".join(lines)


def ask_ai_coach(
    question: str, context_data: dict[str, Any], recent_history: list[dict]
) -> dict[str, Any]:
    """
    Answer user energy questions using Gemini grounded strictly in the user's own
    bill history, calibrated appliances, editable slab table, and live meter telemetry.
    Provides a rich data-grounded fallback when GEMINI_API_KEY is unset.
    """
    client = _get_client()
    if client is None:
        reply = _build_grounded_coach_reply(
            question,
            context_data,
            "Local data-grounded mode active — add GEMINI_API_KEY in backend/.env for full Gemini conversational AI.",
        )
        return {"used_gemini": False, "reply": reply}

    system_prompt = (
        "You are WattWise AI Coach, a friendly, practical energy-saving advisor for a Tamil Nadu home. "
        "Always ground your answer strictly in the homeowner's real data provided below (bills, calibrated "
        "appliances, editable tariff slabs, live telemetry, and Open-Meteo weather schedule). "
        "Never invent tariff rates if the user's slab table is empty — remind them to check official TNEB rates in Settings. "
        "Never suggest turning off essential appliances (fridge, router, medical devices). "
        "Use 'likely' and 'estimate' wording for projected savings. Be concise, specific, and actionable.\n\n"
        f"HOMEOWNER DATA CONTEXT:\n{json.dumps(context_data, default=str)}"
    )

    history_lines = []
    for msg in recent_history[-6:]:
        history_lines.append(f"{msg['role'].upper()}: {msg['content']}")
    history_block = "\n".join(history_lines)

    full_input = (
        f"{system_prompt}\n\n"
        + (f"RECENT CONVERSATION:\n{history_block}\n\n" if history_block else "")
        + f"USER QUESTION: {question}"
    )

    try:
        interaction = client.interactions.create(
            model=settings.GEMINI_MODEL,
            input=full_input,
        )
        if interaction.output_text:
            return {
                "used_gemini": True,
                "model": settings.GEMINI_MODEL,
                "reply": interaction.output_text,
            }
    except Exception:
        pass

    # Fallback to generate_content API
    try:
        resp = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=full_input,
        )
        if resp.text:
            return {
                "used_gemini": True,
                "model": settings.GEMINI_MODEL,
                "reply": resp.text,
            }
    except Exception as exc:
        reply = _build_grounded_coach_reply(
            question,
            context_data,
            f"Gemini API fallback ({exc}) — answered from your local WattWise data.",
        )
        return {"used_gemini": False, "reply": reply}

    return {
        "used_gemini": False,
        "reply": _build_grounded_coach_reply(
            question,
            context_data,
            "Answered from your local WattWise data.",
        ),
    }


class AiInsightsSchema(BaseModel):
    headline: str
    anomaly_note: str
    ev_tip: str
    drivers: list[str]
    actions: list[dict[str, Any]]


def generate_ai_insights(context_data: dict[str, Any]) -> dict[str, Any]:
    """
    Generate structured AI Energy Audit & Anomaly Explanation grounded in the
    homeowner's real bills, appliances, live telemetry, and weather forecast.
    """
    bills = context_data.get("bills_summary", [])
    pred = context_data.get("prediction", {})
    bc = pred.get("bill_calculation", {})
    cal_items = context_data.get("calibrated_appliances", {}).get("items", [])
    tips = context_data.get("rule_based_tips", {}).get("tips", [])
    live = context_data.get("live_telemetry", {})
    ds = live.get("daily_status", {})

    pred_units = pred.get("predicted_units")
    daily_avg = pred.get("daily_avg")

    # Deterministic data-grounded baseline (also used as fallback if GEMINI_API_KEY is unset)
    ev_app = next(
        (i for i in cal_items if "ev" in i["name"].lower() or i["watts"] >= 2500),
        None,
    )
    top_app = cal_items[0] if cal_items else None
    essentials = [i["name"] for i in cal_items if i.get("is_essential")]

    if not bills:
        return {
            "used_gemini": False,
            "headline": "Upload an electricity bill to unlock AI consumption auditing",
            "anomaly_note": "No historical bill baseline is saved yet for ±20% anomaly comparison.",
            "ev_tip": (
                f"Detected {ev_app['name']} ({ev_app['watts']:.0f} W) — shift charging to off-peak night hours."
                if ev_app
                else "Add your high-wattage appliances (AC, Geyser, EV Charger) on Appliances."
            ),
            "drivers": [
                "No saved bills yet — upload a bill PDF/photo or load the sample dataset.",
                f"{len(cal_items)} appliance(s) currently tracked.",
            ],
            "actions": [],
        }

    latest_bill = bills[0]
    prev_bill = bills[1] if len(bills) > 1 else None
    trend_driver = (
        f"Latest bill ({latest_bill['units']} kWh) is "
        + (
            f"{abs(latest_bill['units'] - prev_bill['units']):.0f} kWh "
            f"{'higher' if latest_bill['units'] >= prev_bill['units'] else 'lower'} than the prior cycle ({prev_bill['units']} kWh)."
            if prev_bill
            else f"averaging {latest_bill['daily_avg']:.1f} kWh/day over {latest_bill['billing_days']} days."
        )
    )

    drivers = [
        trend_driver,
        (
            f"Top calibrated load: {top_app['name']} ({top_app['watts']:.0f} W) accounts for ~{top_app['share_pct']}% of your latest bill."
            if top_app
            else "Add appliances to see calibrated share per device."
        ),
        (
            f"Slab status: {bc['current_slab']['label']} (est. ₹{bc['total_amount']:,.0f})."
            if bc.get("slabs_configured") and bc.get("current_slab")
            else "Tariff slab table is empty — check official TNEB rates in Settings for ₹ estimates."
        ),
    ]

    pct = ds.get("pct_diff")
    today_u = ds.get("today_daily_units")
    if pct is not None and today_u is not None:
        anomaly_note = (
            f"Today's usage ({today_u:.1f} kWh) is {abs(pct):.0f}% "
            f"{'above' if pct >= 0 else 'below'} your bill average ({ds.get('baseline_daily_avg')} kWh/day) — status: {ds.get('status')}."
        )
    else:
        anomaly_note = "Stream ESP32/simulator telemetry to compare today's usage against your ±20% threshold."

    ev_tip = (
        f"{ev_app['name']} ({ev_app['watts']:.0f} W) is your largest flexible load — shifting charging/heavy runs to overnight off-peak hours helps flatten evening peaks."
        if ev_app
        else "Batch washing & ironing on weekends and pre-cool rooms before evening peak hours."
    )

    actions = [
        {
            "appliance": t["appliance_name"],
            "action": f"Reduce by ~{t['hours_off_per_day']} hrs/day",
            "likely_units_saved": t["likely_units_saved"],
            "estimated_rupees": t["estimated_rupees_saved"],
        }
        for t in tips[:3]
    ]

    fallback_result = {
        "used_gemini": False,
        "headline": (
            f"Predicted {pred_units} kWh ({daily_avg} kWh/day) via {pred.get('method_label', 'forecast')}"
            + (f" • Essentials protected: {', '.join(essentials)}" if essentials else "")
        ),
        "anomaly_note": anomaly_note,
        "ev_tip": ev_tip,
        "drivers": drivers,
        "actions": actions,
    }

    client = _get_client()
    if client is None:
        return fallback_result

    prompt = (
        "Analyze this Tamil Nadu household's electricity data and return a JSON audit matching the schema. "
        "Keep drivers concise (max 3), never suggest turning off essential appliances (fridge/router), "
        "never invent TNEB rates if slabs are empty, and use 'likely'/'estimate' wording.\n\n"
        f"DATA:\n{json.dumps(context_data, default=str)}"
    )
    try:
        interaction = client.interactions.create(
            model=settings.GEMINI_MODEL,
            input=prompt,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": AiInsightsSchema.model_json_schema(),
            },
        )
        parsed = AiInsightsSchema.model_validate_json(interaction.output_text)
        return {"used_gemini": True, **parsed.model_dump()}
    except Exception:
        return fallback_result
