from pydantic import BaseModel, ConfigDict


class AIServiceItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    description: str
    icon_key: str
    badge_color: str
    route_path: str
    is_active: bool
    default_order: int


class PersonalRecommendationItem(BaseModel):
    id: int
    slug: str
    name: str
    description: str
    icon_key: str
    badge_color: str
    route_path: str
    my_clicks: int
    my_duration_seconds: int
    score: float
    is_fallback: bool


class GlobalRecommendationItem(BaseModel):
    id: int
    slug: str
    name: str
    description: str
    icon_key: str
    badge_color: str
    route_path: str
    total_clicks: int
    total_duration_seconds: int
    score: float
    is_fallback: bool


class DashboardResponse(BaseModel):
    personal_top3: list[PersonalRecommendationItem]
    global_top3: list[GlobalRecommendationItem]
    all_services: list[AIServiceItem]
