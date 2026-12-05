import logging

from fastapi import HTTPException

from app.core.database import service_client

logger = logging.getLogger(__name__)


def game_transaction(name: str, user_id: str, **params):
    """Call a service-role RPC using the user identity verified by FastAPI."""
    try:
        return service_client().rpc(name, {"p_user": user_id, **params}).execute().data
    except Exception as exc:
        code = getattr(exc, "code", None)
        logger.warning("Transaction %s failed (%s)", name, code or type(exc).__name__)
        errors = {
            "PT404": (404, "Không tìm thấy dữ liệu cần thiết."),
            "PT409": (409, "Thao tác chưa phù hợp với trạng thái hiện tại."),
            "PT422": (422, "Yêu cầu không hợp lệ với lịch tập hoặc vật phẩm hiện tại."),
        }
        status, detail = errors.get(code, (503, "Chưa thể cập nhật dữ liệu. Kiểm tra cấu hình và migration Supabase."))
        raise HTTPException(status_code=status, detail=detail) from exc
