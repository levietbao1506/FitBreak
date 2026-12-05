import hashlib
import logging
import os
import httpx

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from supabase_auth.errors import AuthApiError, AuthWeakPasswordError


logger = logging.getLogger(__name__)

from starlette.concurrency import run_in_threadpool

from app.core.audit import audit_event
from app.core.database import SUPABASE_KEY, SUPABASE_URL, client_for
from app.core.rate_limiter import RateLimiter, _limiter
from app.schemas.authResponse import authResponse
from app.schemas.logIn import logIn
from app.schemas.signUp import signUp

router = APIRouter()


@router.post(
    "/register",
    dependencies=[Depends(RateLimiter(times=5, seconds=60, scope="auth:register"))],
)
async def register(data: signUp, request: Request, response: Response = None):
    try:
        auth_response = await run_in_threadpool(client_for(SUPABASE_KEY).auth.sign_up, {
            "email": data.email,
            "password": data.password,
        })
        if auth_response is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Register that bai")
        session_token = auth_response.session.access_token if auth_response.session else None
        if response is not None and auth_response.session:
            _set_session_cookies(response, auth_response.session)
        msg = "Đăng ký thành công" if session_token else "Đăng ký thành công. Vui lòng xác nhận email trước khi đăng nhập."
        result = authResponse(
            success=True,
            message=msg,
            access_token=session_token,
            user={"id": str(auth_response.user.id)} if auth_response.user else None,
        )
        audit_event("auth.register", request, user_id=str(data.email), outcome="success")
        return result
    except HTTPException:
        audit_event("auth.register", request, user_id=str(data.email), outcome="failure")
        raise
    except AuthWeakPasswordError:
        audit_event("auth.register", request, user_id=str(data.email), outcome="weak_password")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu chưa đáp ứng chính sách bảo mật của hệ thống.",
        )
    except AuthApiError as exc:
        audit_event("auth.register", request, user_id=str(data.email), outcome="provider_rejected")
        error_code = str(getattr(exc, "code", "") or "").lower()
        error_message = str(exc).lower()
        if error_code in {"user_already_exists", "email_exists"} or (
            not error_code and error_message.strip() == "user already registered"
        ):
            detail = "Email này đã được đăng ký. Vui lòng đăng nhập hoặc sử dụng email khác."
            response_status = status.HTTP_409_CONFLICT
        elif error_code in {"over_email_send_rate_limit", "over_request_rate_limit", "too_many_requests"}:
            detail = "Bạn đã đăng ký quá nhiều lần. Vui lòng đợi một lúc rồi thử lại."
            response_status = status.HTTP_429_TOO_MANY_REQUESTS
        elif "email" in error_message and "invalid" in error_message:
            detail = "Địa chỉ email không hợp lệ hoặc không được nhà cung cấp chấp nhận."
            response_status = status.HTTP_400_BAD_REQUEST
        elif getattr(exc, "status", 0) >= 500:
            detail = "Dịch vụ đăng ký tạm thời không khả dụng."
            response_status = 503
        else:
            detail = "Supabase từ chối đăng ký. Vui lòng kiểm tra email và chính sách mật khẩu."
            response_status = status.HTTP_400_BAD_REQUEST
        logger.warning(
            "Supabase rejected registration: code=%s status=%s",
            error_code,
            getattr(exc, "status", None),
        )
        raise HTTPException(status_code=response_status, detail=detail)
    except Exception:
        audit_event("auth.register", request, user_id=str(data.email), outcome="failure")
        logger.warning("Registration provider unavailable")
        raise HTTPException(status_code=503, detail="Dịch vụ đăng ký tạm thời không khả dụng.")


@router.post(
    "/login",
    dependencies=[Depends(RateLimiter(times=10, seconds=60, scope="auth:login"))],
)
async def logIn(request: Request, response: Response, data: logIn):
    # response dung de ghi cookie cho cac lan dang nhap sau
    try:
        account_key = hashlib.sha256(str(data.email).lower().encode()).hexdigest()[:20]
        allowed, retry_after = await _limiter.is_allowed(f"auth-account:{account_key}", 5, 300)
        if not allowed:
            audit_event("auth.login", request, user_id=str(data.email), outcome="rate_limited")
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Đăng nhập tạm thời bị giới hạn. Vui lòng thử lại sau.",
                headers={"Retry-After": str(retry_after)},
            )
        auth_response = await run_in_threadpool(client_for(SUPABASE_KEY).auth.sign_in_with_password, {
            "email": data.email,
            "password": data.password,
        })
        if auth_response.user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Email hoặc mật khẩu không chính xác",
            )
        if not auth_response.session:
            raise HTTPException(status_code=401, detail="Không thể khởi tạo phiên đăng nhập.")
        access_token = auth_response.session.access_token
        _set_session_cookies(response, auth_response.session)
        audit_event("auth.login", request, user_id=str(data.email), outcome="success")
        return authResponse(
            success=True,
            message="Login successful",
            access_token=access_token,
            user={"id": str(auth_response.user.id)} if auth_response.user else None,
        )
    except HTTPException:
        raise
    except AuthApiError as exc:
        audit_event("auth.login", request, user_id=str(data.email), outcome="provider_rejected")
        if exc.status == 429:
            raise HTTPException(status_code=429, detail="Dịch vụ xác thực đang giới hạn yêu cầu.") from exc
        if not 400 <= (exc.status or 0) < 500:
            raise HTTPException(status_code=503, detail="Dịch vụ xác thực tạm thời không khả dụng.") from exc
        raise HTTPException(status_code=401, detail="Email hoặc mật khẩu không chính xác.") from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Dịch vụ xác thực phản hồi quá chậm.") from exc
    except Exception as exc:
        audit_event("auth.login", request, user_id=str(data.email), outcome="provider_unavailable")
        raise HTTPException(status_code=503, detail="Dịch vụ xác thực tạm thời không khả dụng.") from exc


def _cookie_options():
    return {
        "httponly": True,
        "samesite": os.getenv("COOKIE_SAMESITE", "lax"),
        "secure": os.getenv("COOKIE_SECURE", "true").lower() == "true",
    }


def _set_session_cookies(response: Response, session):
    max_age = min(int(os.getenv("SESSION_MAX_AGE_SECONDS", "3600")), int(session.expires_in))
    response.set_cookie("access_token", session.access_token, max_age=max_age, **_cookie_options())
    response.set_cookie("refresh_token", session.refresh_token, path="/session", **_cookie_options())


@router.post(
    "/session/refresh",
    dependencies=[Depends(RateLimiter(times=20, seconds=60, scope="auth:refresh"))],
)
async def refresh_session(request: Request, response: Response):
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn.")
    try:
        result = await run_in_threadpool(client_for(SUPABASE_KEY).auth.refresh_session, refresh_token)
        if not result.session:
            raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn.")
        _set_session_cookies(response, result.session)
        return {"access_token": result.session.access_token, "user_id": str(result.session.user.id)}
    except HTTPException:
        raise
    except AuthApiError as exc:
        if exc.status in {400, 401, 403}:
            raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn.") from exc
        raise HTTPException(status_code=503, detail="Dịch vụ xác thực tạm thời không khả dụng.") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Dịch vụ xác thực tạm thời không khả dụng.") from exc


@router.post("/logout")
@router.post("/session/logout")
async def logOut(request: Request, response: Response):
    raw_token = request.headers.get("authorization", "")
    access_token = (
        raw_token.split(" ", 1)[1] if raw_token.lower().startswith("bearer ")
        else request.cookies.get("access_token", "").removeprefix("Bearer ").strip()
    )
    refresh_token = request.cookies.get("refresh_token")
    revoked = False
    try:
        if refresh_token and not access_token:
            result = await run_in_threadpool(client_for(SUPABASE_KEY).auth.refresh_session, refresh_token)
            access_token = result.session.access_token if result.session else ""
        if access_token:
            async with httpx.AsyncClient(timeout=5.0) as client:
                result = await client.post(
                    f"{SUPABASE_URL.rstrip('/')}/auth/v1/logout",
                    params={"scope": "local"},
                    headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {access_token}"},
                )
                revoked = result.is_success
    except Exception:
        logger.warning("Auth provider did not confirm session revocation")

    response.delete_cookie("access_token", **_cookie_options())
    response.delete_cookie("refresh_token", path="/session", **_cookie_options())
    audit_event("auth.logout", request, outcome="revoked" if revoked else "local_only")
    return {
        "success": True,
        "revoked": revoked,
        "message": "Đã đăng xuất khỏi thiết bị." if revoked else "Đã kết thúc phiên trên thiết bị. Chưa xác nhận thu hồi phiên từ máy chủ.",
    }
