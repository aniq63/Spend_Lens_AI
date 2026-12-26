from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from api.database.connection import get_db
from api.routes.auth import get_current_user
from api.schemas.dashboard import DashboardResponse
from api.services.dashboard_service import DashboardService
from api.utilis.logging import logger


router = APIRouter(
    prefix="/dashboard",
    tags=["Dashboard"],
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
    response_model=DashboardResponse,
)
def get_dashboard(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    try:
        return DashboardService.get_dashboard(
            db,
            user_id,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        )

    except Exception:
        logger.exception(
            "Dashboard request failed for user %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to load dashboard",
        )