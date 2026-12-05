"""Shared runtime state backed by Redis with a process-local dev fallback."""

from __future__ import annotations

import asyncio
import logging
import os
from collections import defaultdict
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from app.core.security import IS_PRODUCTION

try:
    from redis.asyncio import Redis
except ImportError:  # pragma: no cover
    Redis = None


logger = logging.getLogger(__name__)
FITBREAK_TIMEZONE = ZoneInfo("Asia/Ho_Chi_Minh")


class DailyQuotaStore:
    def __init__(self) -> None:
        redis_url = os.getenv("REDIS_URL", "").strip()
        self._redis = Redis.from_url(redis_url, decode_responses=True, socket_timeout=1, socket_connect_timeout=1) if redis_url and Redis else None
        self._fallback: dict[str, int] = defaultdict(int)
        self._lock = asyncio.Lock()
        self._prefix = None

    @staticmethod
    def _key(user_id: str) -> str:
        return f"fitbreak:chatbot-quota:{datetime.now(FITBREAK_TIMEZONE).date().isoformat()}:{user_id}"

    async def check_connection(self):
        if self._redis is None or not await self._redis.ping():
            raise RuntimeError("Redis is unavailable")

    async def get(self, user_id: str) -> int:
        key = self._key(user_id)
        if self._redis is not None:
            try:
                value = await self._redis.get(key)
                return int(value or 0)
            except Exception:
                logger.warning("Redis quota read failed")
        if IS_PRODUCTION:
            raise HTTPException(status_code=503, detail="Chưa thể kiểm tra lượt tư vấn.")
        async with self._lock:
            return self._fallback.get(key, 0)

    async def reserve(self, user_id: str, limit: int) -> tuple[str, int]:
        key = self._key(user_id)
        if self._redis is not None:
            try:
                count = await self._redis.eval(
                    "if tonumber(redis.call('GET', KEYS[1]) or 0) >= tonumber(ARGV[1]) then return -1 end "
                    "local count = redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], 172800); return count",
                    1, key, limit,
                )
            except Exception as exc:
                raise HTTPException(status_code=503, detail="Chưa thể giữ lượt tư vấn.") from exc
        elif IS_PRODUCTION:
            raise HTTPException(status_code=503, detail="Chưa thể giữ lượt tư vấn.")
        else:
            async with self._lock:
                prefix = key.rsplit(":", 1)[0] + ":"
                if self._prefix != prefix:
                    self._fallback.clear()
                    self._prefix = prefix
                count = self._fallback[key] + 1
                if count <= limit:
                    self._fallback[key] = count
                else:
                    count = -1
        if count < 0:
            raise HTTPException(status_code=429, detail="Bạn đã sử dụng hết hoặc đang xử lý hết lượt tư vấn hôm nay.")
        return key, count

    async def release(self, key: str) -> None:
        if self._redis is not None:
            try:
                await self._redis.eval(
                    "if tonumber(redis.call('GET', KEYS[1]) or 0) > 0 then return redis.call('DECR', KEYS[1]) end",
                    1, key,
                )
            except Exception:
                logger.warning("Redis quota refund failed")
            return
        async with self._lock:
            if self._fallback.get(key, 0):
                self._fallback[key] -= 1


daily_chatbot_quota = DailyQuotaStore()
