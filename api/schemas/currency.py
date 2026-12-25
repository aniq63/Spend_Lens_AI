
from pydantic import BaseModel, Field


class CurrencyResponse(BaseModel):
    code: str
    name: str
    symbol: str


class CurrencyUpdateRequest(BaseModel):
    currency_code: str = Field(
        ...,
        min_length=3,
        max_length=3,
        pattern=r"^[A-Za-z]{3}$"
    )


class CurrencyPreferenceResponse(BaseModel):
    message: str
    preferred_currency_code: str
