
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.routes.auth import get_current_user
from api.schemas.report import (
    MonthlyReportResponse,
    MonthlyReportGenerateResponse,
)
from api.services.report_service import MonthlyReportService
from api.utilis.logging import logger


router = APIRouter(
    prefix="/reports",
    tags=["Monthly Reports"],
)


def authenticated_user_id(current_user) -> UUID:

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


@router.post(
    "/{year}/{month}/generate",
    response_model=MonthlyReportGenerateResponse,
)
def generate_monthly_report(
    year: int,
    month: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    try:
        report = MonthlyReportService.generate_report(
            db,
            user_id,
            year,
            month,
        )

        return {
            "message": "Monthly report generated successfully",
            "report": report,
        }

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        )

    except Exception:
        logger.exception(
            "Monthly report generation failed for user %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to generate monthly report",
        )


@router.get(
    "/",
    response_model=list[MonthlyReportResponse],
)
def list_monthly_reports(
    limit: int = Query(default=12, ge=1, le=60),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    return MonthlyReportService.get_reports(
        db,
        user_id,
        limit,
        offset,
    )


@router.get(
    "/{year}/{month}",
    response_model=MonthlyReportResponse,
)
def get_monthly_report(
    year: int,
    month: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    if month < 1 or month > 12:
        raise HTTPException(
            status_code=422,
            detail="Month must be between 1 and 12",
        )

    report = MonthlyReportService.get_report(
        db,
        user_id,
        year,
        month,
    )

    if not report:
        raise HTTPException(
            status_code=404,
            detail="Monthly report not found",
        )

    return report
