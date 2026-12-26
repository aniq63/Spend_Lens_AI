
from uuid import UUID
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.routes.auth import get_current_user
from api.schemas.analytics import AnalyticsResponse
from api.services.analytics_service import AnalyticsService
from api.utilis.logging import logger


router = APIRouter(
    prefix="/analytics",
    tags=["Analytics"],
)


def get_user_id(current_user) -> UUID:
    user_id = (
        current_user.get("id")
        if isinstance(current_user, dict)
        else getattr(current_user, "id", None)
    )

    try:
        return UUID(str(user_id))
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=401,
            detail="Invalid authenticated user",
        )


@router.get(
    "/",
    response_model=AnalyticsResponse,
)
def get_analytics(
    year: Optional[int] = Query(None, ge=2000, le=2100),
    month: Optional[int] = Query(None, ge=1, le=12),

    currency_code: Optional[str] = Query(
        None,
        min_length=3,
        max_length=3,
    ),

    merchant_limit: int = Query(5, ge=1, le=20),

    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    try:
        return AnalyticsService.get_analytics(
            db=db,
            user_id=user_id,
            year=year,
            month=month,
            currency_code=currency_code,
            merchant_limit=merchant_limit,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        )

    except Exception:
        logger.exception(
            "Analytics request failed for user %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to generate analytics",
        )
