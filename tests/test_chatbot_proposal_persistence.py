"""The chatbot writes derived profile fields only after proposal confirmation."""

import sys
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from postgrest.exceptions import APIError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))

from app.core.token_authorization import token_authorization
from app.main import app


class ProfileClient:
    def __init__(self):
        self.writes = []
        self.flags = ["high_blood_pressure"]
        self.fail = False

    def table(self, name):
        assert name == "profiles"
        return self

    def select(self, _columns):
        return self

    def eq(self, _key, _value):
        return self

    def execute(self):
        return SimpleNamespace(data=[{"bmi": 22.0, "tdee": 2100, "allergies": []}])

    def rpc(self, name, params):
        def execute():
            if self.fail:
                raise APIError({"message": "database unavailable", "code": "PGRST202"})
            if name == "fitbreak_clear_health_flags":
                self.flags = []
            else:
                assert name == "fitbreak_confirm_health_update"
                self.writes.append(params["p_update"])
                if params["p_flags"] is not None:
                    self.flags = params["p_flags"]
            return SimpleNamespace(data=None)
        return SimpleNamespace(execute=execute)


@pytest.fixture
def db(monkeypatch):
    db = ProfileClient()
    monkeypatch.setattr("app.services.game_transactions.service_client", lambda: db)
    return db


def test_asthma_proposal_only_persists_after_confirm(db):
    user_id = f"proposal-{uuid4()}"
    app.dependency_overrides[token_authorization] = lambda: SimpleNamespace(
        client=db, user_id=user_id, user_email="eval@example.invalid"
    )
    try:
        with TestClient(app) as client:
            answer = client.post(
                "/chatbot/ask",
                json={"message": "Em bị hen, có nên tập cường độ nặng khi đang khó thở?"},
            )
            assert answer.status_code == 200
            proposal = answer.json()["proposal"]
            assert proposal["level_of_physical_activity"] == "light"
            assert proposal["food_recommendation"] is None
            assert db.writes == []
            saved = client.post(
                "/chatbot/confirm-update",
                json={
                    "status_flag": "restrict_heavy_exercise",
                    "level_of_physical_activity": proposal["level_of_physical_activity"],
                },
            )
    finally:
        app.dependency_overrides.pop(token_authorization, None)
    assert saved.status_code == 200
    assert saved.json()["success"] is True
    assert db.writes[0]["level_of_physical_activity"] == "light"
    assert db.writes[0]["status_flag"] == "restrict_heavy_exercise"


def test_confirm_persists_food_and_activity_without_raw_chat(db):
    app.dependency_overrides[token_authorization] = lambda: SimpleNamespace(
        client=db, user_id=f"proposal-{uuid4()}", user_email="eval@example.invalid"
    )
    try:
        with TestClient(app) as client:
            saved = client.post(
                "/chatbot/confirm-update",
                json={
                    "status_flag": "maintain_activity",
                    "food_recommendation": "Ăn rau và uống đủ nước",
                    "level_of_physical_activity": "medium",
                },
            )
    finally:
        app.dependency_overrides.pop(token_authorization, None)
    assert saved.status_code == 200
    assert db.writes[0]["food_recommendation"] == "Ăn rau và uống đủ nước"
    assert db.writes[0]["level_of_physical_activity"] == "medium"
    assert db.writes[0]["status_flag"] == "maintain_activity"
    assert "message" not in db.writes[0]
    assert "reply" not in db.writes[0]


def test_generated_fields_reach_card_then_confirmation(monkeypatch, db):
    from app.router import chatbot

    async def in_scope(_message):
        return "IN_SCOPE"

    async def generated(user_message, user_profile, scope_status):
        assert scope_status == "IN_SCOPE"
        assert user_message and user_profile["bmi"] == 22.0
        return {
            "reply": "Khuyến nghị có trích dẫn [SOURCE:NDD-KHUYEN-NGHI]",
            "status": "PASS",
            "has_proposed_changes": True,
            "suggested_food_recommendation": "Ăn rau và uống đủ nước",
            "suggested_level_of_physical_activity": "medium",
            "summary_for_ui_card": "Điều chỉnh ăn uống và vận động",
            "proposed_updates": {
                "food_recommendation": {"new_value": "Ăn rau và uống đủ nước"},
                "level_of_physical_activity": {"new_value": "medium"},
            },
        }

    monkeypatch.setattr(chatbot, "classify_message_scope", in_scope)
    monkeypatch.setattr(chatbot, "analyze_and_chat", generated)
    app.dependency_overrides[token_authorization] = lambda: SimpleNamespace(
        client=db, user_id=f"proposal-{uuid4()}", user_email="eval@example.invalid"
    )
    try:
        with TestClient(app) as client:
            answer = client.post("/chatbot/ask", json={"message": "Nên ăn gì để vận động phù hợp?"})
            assert answer.status_code == 200
            proposal = answer.json()["proposal"]
            assert proposal["food_recommendation"] == "Ăn rau và uống đủ nước"
            assert proposal["level_of_physical_activity"] == "medium"
            assert db.writes == []
            saved = client.post("/chatbot/confirm-update", json={
                "status_flag": "maintain_activity",
                "food_recommendation": proposal["food_recommendation"],
                "level_of_physical_activity": proposal["level_of_physical_activity"],
            })
    finally:
        app.dependency_overrides.pop(token_authorization, None)
    assert saved.status_code == 200
    assert db.writes[0]["food_recommendation"] == "Ăn rau và uống đủ nước"
    assert db.writes[0]["level_of_physical_activity"] == "medium"
    assert db.writes[0]["status_flag"] == "maintain_activity"


def test_confirm_preserves_existing_health_flags_on_new_schema(db):
    app.dependency_overrides[token_authorization] = lambda: SimpleNamespace(
        client=db, user_id=f"proposal-{uuid4()}", user_email="eval@example.invalid"
    )
    try:
        with TestClient(app) as client:
            response = client.post("/chatbot/confirm-update", json={
                "status_flag": "restrict_heavy_exercise",
                "level_of_physical_activity": "heavy",
            })
    finally:
        app.dependency_overrides.pop(token_authorization, None)
    assert response.status_code == 200
    assert response.json()["health_state_saved"] is True
    assert response.json()["status_saved"] is True
    assert db.writes[0]["level_of_physical_activity"] == "light"
    assert db.flags == ["high_blood_pressure"]


def test_health_mutations_report_upstream_failure(db):
    db.fail = True
    app.dependency_overrides[token_authorization] = lambda: SimpleNamespace(
        client=db, user_id=str(uuid4()), user_email="eval@example.invalid"
    )
    try:
        with TestClient(app) as client:
            clear = client.delete("/chatbot/health-flags")
            confirm = client.post("/chatbot/confirm-update", json={"status_flag": "maintain_activity"})
    finally:
        app.dependency_overrides.pop(token_authorization, None)
    assert clear.status_code == 503
    assert confirm.status_code == 503
    assert db.writes == []
    assert db.flags == ["high_blood_pressure"]
