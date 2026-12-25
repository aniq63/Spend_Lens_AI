from uuid import UUID
from pydantic import BaseModel, Field


class CategoryResponse(BaseModel):
    id: UUID
    name: str
    icon: str | None = None
    colour: str | None = None
    is_system: bool
    is_selected: bool = False

    model_config = {"from_attributes": True}


class CategorySelectionRequest(BaseModel):
    category_ids: list[UUID] = Field(..., min_length=1)


class CategorySelectionResponse(BaseModel):
    message: str
    selected_category_ids: list[UUID]
