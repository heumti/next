from typing import Literal, Optional
from pydantic import BaseModel, Field


class SplitTextPayload(BaseModel):
    text: str = Field(..., min_length=2, max_length=30000)
    mode: Literal["auto", "paragraph", "sentence", "ai"] = "auto"


class InitialSegment(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    story_text: str = Field(..., min_length=1, max_length=10000)


class CreateProjectPayload(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    source_text: str = Field(..., min_length=1, max_length=30000)
    segments: list[InitialSegment] = Field(..., min_length=1, max_length=50)
    auto_expand: bool = False


class ProjectIdPayload(BaseModel):
    project_id: int = Field(..., ge=1)


class ExpandAllPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    user_prompt: Optional[str] = Field(default=None, max_length=1000)
    extra_context: Optional[str] = Field(default=None, max_length=5000)


class ExpandNodePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    node_id: int = Field(..., ge=1)
    user_prompt: Optional[str] = Field(default=None, max_length=1000)
    extra_context: Optional[str] = Field(default=None, max_length=5000)
    split_sentences: bool = False


class SplitNodeToSentencesPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    node_id: int = Field(..., ge=1)
    auto_expand: bool = False
    user_prompt: Optional[str] = Field(default=None, max_length=1000)


class KeepNodePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    node_id: int = Field(..., ge=1)
    keep: bool = True


class ModifyNodePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    node_id: int = Field(..., ge=1)
    mode: Literal["manual", "ai"] = "ai"
    title: Optional[str] = Field(default=None, max_length=200)
    story_text: Optional[str] = Field(default=None, max_length=15000)
    user_prompt: Optional[str] = Field(default=None, max_length=1000)


class ModifyAndExpandNodePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    node_id: int = Field(..., ge=1)
    user_prompt: str = Field(..., min_length=1, max_length=1000)
    extra_context: Optional[str] = Field(default=None, max_length=5000)
    split_sentences: bool = False


class DeleteNodePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    node_id: int = Field(..., ge=1)


class CompileStoryPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    mode: Literal["base_document", "prefer_kept", "kept_only", "latest_branch"] = "prefer_kept"


class RequestRoundExpandPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    user_prompt: Optional[str] = Field(default=None, max_length=1000)
    extra_context: Optional[str] = Field(default=None, max_length=5000)
    sentence_notes: Optional[dict[str, str]] = None


class ReExpandRoundItemPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    item_id: int = Field(..., ge=1)
    extra_context: str = Field(..., min_length=1, max_length=5000)
    user_prompt: Optional[str] = Field(default=None, max_length=1000)


class UpdateRoundItemPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    item_id: int = Field(..., ge=1)
    choice: Literal["keep_original", "use_expanded", "use_modified", "deleted"]
    mode: Literal["manual", "ai"] = "manual"
    modified_text: Optional[str] = Field(default=None, max_length=15000)
    user_prompt: Optional[str] = Field(default=None, max_length=1000)


class CommitRoundPayload(BaseModel):
    project_id: int = Field(..., ge=1)


class AddReferencePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    category: Literal["인물 설정", "세계관/배경", "사건/복선", "참고 자료"] = "참고 자료"
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1, max_length=10000)


class ToggleReferencePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    reference_id: int = Field(..., ge=1)
    is_enabled: bool


class DeleteReferencePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    reference_id: int = Field(..., ge=1)


class AutoExpandStoryPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    location_info: Optional[str] = Field(default="", max_length=1000)
    time_info: Optional[str] = Field(default="", max_length=1000)
    related_info: Optional[str] = Field(default="", max_length=5000)
    target_stages: int = Field(default=3, ge=1, le=3)
    generate_image: bool = True


class RegenerateStoryImagePayload(BaseModel):
    project_id: int = Field(..., ge=1)
    expansion_id: Optional[int] = Field(default=None, ge=1)
    custom_image_prompt: Optional[str] = Field(default=None, max_length=2000)


class ApplyAutoExpansionPayload(BaseModel):
    project_id: int = Field(..., ge=1)
    expansion_id: Optional[int] = Field(default=None, ge=1)
