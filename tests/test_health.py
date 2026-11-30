import asyncio
import json

import httpx
import pytest

from finance_multiagent.main import app, dependency_checks


def get(path):
    async def request():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.get(path)
    return asyncio.run(request())


def test_liveness_does_not_depend_on_external_services():
    response = get("/healthz")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["uptime_s"] >= 0
    assert response.json()["version"]


@pytest.mark.parametrize(("local", "external", "status", "code"), [
    ("ok", "ok", "ok", 200),
    ("ok", "unconfigured", "degraded", 200),
    ("unavailable", "unconfigured", "degraded", 503),
])
def test_readiness_contract(local, external, status, code):
    checks = dict(postgres=local, redis=local, minio=local,
                  data_gateway=external, knowledge=external, model=external)
    app.dependency_overrides[dependency_checks] = lambda: checks
    try:
        result = get("/readyz")
        assert result.status_code == code
        assert result.json() == {"status": status, "checks": checks}
    finally:
        app.dependency_overrides.clear()


def test_unhandled_error_returns_json_not_plain_internal_server_error():
    from starlette.testclient import TestClient

    @app.get("/__test_unhandled_error")
    def boom():
        raise RuntimeError("secret-token")

    try:
        response = TestClient(app, raise_server_exceptions=False).get("/__test_unhandled_error")
        assert response.status_code == 500
        assert "json" in response.headers.get("content-type", "")
        body = response.json()
        assert body["error"]["code"] == "internal_error"
        assert "Internal Server Error" not in (body["error"].get("message") or "")
        assert "secret-token" not in json.dumps(body)
    finally:
        app.router.routes = [route for route in app.router.routes if getattr(route, "path", None) != "/__test_unhandled_error"]
