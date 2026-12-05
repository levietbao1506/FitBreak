from pydantic import BaseModel, Field
from typing import Annotated, Optional, List

ShortText = Annotated[str, Field(max_length=160)]

class FoodSuggestRequest(BaseModel):
    calories_need: int = Field(..., ge=0, description="Mục tiêu calo/ngày")
    protein_need: int = Field(..., ge=0, description="Mục tiêu protein (g)")
    daily_budget: int = Field(..., ge=0, description="Ngân sách VNĐ/ngày")
    aim: str = Field(..., max_length=120, description="Mục tiêu: Tăng cơ / Giảm cân / Cân bằng")
    diet_type: str = Field(..., max_length=120, description="Chế độ ăn: vegetarian / eatclean / home_cooked")
    allergen: Optional[str] = Field("", max_length=500, description="Dị ứng, phân cách bằng ;")
    exclude_dishes: Optional[List[ShortText]] = Field(default_factory=list, max_length=100, description="Danh sách món cũ cần loại bỏ để đổi món mới")
    food_recommendation: Optional[str] = Field(None, max_length=2000, description="Lời khuyên dinh dưỡng y tế từ hồ sơ/khám sức khỏe")
    # Optional để giữ tương thích client cũ. Router kích hoạt guardrail khi có
    # đủ dữ liệu nhân trắc học.
    height_cm: Optional[float] = Field(None, gt=0)
    weight_kg: Optional[float] = Field(None, gt=0)
    age: Optional[int] = None
    free_minutes_per_week: Optional[int] = Field(None, ge=0)
    medical_conditions: List[ShortText] = Field(default_factory=list, max_length=30)
    user_notes: str = Field("", max_length=2000)
