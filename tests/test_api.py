from fastapi.testclient import TestClient

from src.api.main import app


def test_health_endpoint() -> None:
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_scenario_templates_and_run_cycle_with_overrides() -> None:
    client = TestClient(app)

    templates = client.get("/scenario-templates")
    assert templates.status_code == 200
    payload = templates.json()
    assert isinstance(payload, list)
    assert payload
    assert "id" in payload[0]

    cycle = client.post(
        "/run-cycle",
        json={
            "route_notifications": False,
            "overrides": {
                "CIBC_CDS_5Y": 320.0,
                "EQUITY_VOL_VIX": 44.0,
            },
        },
    )
    assert cycle.status_code == 200
    cycle_payload = cycle.json()
    assert "snapshots" in cycle_payload
    assert "escalation_level" in cycle_payload
