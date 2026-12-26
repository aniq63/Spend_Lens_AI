
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from api.database.connection import get_db
from api.routes.auth import get_current_user
from api.schemas.assistant import (
    ConversationCreate,
    ConversationResponse,
    ConversationHistoryResponse,
    MessageCreate,
    MessageResponse,
    AssistantChatResponse,
)
from api.services.assistant_service import AssistantService
from api.utilis.logging import logger


router = APIRouter(
    prefix="/assistant",
    tags=["AI Assistant"],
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
    "/conversations",
    response_model=ConversationResponse,
    status_code=201,
)
def create_conversation(
    payload: ConversationCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    return AssistantService.create_conversation(
        db,
        user_id,
        payload.title,
    )


@router.get(
    "/conversations",
    response_model=list[ConversationResponse],
)
def list_conversations(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    return AssistantService.get_conversations(
        db,
        user_id,
        limit,
        offset,
    )


@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationHistoryResponse,
)
def get_conversation_history(
    conversation_id: UUID,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    conversation = AssistantService.get_conversation(
        db,
        user_id,
        conversation_id,
    )

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found",
        )

    messages = AssistantService.get_messages(
        db,
        user_id,
        conversation_id,
    )

    return {
        "conversation": conversation,
        "messages": messages,
    }


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=AssistantChatResponse,
)
async def send_assistant_message(
    conversation_id: UUID,
    payload: MessageCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    conversation = AssistantService.get_conversation(
        db,
        user_id,
        conversation_id,
    )

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found",
        )

    try:
        service = AssistantService()

        user_message, assistant_message = await run_in_threadpool(
            service.send_message,
            db,
            user_id,
            conversation,
            payload.content,
        )

        return AssistantChatResponse(
            conversation_id=conversation.id,
            user_message=user_message,
            assistant_message=assistant_message,
        )

    except Exception:
        logger.exception("Assistant request failed")

        raise HTTPException(
            status_code=502,
            detail="The AI assistant is temporarily unavailable",
        )


@router.delete(
    "/conversations/{conversation_id}",
    status_code=204,
)
def delete_conversation(
    conversation_id: UUID,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):

    user_id = authenticated_user_id(current_user)

    deleted = AssistantService.delete_conversation(
        db,
        user_id,
        conversation_id,
    )

    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found",
        )

    return None
