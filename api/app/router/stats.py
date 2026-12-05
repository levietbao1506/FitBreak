from fastapi import APIRouter, Depends, HTTPException, status
from app.core.token_authorization import tokenAuthorization, token_authorization

router = APIRouter()

@router.get("/get-stats")
def getStats(token: tokenAuthorization = Depends(token_authorization)):
    try:
        response = token.client.table("stats").select("team,coins,damage").eq("user_id", token.user_id).limit(1).execute()
        stat = response.data[0] if response.data else None
        
        if not stat:
            raise HTTPException(status_code=404, detail="Stats record not found")

        return stat
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Không thể tải thống kê")
