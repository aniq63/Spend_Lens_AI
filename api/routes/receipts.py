
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from api.database.connection import get_db
from api.database.models import Category
from api.routes.auth import get_current_user
from api.schemas.receipt import (
    ReceiptConfirmRequest,
    ReceiptSavedResponse,
    ReceiptScanResponse,
)
from api.services.ocr_service import OCRSpaceService
from api.services.receipt_parser import ReceiptParser
from api.services.receipt_service import ReceiptService
from api.utilis.logging import logger


router = APIRouter(
    prefix="/receipts",
    tags=["Receipts"],
)


MAX_IMAGE_SIZE = 10 * 1024 * 1024

ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
}


def get_user_id(current_user) -> UUID:
    """Support either a Supabase user dictionary or a user object."""

    user_id = (
        current_user.get("id")
        if isinstance(current_user, dict)
        else getattr(current_user, "id", None)
    )

    if not user_id:
        raise HTTPException(
            status_code=401,
            detail="Invalid authenticated user",
        )

    try:
        return UUID(str(user_id))
    except ValueError:
        raise HTTPException(
            status_code=401,
            detail="Invalid authenticated user ID",
        )


def get_category_names(db: Session, user_id: UUID) -> list[str]:

    categories = ReceiptService.get_user_categories(
        db,
        user_id,
    )

    return list(dict.fromkeys(
        category.name for category in categories
    ))


@router.post(
    "/scan",
    response_model=ReceiptScanResponse,
    status_code=status.HTTP_200_OK,
)
async def scan_receipt(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Only JPEG, PNG and WebP images are supported",
        )

    image_bytes = await file.read()

    if not image_bytes:
        raise HTTPException(
            status_code=400,
            detail="Uploaded image is empty",
        )

    if len(image_bytes) > MAX_IMAGE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image must be 10 MB or smaller",
        )

    categories = get_category_names(db, user_id)

    if not categories:
        raise HTTPException(
            status_code=400,
            detail="Please configure your categories first",
        )

    try:
        ocr_service = OCRSpaceService()
        parser = ReceiptParser()

        # Blocking HTTP and LLM calls run in FastAPI's threadpool.
        ocr_result = await run_in_threadpool(
            ocr_service.extract_text,
            image_bytes,
            file.filename or "receipt.jpg",
            file.content_type,
        )

        parsed_data = await run_in_threadpool(
            parser.parse,
            ocr_result["extracted_text"],
            categories,
        )

        warnings = list(parsed_data.get("notes", []))

        if not parsed_data.get("merchant_name"):
            warnings.append("Merchant name needs review")

        if not parsed_data.get("receipt_date"):
            warnings.append("Receipt date needs review")

        if parsed_data.get("total") is None:
            warnings.append("Receipt total needs review")

        if not parsed_data.get("items"):
            warnings.append("No purchased items were identified")

        for index, item in enumerate(
            parsed_data.get("items", []),
            start=1,
        ):
            if item.get("quantity") is None:
                warnings.append(
                    f"Item {index}: quantity needs review"
                )

            if item.get("line_total") is None:
                warnings.append(
                    f"Item {index}: price needs review"
                )

        return ReceiptScanResponse(
            extracted_text=ocr_result["extracted_text"],
            ocr_confidence=ocr_result["ocr_confidence"],
            processing_time_ms=ocr_result["processing_time_ms"],
            parsed_data=parsed_data,
            warnings=warnings,
        )

    except HTTPException:
        raise

    except Exception:
        logger.exception(
            "Receipt scan failed for user %s",
            user_id,
        )

        raise HTTPException(
            status_code=502,
            detail="Unable to process receipt. Please try again.",
        )


@router.post(
    "/confirm",
    response_model=ReceiptSavedResponse,
    status_code=status.HTTP_201_CREATED,
)
def confirm_receipt(
    payload: ReceiptConfirmRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    if payload.source != "ocr":
        raise HTTPException(
            status_code=400,
            detail="Use the manual endpoint for manual expenses",
        )

    if not payload.ocr_text:
        raise HTTPException(
            status_code=400,
            detail="OCR text is required for an OCR receipt",
        )

    try:
        receipt = ReceiptService.save_receipt(
            db,
            user_id,
            payload,
        )

        return ReceiptSavedResponse(
            id=str(receipt.id),
            message="Receipt saved successfully",
            source=receipt.source,
            processing_state=receipt.processing_state,
            item_count=len(payload.items),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        )

    except Exception:
        logger.exception(
            "Receipt confirmation failed for user %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to save receipt",
        )


@router.post(
    "/manual",
    response_model=ReceiptSavedResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_manual_expense(
    payload: ReceiptConfirmRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = get_user_id(current_user)

    if payload.source != "manual":
        raise HTTPException(
            status_code=400,
            detail="Manual endpoint requires source='manual'",
        )

    if payload.ocr_text:
        raise HTTPException(
            status_code=400,
            detail="Manual expenses cannot contain OCR text",
        )

    try:
        receipt = ReceiptService.save_receipt(
            db,
            user_id,
            payload,
        )

        return ReceiptSavedResponse(
            id=str(receipt.id),
            message="Manual expense saved successfully",
            source=receipt.source,
            processing_state=receipt.processing_state,
            item_count=len(payload.items),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        )

    except Exception:
        logger.exception(
            "Manual expense creation failed for user %s",
            user_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to save manual expense",
        )
