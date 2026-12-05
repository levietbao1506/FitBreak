from fastapi import APIRouter, HTTPException, status, Depends
from app.schemas.updateBossHealth import updateBossHealth
from app.schemas.defeatBoss import defeatBoss
from app.core.token_authorization import tokenAuthorization, token_authorization
from app.services.game_transactions import game_transaction

router = APIRouter()


def _require_same_team(token: tokenAuthorization, requested_team: int) -> None:
    result = token.client.table("stats").select("team").eq("user_id", token.user_id).single().execute()
    actual_team = result.data.get("team") if result.data else None
    if actual_team is None or int(actual_team) != int(requested_team):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Không có quyền truy cập raid của đội này")

IMAGE_MAPPING = {
    1: "quest_alligator.png",
    2: "quest_axolotl.png",
    3: "quest_chameleon.png",
    4: "quest_falcon.png",
    5: "quest_goldenknight3.png"
}

@router.get("/get-raid-boss/{team_name}")
def get_raid_boss(team_name: str, token: tokenAuthorization = Depends(token_authorization)):
    try:
        try:
            team_id = int(team_name.replace("team", ""))
        except ValueError:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mã đội không hợp lệ")

        _require_same_team(token, team_id)

        raid_res = token.client.table("raid").select("*").eq("team", team_id).single().execute()
        raid_data = raid_res.data
        if not raid_data:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Raid team not found")
        
        boss_id = raid_data.get("boss_id", 1)

        boss_res = token.client.table("boss").select("*").eq("id", boss_id).single().execute()
        boss_data = boss_res.data
        
        if not boss_data:
            boss_res = token.client.table("boss").select("*").order("id", desc=False).limit(1).execute()
            boss_data = boss_res.data[0] if boss_res.data else {}

        image_name = boss_data.get("image") or IMAGE_MAPPING.get(boss_data.get("id", 1), "quest_alligator.png")
        supabase_url = token.client.supabase_url
        image_url = f"{supabase_url}/storage/v1/object/public/boss/{image_name}"

        return {
            "boss_id": boss_data.get("id", 1),
            "boss_name": boss_data.get("name", "Unknown Boss"),
            "health": raid_data.get("health", 100), 
            "max_health": boss_data.get("health", 100),   
            "reward_coins": boss_data.get("reward_coins", 10),
            "image_url": image_url
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Không thể tải raid")


@router.post("/update-boss-health", deprecated=True)
def updateBossHealth(data: updateBossHealth, token: tokenAuthorization = Depends(token_authorization)):
    raise HTTPException(status_code=410, detail="Hãy hoàn thành bài tập để gây sát thương raid.")


@router.post("/defeat_boss", deprecated=True)
def defeatBoss(data: defeatBoss, token: tokenAuthorization = Depends(token_authorization)):
    raise HTTPException(status_code=410, detail="Thưởng raid được xử lý khi ghi nhận bài tập.")
