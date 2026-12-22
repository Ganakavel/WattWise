from typing import Optional
from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=6)
    full_name: str = Field(..., min_length=1)
    home_name: str = Field(default="My Tamil Nadu Home")
    city: str = Field(default="Chennai")


class LoginRequest(BaseModel):
    email: str
    password: str


class SettingsUpdateRequest(BaseModel):
    full_name: Optional[str] = None
    home_name: Optional[str] = None
    electricity_provider: Optional[str] = None
    city: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    cycle_days: Optional[int] = Field(default=None, ge=1, le=120)
    monthly_budget_target: Optional[float] = Field(default=None, ge=0)
    target_units: Optional[float] = Field(default=None, ge=0)
    correction_factor: Optional[float] = Field(default=None, ge=0.1, le=5.0)
    smart_meter_id: Optional[str] = None
    phone_number: Optional[str] = Field(default=None, max_length=24)
    sms_alerts_enabled: Optional[bool] = None
    voltage_high_limit: Optional[float] = Field(default=None, ge=210.0, le=300.0)
    voltage_low_limit: Optional[float] = Field(default=None, ge=100.0, le=230.0)
    watts_spike_limit: Optional[float] = Field(default=None, ge=500.0, le=20000.0)
    show_rupees: Optional[bool] = None
    reduce_animations: Optional[bool] = None
    dark_mode: Optional[bool] = None
    profile_image: Optional[str] = Field(default=None, max_length=700000)


class TariffSlabItem(BaseModel):
    from_unit: int = Field(..., ge=0)
    to_unit: Optional[int] = Field(default=None, ge=1)
    rate_per_kwh: float = Field(..., ge=0)
    fixed_charge: float = Field(default=0.0, ge=0)
    label: str = Field(default="")


class TariffSlabsUpdateRequest(BaseModel):
    slabs: list[TariffSlabItem]


class BillCreateRequest(BaseModel):
    invoice_id: str = Field(default="")
    units: float = Field(..., gt=0)
    billing_days: int = Field(..., ge=1, le=180)
    amount: float = Field(..., ge=0)
    start_date: str = Field(..., min_length=8)
    end_date: str = Field(..., min_length=8)
    source: str = Field(default="manual")
    notes: str = Field(default="")


class ApplianceCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    watts: float = Field(..., gt=0, le=50000)
    is_essential: bool = Field(default=False)


class ApplianceUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    watts: Optional[float] = Field(default=None, gt=0, le=50000)
    is_essential: Optional[bool] = None


class TelemetryIngestRequest(BaseModel):
    timestamp: Optional[str] = None
    watts: float = Field(..., ge=0)
    voltage: float = Field(default=230.0, ge=0)
    current: float = Field(default=0.0, ge=0)
    pf: float = Field(default=0.95, ge=0, le=1.0)
    kwh_total: float = Field(..., ge=0)
    is_simulated: bool = Field(default=False)
    source: str = Field(default="esp32")
    raw_uncorrected: bool = Field(default=True)


class ScheduleRuleCreateRequest(BaseModel):
    rule_date: Optional[str] = None
    appliance_name: str = Field(..., min_length=1)
    action_text: str = Field(..., min_length=1)
    rule_type: str = Field(default="custom")


class CoachChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)


class TestSmsRequest(BaseModel):
    message: Optional[str] = Field(default=None, max_length=400)


class SimulateVoltageAlertRequest(BaseModel):
    voltage: float = Field(default=258.0, ge=80.0, le=320.0)
    watts: Optional[float] = Field(default=None, ge=0.0, le=25000.0)
