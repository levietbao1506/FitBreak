import os
import asyncio
import jwt
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from app.core.database import service_client
from app.core.ollama_client import chat as check_ollama
from app.core.rate_limiter import RateLimitMiddleware
from app.core.security import ALLOWED_HOSTS, ALLOWED_ORIGINS, IS_PRODUCTION, RequestBodyLimitMiddleware, SecurityMiddleware
from app.router import auth_route, exercise, profile, foodSuggest, team, raid, schedule, stats, shop, chatbot, user_schedule, privacy

@asynccontextmanager
async def lifespan(_app):
    if IS_PRODUCTION:
        required = (
            "SUPABASE_URL", "SUPABASE_KEY", "SUPABASE_SERVICE_ROLE_KEY",
            "FRONTEND_URL", "REDIS_URL",
        )
        missing = [name for name in required if not os.getenv(name, "").strip()]
        if not (os.getenv("GEMINI_API_KEY", "").strip() or os.getenv("GROQ_API_KEY", "").strip()):
            missing.append("GEMINI_API_KEY or GROQ_API_KEY")
        if missing:
            raise RuntimeError("Missing production settings: " + ", ".join(missing))
        for name in ("SUPABASE_URL", "FRONTEND_URL"):
            url = urlsplit(os.environ[name])
            if url.scheme != "https" or not url.hostname or url.username or url.password or url.path.rstrip("/") or url.query or url.fragment:
                raise RuntimeError(f"{name} must be an HTTPS origin")
        user_key = os.environ["SUPABASE_KEY"]
        service_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        if user_key == service_key or not _supabase_key_role(user_key, "sb_publishable_", "anon"):
            raise RuntimeError("SUPABASE_KEY must use the public API role")
        if not _supabase_key_role(service_key, "sb_secret_", "service_role"):
            raise RuntimeError("SUPABASE_SERVICE_ROLE_KEY must use the service API role")
        if any("*" in value for value in (*ALLOWED_HOSTS, *ALLOWED_ORIGINS)):
            raise RuntimeError("Production hosts and origins must be explicit")
    yield


def _supabase_key_role(value: str, prefix: str, role: str) -> bool:
    if value.startswith(prefix) and len(value) > len(prefix):
        return True
    try:
        # This check guards configuration only; Supabase authenticates the key.
        return jwt.decode(value, options={"verify_signature": False}).get("role") == role
    except jwt.PyJWTError:
        return False


app = FastAPI(
    lifespan=lifespan,
    docs_url=None if IS_PRODUCTION else "/docs",
    redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
)
app.add_middleware(RequestBodyLimitMiddleware)
app.add_middleware(SecurityMiddleware)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)
app.add_middleware(RateLimitMiddleware, max_requests=100, window_seconds=60)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
    expose_headers=["Retry-After", "X-Has-More", "X-Request-ID"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    # Do not expose stack traces, SQL errors, provider errors or versions.
    return JSONResponse(status_code=500, content={"detail": "Hệ thống gặp lỗi nội bộ. Vui lòng thử lại sau."})


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError):
    errors = [
        {"loc": error["loc"], "type": error["type"], "msg": "Giá trị không hợp lệ."}
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": errors}, headers={"Cache-Control": "no-store"})

app.include_router(auth_route.router, tags=["Auth Routers"])
app.include_router(profile.router, tags=["Create Profile Routers"])
app.include_router(exercise.router, tags=["Exercise"])
app.include_router(foodSuggest.router, tags=["Food Suggest"])
app.include_router(team.router, tags=["Team"])
app.include_router(raid.router, tags=["Raid"])
app.include_router(schedule.router, tags=["Schedule"])
app.include_router(stats.router, tags=["Stats"])
app.include_router(shop.router, tags=["Shop"])
app.include_router(chatbot.router, tags=["AI Health ChatBot"])
app.include_router(user_schedule.router, tags=["User Schedule"])
app.include_router(privacy.router, tags=["Privacy Center"])

@app.get("/health", tags=["Health"])
@app.get("/ping", tags=["Health"])
async def lightweight_health():
    """
    Endpoint siêu nhẹ (Zero Dependency / No AI call / No DB query)
    Dành riêng cho uptime bot (UptimeRobot, Cron-job.org, BetterUptime) ping định kỳ
    để ngăn server ngủ đông trên Render, Railway, Koyeb, Fly.io. Phản hồi < 1ms.
    """
    return {
        "status": "healthy",
        "service": "FitBreak API",
        "message": "Server is awake and active"
    }

@app.get("/api/health", tags=["Health"])
async def health_check():
    """Deep AI-provider check. Do not use this endpoint as the host liveness probe."""
    try:
        async with asyncio.timeout(8):
            await check_ollama()
        return {"status": "ok", "ai_provider": "connected"}
    except Exception:
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "ai_provider": "unavailable"},
        )


@app.get("/ready", tags=["Health"])
async def readiness_check():
    try:
        from app.services.runtime_store import daily_chatbot_quota

        database = await run_in_threadpool(service_client().rpc("fitbreak_release_ready", {}).execute)
        if database.data is not True:
            raise RuntimeError("Missing release prerequisites")
        await daily_chatbot_quota.check_connection()
    except Exception:
        return JSONResponse(status_code=503, content={"status": "not_ready"})
    return {"status": "ready"}

@app.get("/")
async def root():
    return {"message": "Welcome to FitBreak API! Go to /docs for API documentation."}
