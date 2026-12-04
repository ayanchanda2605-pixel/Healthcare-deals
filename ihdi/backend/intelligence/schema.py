"""Strict schema for what the AI may return. Anything that does not fit is rejected, not repaired."""
import re
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

TxType = Literal["acquisition", "minority_stake", "divestment", "merger", "pe_investment", "vc_funding", "ipo",
                 "follow_on_offer", "preferential_allotment", "qip", "joint_venture", "licensing",
                 "strategic_partnership", "other"]
Status = Literal["announced", "pending", "completed", "terminated", "unknown"]
Basis = Literal["enterprise_value", "equity_value", "investment_amount", "consideration", "undetermined"]
SECTORS = ["Pharmaceuticals", "Hospitals and Healthcare Services", "Diagnostics",
           "Medical Devices and Equipment", "Biotechnology and Life Sciences", "Healthcare Technology"]
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class Extraction(BaseModel):
    is_healthcare_related: bool
    is_india_related: bool
    is_transaction: bool
    transaction_type: Optional[TxType] = None
    acquirers: list[str] = Field(default_factory=list)   # acquirers or investors
    targets: list[str] = Field(default_factory=list)     # targets or issuers
    sellers: list[str] = Field(default_factory=list)
    sector: Optional[str] = None
    sub_sector: Optional[str] = None
    announcement_date: Optional[str] = None
    agreement_date: Optional[str] = None
    completion_date: Optional[str] = None
    transaction_value: Optional[float] = None
    currency: Optional[str] = None
    value_unit: Optional[str] = None
    value_basis: Basis = "undetermined"
    stake_percentage: Optional[float] = None
    investment_amount: Optional[float] = None
    transaction_status: Status = "unknown"
    strategic_rationale: Optional[str] = None
    transaction_summary: Optional[str] = None
    evidence: list[str] = Field(default_factory=list)
    undisclosed_fields: list[str] = Field(default_factory=list)
    confidence_score: float = Field(ge=0, le=1)

    # Labels the model gets slightly wrong fall back to the safe default. Facts are never filled in.
    @field_validator("value_basis", mode="before")
    @classmethod
    def _basis(cls, v):
        ok = ("enterprise_value", "equity_value", "investment_amount", "consideration", "undetermined")
        return v if v in ok else "undetermined"

    @field_validator("transaction_status", mode="before")
    @classmethod
    def _status(cls, v):
        ok = ("announced", "pending", "completed", "terminated", "unknown")
        return v if v in ok else "unknown"

    @field_validator("acquirers", "targets", "sellers", "evidence", "undisclosed_fields", mode="before")
    @classmethod
    def _lists(cls, v):
        if v is None:
            return []
        if isinstance(v, str):
            return [v] if v.strip() else []
        return [str(x) for x in v if x]

    # Same unit or currency written differently becomes one spelling. Numbers are never converted.
    @field_validator("value_unit", mode="before")
    @classmethod
    def _unit(cls, v):
        if not isinstance(v, str) or not v.strip():
            return None
        u = v.strip().lower().rstrip(".")
        table = {"cr": "crore", "crs": "crore", "crore": "crore", "crores": "crore",
                 "lakh": "lakh", "lakhs": "lakh", "lac": "lakh", "lacs": "lakh",
                 "m": "million", "mn": "million", "mln": "million", "million": "million", "millions": "million",
                 "b": "billion", "bn": "billion", "billion": "billion", "billions": "billion"}
        return table.get(u, u)

    @field_validator("currency", mode="before")
    @classmethod
    def _currency(cls, v):
        if not isinstance(v, str) or not v.strip():
            return None
        c = v.strip().upper().replace(".", "")
        table = {"RS": "INR", "₹": "INR", "INR": "INR", "RUPEES": "INR", "$": "USD", "US$": "USD", "USD": "USD",
                 "€": "EUR", "EUR": "EUR", "£": "GBP", "GBP": "GBP"}
        return table.get(c, c)

    @field_validator("announcement_date", "agreement_date", "completion_date")
    @classmethod
    def _dates(cls, v):
        return v if v is None or _DATE.match(v) else None  # bad date becomes unknown, not a guess

    @field_validator("transaction_value", "investment_amount", "stake_percentage", mode="before")
    @classmethod
    def _plain_number(cls, v):
        """Models sometimes answer "undisclosed" or "1,200" instead of a number. A plain number is read.
        Anything else (words, ranges, "1.2 billion") becomes None, meaning undisclosed. Never guessed."""
        if v is None or isinstance(v, bool):
            return None
        if isinstance(v, (int, float)):
            return v
        if isinstance(v, str):
            t = re.sub(r"[,\s]|^(?:rs\.?|inr|usd|us\$|\$|₹)", "", v.strip().lower()).rstrip("%")
            return float(t) if re.fullmatch(r"\d+(?:\.\d+)?", t) else None
        return None

    @field_validator("transaction_value", "investment_amount")
    @classmethod
    def _amounts(cls, v):
        return v if v is not None and v > 0 else None  # zero or negative means undisclosed

    @field_validator("stake_percentage")
    @classmethod
    def _stake(cls, v):
        return v if v is not None and 0 < v <= 100 else None

    @field_validator("sector")
    @classmethod
    def _sector(cls, v):
        return v if v in SECTORS else None

    @model_validator(mode="after")
    def _consistency(self):
        if self.transaction_value is None:
            self.currency = self.currency if self.investment_amount is not None else None
        if self.is_transaction and not (self.acquirers or self.targets):
            self.is_transaction = False  # a deal with no named party is not usable
        return self
