
import sys

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.database.models import Profile
from api.routes.auth import get_current_user
from api.schemas.currency import (
    CurrencyResponse,
    CurrencyUpdateRequest,
    CurrencyPreferenceResponse,
)
from api.utilis.exception import MyException
from api.utilis.logging import logger


router = APIRouter(
    prefix="/currency",
    tags=["Currency"]
)


# Supported currencies currently shown in onboarding UI.
SUPPORTED_CURRENCIES = [
    {
        "code": "USD",
        "name": "US Dollar",
        "symbol": "$",
    },
    {
        "code": "GBP",
        "name": "British Pound",
        "symbol": "£",
    },
    {
        "code": "PKR",
        "name": "Pakistani rupee",
        "symbol": "Rs",
    },
    {
        "code": "EUR",
        "name": "Euro",
        "symbol": "€",
    },
]


@router.get(
    "/",
    response_model=list[CurrencyResponse],
)
def get_supported_currencies(
    current_user: dict = Depends(get_current_user),
):
    """Return the currencies available in onboarding."""

    return SUPPORTED_CURRENCIES


@router.get("/preference")
def get_currency_preference(
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get the authenticated user's preferred currency."""

    try:
        profile = db.query(Profile).filter(
            Profile.id == current_user["id"]
        ).first()

        if not profile:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User profile not found.",
            )

        return {
            "preferred_currency_code": profile.preferred_currency_code
        }

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception("Failed to retrieve currency preference.")

        raise MyException(
            "Unable to retrieve currency preference.",
            sys
        ) from exc


@router.put(
    "/preference",
    response_model=CurrencyPreferenceResponse,
)
def update_currency_preference(
    request: CurrencyUpdateRequest,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update the authenticated user's primary currency."""

    try:
        currency_code = request.currency_code.upper()

        supported_codes = {
            currency["code"] for currency in SUPPORTED_CURRENCIES
        }

        if currency_code not in supported_codes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported currency code.",
            )

        profile = db.query(Profile).filter(
            Profile.id == current_user["id"]
        ).first()

        if not profile:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User profile not found.",
            )

        profile.preferred_currency_code = currency_code

        db.commit()
        db.refresh(profile)

        logger.info(
            "Currency preference updated: user_id=%s currency=%s",
            current_user["id"],
            currency_code,
        )

        return CurrencyPreferenceResponse(
            message="Currency preference updated successfully.",
            preferred_currency_code=profile.preferred_currency_code,
        )

    except HTTPException:
        db.rollback()
        raise

    except Exception as exc:
        db.rollback()
        logger.exception("Failed to update currency preference.")

        raise MyException(
            "Unable to update currency preference.",
            sys
        ) from exc
