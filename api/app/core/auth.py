import httpx
from supabase_auth.errors import AuthApiError
from fastapi import Request, HTTPException, status, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from app.core.database import supabase

security = HTTPBearer(auto_error=False)


def get_current_user(request: Request, credentials: HTTPAuthorizationCredentials = Depends(security)):
    token = None
    if credentials:
        token = credentials.credentials
    elif "access_token" in request.cookies:
        raw_cookie = request.cookies["access_token"]
        token = raw_cookie.replace("Bearer ", "").strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, 
            detail="Thiếu token xác thực"
        )
    
    try:
        user_response = supabase.auth.get_user(token)
        if not user_response or not user_response.user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, 
                detail="Token không hợp lệ hoặc đã bị vô hiệu hóa"
            )
        return {
            "user" : user_response.user.model_dump(),
            "token" : token
        }
    # except jwt.ExpiredSignatureError:
    #     raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")
    # except jwt.InvalidSignatureError:
    #     raise HTTPException(status_code=401, detail="Invalid token signature. Clear local storage and re-login.")
    except HTTPException:
        raise
    except AuthApiError as exc:
        if not 400 <= (exc.status or 0) < 500 or exc.status == 429:
            raise HTTPException(status_code=503, detail="Dịch vụ xác thực tạm thời không khả dụng.") from exc
        raise HTTPException(status_code=401, detail="Token không hợp lệ hoặc đã hết hạn.") from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Dịch vụ xác thực phản hồi quá chậm.") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Dịch vụ xác thực tạm thời không khả dụng.") from exc
