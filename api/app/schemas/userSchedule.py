from typing import Annotated, Literal

from pydantic import BaseModel, Field


Day = Literal["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
TimeSlot = Annotated[str, Field(pattern=r"^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)-(?:[01]?\d|2[0-3])-(?:00|0|30)$")]


class ScheduledExercise(BaseModel, extra="allow"):
    exercise: str | None = Field(None, max_length=128)
    name: str | None = Field(None, max_length=128)


class ScheduledSlot(BaseModel, extra="allow"):
    exercises: list[ScheduledExercise] = Field(default_factory=list, max_length=100)


class UserScheduleUpsert(BaseModel):
    selected_time_slots: list[TimeSlot] = Field(default_factory=list, max_length=336)
    workout_schedule: dict[Day, Annotated[list[ScheduledSlot], Field(max_length=48)]] = Field(default_factory=dict)

