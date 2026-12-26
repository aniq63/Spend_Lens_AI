
from datetime import date
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, Field, ConfigDict, field_validator, model_validator


SUPPORTED_CURRENCIES = {"USD", "GBP", "PKR", "EUR"}


class ReceiptItemInput(BaseModel):

    raw_name: str = Field(min_length=1, max_length=255)
    normalized_name: str = Field(min_length=1, max_length=255)

    quantity: Decimal = Field(gt=0)
    unit: Optional[str] = Field(default=None, max_length=30)

    unit_price: Optional[Decimal] = Field(default=None, ge=0)
    line_total: Decimal = Field(ge=0)

    category_name: str = Field(min_length=1, max_length=100)


class ReceiptConfirmRequest(BaseModel):

    merchant_name: Optional[str] = Field(default=None, max_length=200)
    receipt_date: date

    receipt_category: Optional[str] = Field(
        default=None,
        max_length=100,
    )

    payment_method: Optional[str] = Field(
        default=None,
        max_length=100,
    )

    subtotal: Optional[Decimal] = Field(default=None, ge=0)
    discount: Decimal = Field(default=Decimal("0"), ge=0)
    tax: Decimal = Field(default=Decimal("0"), ge=0)
    total: Decimal = Field(ge=0)

    currency_code: str
    items: list[ReceiptItemInput] = Field(min_length=1)

    ocr_text: Optional[str] = None
    ocr_confidence: Optional[Decimal] = Field(
        default=None,
        ge=0,
        le=100,
    )

    source: str = "ocr"

    @field_validator("currency_code")
    @classmethod
    def validate_currency(cls, value):

        value = value.upper()

        if value not in SUPPORTED_CURRENCIES:
            raise ValueError("Unsupported currency")

        return value

    @field_validator("source")
    @classmethod
    def validate_source(cls, value):

        if value not in {"ocr", "manual"}:
            raise ValueError("Source must be ocr or manual")

        return value

    @model_validator(mode="after")
    def validate_items(self):

        if self.source == "manual" and self.ocr_text:
            raise ValueError("Manual receipts should not contain OCR text")

        return self


class ReceiptScanResponse(BaseModel):

    extracted_text: str
    ocr_confidence: Optional[float] = None
    processing_time_ms: Optional[int] = None
    parsed_data: dict
    warnings: list[str] = Field(default_factory=list)


class ReceiptSavedResponse(BaseModel):

    id: str
    message: str
    source: str
    processing_state: str
    item_count: int
