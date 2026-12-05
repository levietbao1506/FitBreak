"""Authenticated export and deletion of user owned data."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.database import service_client
from app.services.game_transactions import game_transaction
from app.core.token_authorization import tokenAuthorization, token_authorization

router = APIRouter(prefix="/api/privacy", tags=["Privacy Center"])

@router.get("/export")
def export_user_data(
    offset: int = Query(0, ge=0),
    auth: tokenAuthorization = Depends(token_authorization),
):
    limit = 100
    try:
        page = service_client().rpc("fitbreak_export_user_page", {
            "p_user": auth.user_id, "p_offset": offset, "p_limit": limit,
        }).execute().data
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Chưa thể xuất dữ liệu cá nhân.") from exc
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "user_id": auth.user_id,
        "email": auth.user_email,
        "data": page["data"],
        "next_offset": offset + limit if page["has_more"] else None,
    }


@router.delete("/health-logs")
def clear_health_logs(auth: tokenAuthorization = Depends(token_authorization)):
    game_transaction("fitbreak_clear_health_logs", auth.user_id)
    return {"status": "success", "cleared_tables": ["vitals", "health_states"]}


@router.delete("/account")
def delete_account_permanently(auth: tokenAuthorization = Depends(token_authorization)):
    if not auth.user_id:
        raise HTTPException(status_code=401, detail="Authentication required.")
    game_transaction("fitbreak_delete_user_data", auth.user_id)
    try:
        service_client().auth.admin.delete_user(auth.user_id)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Dữ liệu ứng dụng đã xóa. Chưa thể xóa tài khoản đăng nhập, vui lòng thử lại.",
        ) from exc
    return {"status": "success"}
