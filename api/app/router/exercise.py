from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.token_authorization import tokenAuthorization, token_authorization
from app.schemas.exerciseLog import exerciseLog
from app.services.game_transactions import game_transaction
from app.services.schedule_service import DF_EXERCISES_CACHE

router = APIRouter()
EXERCISES = DF_EXERCISES_CACHE.fillna("").to_dict("records")
EXERCISE_NAMES = {row["exercise"] for row in EXERCISES}
FITBREAK_TIMEZONE = ZoneInfo("Asia/Ho_Chi_Minh")


@router.get("/get-exercises")
def get_exercises(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    _auth: tokenAuthorization = Depends(token_authorization),
):
    return [{"id": index + 1, **row} for index, row in enumerate(EXERCISES[offset:offset + limit], offset)]


@router.get("/get-exercises/{exercise_id}")
def get_exercise(exercise_id: int, _auth: tokenAuthorization = Depends(token_authorization)):
    if not 1 <= exercise_id <= len(EXERCISES):
        raise HTTPException(status_code=404, detail="Không tìm thấy bài tập.")
    return {"id": exercise_id, **EXERCISES[exercise_id - 1]}


@router.get("/exercises-log/today")
def get_exercises_today(token: tokenAuthorization = Depends(token_authorization)):
    today = datetime.now(FITBREAK_TIMEZONE).date()
    start = datetime.combine(today, time.min, tzinfo=FITBREAK_TIMEZONE)
    end = start + timedelta(days=1)
    try:
        response = token.client.table("exercise_logs").select("exercise_id").eq(
            "user_id", token.user_id
        ).gte("completed_at", start.isoformat()).lt("completed_at", end.isoformat()).execute()
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Chưa thể tải bài tập đã hoàn thành.") from exc
    return {"date": today.isoformat(), "exercise_ids": sorted({row["exercise_id"] for row in response.data or []})}


@router.post("/exercises-log")
def log_exercise(data: exerciseLog, token: tokenAuthorization = Depends(token_authorization)):
    if data.exercise_id != "mini_break_task" and data.exercise_id not in EXERCISE_NAMES:
        raise HTTPException(status_code=422, detail="Bài tập không có trong danh mục.")
    return game_transaction("fitbreak_log_exercise", token.user_id, p_exercise=data.exercise_id)
