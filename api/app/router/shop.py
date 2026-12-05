from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from typing import Optional, Union
from app.core.token_authorization import token_authorization, tokenAuthorization
from app.schemas.purchase import PurchaseRequest
from app.services.game_transactions import game_transaction

router = APIRouter()

SHOP_ASSET_BUCKET = "user"

SHOP_ITEM_MAP = {
    "Autumn Bridge Background": "background_autumn_bridge.png",
    "Aurora Background": "background_aurora.png",
    "Animals Background": "background_animals_den.png",
    "Black Hair": "hair_bangs_1_black.png",
    "Red Hair": "hair_bangs_1_TRUred.png",
    "Peppermint Hair": "hair_bangs_3_peppermint.png",
    "Blue Shirt": "icon_broad_shirt_blue.png",
    "Fire Shirt": "icon_broad_shirt_fire.png",
    "Pink Shirt": "icon_broad_shirt_pink.png",
    "Zombie shirt": "icon_broad_shirt_zombie.png",
    "Orange Skin": "skin_f69922.png",
    "Black Skin": "skin_98461a.png",
    "Yellow Skin": "skin_f5d70f.png",
    "White Skin": "skin_ddc994.png",
    "Warrior Sword": "shop_weapon_warrior_5.png",
    "Lunar Scythe": "shop_weapon_special_lunarScythe.png",
    "Frost Sword": "shop_weapon_special_1.png",
    "Knight Sword": "shop_weapon_rogue_1.png",
    "Magic Staff": "shop_weapon_healer_6.png"
}

AVATAR_EQUIP_MAP = SHOP_ITEM_MAP

EQUIP_SLOTS = ["background", "skin", "shirt", "hair", "weapon"]


def get_supabase_image_url(client, file_name: str):
    if not file_name:
        return None
    try:
        return client.storage.from_(SHOP_ASSET_BUCKET).get_public_url(file_name)
    except Exception:
        return None


class EquipRequest(BaseModel):
    user_id: str
    item_id: Union[int, str]


@router.get("/items")
def get_all_items(
    response: Response,
    user_id: Optional[str] = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(40, ge=1, le=100),
    token: tokenAuthorization = Depends(token_authorization)
):
    try:
        result = token.client.table("item").select("*").order("item_id").range(offset, offset + limit).execute()
        items = (result.data or [])[:limit]
        response.headers["X-Has-More"] = str(len(result.data or []) > limit).lower()

        equipped_names = set()
        owned_names = set()

        if user_id:
            if user_id != token.user_id:
                raise HTTPException(status_code=403, detail="Không có quyền truy cập tài nguyên này")
            user_res = token.client.table("user").select("background, skin, shirt, hair, weapon, inventory").eq("user_id", user_id).execute()
            if user_res.data:
                u_data = user_res.data[0]
                equipped_names = {v for k, v in u_data.items() if k != "inventory" and v}
                owned_names = set(u_data.get("inventory") or [])

        for item in items:
            item_name = item.get("name")
            item_price = item.get("price", 0)

            item["image_url"] = get_supabase_image_url(token.client, SHOP_ITEM_MAP.get(item_name, item_name))
            item["equip_url"] = get_supabase_image_url(token.client, AVATAR_EQUIP_MAP.get(item_name, item_name))

            item["is_equipped"] = item_name in equipped_names

            item["is_owned"] = (item_name in owned_names) or item["is_equipped"] or (item_price == 0)

        return items
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=503, detail="Không thể tải danh sách vật phẩm")


@router.get("/user/equipped-avatar/{user_id}")
def get_user_equipped_avatar(user_id: str, token: tokenAuthorization = Depends(token_authorization)):
    try:
        if user_id != token.user_id:
            raise HTTPException(status_code=403, detail="Không có quyền truy cập tài nguyên này")
        user_res = token.client.table("user").select("*").eq("user_id", user_id).execute()
        user_data = user_res.data[0] if user_res.data else {}

        bg_name = user_data.get("background")
        skin_name = user_data.get("skin") or "Orange Skin"
        shirt_name = user_data.get("shirt") or "Blue Shirt"
        hair_name = user_data.get("hair") or "Black Hair"
        weapon_name = user_data.get("weapon")

        return {
            "head": None,
            "background": get_supabase_image_url(token.client, AVATAR_EQUIP_MAP.get(bg_name, bg_name)),
            "skin": get_supabase_image_url(token.client, AVATAR_EQUIP_MAP.get(skin_name, skin_name)),
            "shirt": get_supabase_image_url(token.client, AVATAR_EQUIP_MAP.get(shirt_name, shirt_name)),
            "hair": get_supabase_image_url(token.client, AVATAR_EQUIP_MAP.get(hair_name, hair_name)),
            "weapon": get_supabase_image_url(token.client, AVATAR_EQUIP_MAP.get(weapon_name, weapon_name)),
        }
    except HTTPException:
        raise
    except Exception:
        return {
            "head": None,
            "background": None,
            "skin": get_supabase_image_url(token.client, "skin_f69922.png"),
            "shirt": get_supabase_image_url(token.client, "icon_broad_shirt_blue.png"),
            "hair": get_supabase_image_url(token.client, "hair_bangs_1_black.png"),
            "weapon": None,
        }


@router.post("/purchase")
def purchase(request: PurchaseRequest, token: tokenAuthorization = Depends(token_authorization)):
    if request.user_id != token.user_id:
        raise HTTPException(status_code=403, detail="Không có quyền mua vật phẩm cho tài khoản khác.")
    return game_transaction("fitbreak_change_equipment", token.user_id, p_item=str(request.item_id), p_purchase=True)


@router.post("/equip")
def equip_item(request: EquipRequest, token: tokenAuthorization = Depends(token_authorization)):
    if request.user_id != token.user_id:
        raise HTTPException(status_code=403, detail="Không có quyền thay đổi trang bị của tài khoản khác.")
    return game_transaction("fitbreak_change_equipment", token.user_id, p_item=str(request.item_id), p_purchase=False)
