import asyncio
import json
import time

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.chat import ChatInput, ChatService, INSTRUCTIONS
from backend.config import Settings
from backend.main import app


def payload(**changes):
    return {"chatId": "local-chat", "messageId": "message-one", "requestId": "request-one",
            "message": "Quantas pessoas aparecem?", "history": [],
            "uiContext": {"capturedAt": "2026-12-05T12:00:00Z", "screen": {"tab": "painel"},
                          "components": [{"type": "people", "synthetic": True, "pageCount": 22}]}, **changes}


@pytest.fixture
def configured(monkeypatch, tmp_path):
    monkeypatch.setenv("RELIFE_DATABASE_PATH", str(tmp_path / "chat.rl"))
    monkeypatch.setenv("RELATE_DURABILITY_MODE", "full")
    monkeypatch.setenv("OPENAI_API_KEY", "")


def test_missing_key_is_explicit_and_secrets_are_not_served(configured):
    with TestClient(app) as client:
        response = client.post("/api/chat", json=payload())
        assert response.status_code == 503
        assert response.json()["detail"]["code"] == "chat_not_configured"
        for path in ("/.env", "/.env.example", "/backend/chat.py"):
            assert client.get(path).status_code == 404
        html = client.get("/").text
        assert 'chat-sidebar_v71.js' in html and 'context_v49.js' in html
        for path in ("/index_v49.html", "/operators/operators_v49.js", "/people-dashboard/people_v49.js", "/chat-sidebar/context_v49.js", "/index_v48.html", "/chat-sidebar/context_v48.js", "/chat-sidebar/chat-sidebar_v48.js",
                     "/index_v55.html", "/index_v56.html", "/index_v57.html", "/graph/graph_v51.js",
                     "/graph/graph_v52.js", "/graph/graph_v15.css",
                     "/chat-sidebar/chat-sidebar_v49.js", "/chat-sidebar/chat-sidebar_v50.js",
                     "/chat-sidebar/chat-sidebar_v51.js",
                     "/graph/graph_v48.js", "/maps/demo_v48.js"):
            assert client.get(path).status_code == 200


def test_validation_does_not_echo_data_and_rejects_foreign_origin(configured):
    with TestClient(app) as client:
        bad = payload(history=[{"role": "system", "content": "sensitive-fixture"}])
        response = client.post("/api/chat", json=bad)
        assert response.status_code == 422 and "sensitive-fixture" not in response.text
        assert client.post("/api/chat", json=payload(uiContext={})).status_code == 422
        assert client.post("/api/chat", json=payload(), headers={"Origin": "https://foreign.invalid"}).status_code == 403
        local_graph = payload(uiContext={
            "capturedAt": "2026-12-05T12:00:00Z",
            "screen": {"tab": "grafo", "hash": "#grafo"},
            "components": [{"type": "graph", "nodes": [{"label": "PRIVATE-GRAPH-FACT"}]}],
        })
        response = client.post("/api/chat", json=local_graph)
        assert response.status_code == 409
        assert response.json()["detail"]["code"] == "graph_data_local_only"
        assert "PRIVATE-GRAPH-FACT" not in response.text
        tab_only_graph = payload(uiContext={
            "capturedAt": "2026-12-05T12:00:00Z",
            "screen": {"tab": "grafo"},
        })
        response = client.post("/api/chat", json=tab_only_graph)
        assert response.status_code == 409
        assert client.post("/api/chat", content="x" * 512001, headers={"Content-Type": "application/json"}).status_code == 413
        assert client.post("/api/chat", content="hello").status_code == 415


def test_gateway_sends_instructions_history_and_fresh_non_graph_snapshot(configured, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-private-key")
    seen = []

    def handler(request):
        seen.append(json.loads(request.content))
        assert request.url == "https://api.openai.com/v1/responses"
        assert request.headers["authorization"] == "Bearer test-private-key"
        return httpx.Response(200, json={"status": "completed", "output": [{"type": "message",
            "content": [{"type": "output_text", "text": "Há 22 exemplos nesta página."}]}]})

    async def run():
        service = ChatService(Settings(), httpx.AsyncClient(transport=httpx.MockTransport(handler)))
        try:
            for count, tab in ((22, "painel"), (4, "mapa")):
                body = payload(history=[{"role": "user", "content": "Anterior"}, {"role": "assistant", "content": "Resposta anterior"}])
                body["uiContext"]["components"][0]["pageCount"] = count
                body["uiContext"]["components"][0]["page"] = [{"reference": f"SYNTHETIC-{count}"}]
                body["uiContext"]["sections"] = [{"text": f"Synthetic page count is {count}"}]
                body["uiContext"]["screen"].update({
                    "tab": tab, "path": f"/{tab}", "hash": f"#{tab}",
                    "title": f"RELIFE - {tab}", "tabLabel": tab.title(), "language": "en",
                })
                response = await service.respond(ChatInput.model_validate(body))
                assert response["chatId"] == body["chatId"]
                assert "test-private-key" not in json.dumps(response)
            assert seen[0]["store"] is False
            assert seen[0]["instructions"] == INSTRUCTIONS
            assert seen[0]["input"][0] == {"role": "user", "content": "Anterior"}
            provider_payload = json.loads(seen[1]["input"][-1]["content"])
            assert provider_payload["uiContext"]["screen"]["tab"] == "mapa"
            assert provider_payload["uiContext"] == body["uiContext"]
            assert provider_payload["uiContext"]["components"][0]["pageCount"] == 4
            assert provider_payload["uiContext"]["components"][0]["page"][0]["reference"] == "SYNTHETIC-4"
            assert provider_payload["uiContext"]["sections"][0]["text"] == "Synthetic page count is 4"
            assert not ({"conversation", "previous_response_id"} & seen[0].keys())
        finally:
            await service.close()
    asyncio.run(run())


def test_gateway_sends_match_search_and_question_to_openai(configured, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-private-key")
    seen = []

    def handler(request):
        seen.append(json.loads(request.content))
        return httpx.Response(200, json={"status": "completed", "output": [{"type": "message",
            "content": [{"type": "output_text", "text": "Comparison"}]}]})

    async def run():
        service = ChatService(Settings(), httpx.AsyncClient(transport=httpx.MockTransport(handler)))
        try:
            match = {"type": "matchSearch", "synthetic": True, "case": {"id": "RL-1062"},
                     "filters": {"age": "compatible"}, "candidates": [{"id": "NI-028", "evidence": ["E01"]}]}
            body = payload(message="Compare these records", uiContext={"capturedAt": "2026-12-05T12:00:00Z",
                           "screen": {"tab": "conform"}, "components": [match]})
            await service.respond(ChatInput.model_validate(body))
            sent = json.loads(seen[0]["input"][-1]["content"])
            assert sent["question"] == body["message"]
            assert sent["uiContext"]["components"][0] == match
        finally:
            await service.close()

    asyncio.run(run())


@pytest.mark.parametrize("status,code", [(401, "openai_credentials_invalid"), (403, "openai_credentials_invalid"),
    (429, "openai_rate_limited"), (500, "openai_unavailable"), (400, "openai_unavailable")])
def test_provider_errors_do_not_expose_response_body(configured, monkeypatch, status, code):
    monkeypatch.setenv("OPENAI_API_KEY", "test-private-key")
    async def run():
        client = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(status, text="secret-provider-detail")))
        service = ChatService(Settings(), client)
        try:
            with pytest.raises(HTTPException) as error:
                await service.respond(ChatInput.model_validate(payload()))
            assert error.value.detail == {"code": code}
        finally:
            await service.close()
    asyncio.run(run())


def test_concurrency_limit_and_timeout(configured, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-private-key")
    async def run():
        def timeout(request):
            raise httpx.ReadTimeout("sensitive timeout")
        service = ChatService(Settings(), httpx.AsyncClient(transport=httpx.MockTransport(timeout)))
        try:
            with pytest.raises(HTTPException) as error:
                await service.respond(ChatInput.model_validate(payload()))
            assert error.value.detail == {"code": "openai_timeout"}
            service.slots.acquire_nowait()
            service.slots.acquire_nowait()
            with pytest.raises(HTTPException) as error:
                await service.respond(ChatInput.model_validate(payload()))
            assert error.value.status_code == 429
            service.slots.release()
            service.slots.release()
            service.calls.extend([time.monotonic()] * 30)
            with pytest.raises(HTTPException) as error:
                await service.respond(ChatInput.model_validate(payload()))
            assert error.value.detail == {"code": "chat_rate_limited"}
        finally:
            await service.close()
    asyncio.run(run())


def test_dotenv_key_is_private_and_external_env_takes_precedence(configured, monkeypatch, tmp_path):
    env = tmp_path / '.env'
    env.write_text('OPENAI_API_KEY=local-test-key\nOPENAI_CHAT_MODEL=test-model\n', encoding='utf-8')
    monkeypatch.delenv('OPENAI_API_KEY')
    settings = Settings(_env_file=env)
    assert settings.openai_api_key.get_secret_value() == 'local-test-key'
    assert 'local-test-key' not in repr(settings)
    monkeypatch.setenv('OPENAI_API_KEY', 'environment-test-key')
    assert Settings(_env_file=env).openai_api_key.get_secret_value() == 'environment-test-key'


def test_chat_initialization_failure_releases_database(configured, monkeypatch):
    from backend import chat
    factory = chat.ChatService
    def fail(settings):
        raise RuntimeError('simulated initialization failure')
    monkeypatch.setattr(chat, 'ChatService', fail)
    with pytest.raises(RuntimeError, match='simulated initialization failure'):
        with TestClient(app):
            pass
    monkeypatch.setattr(chat, 'ChatService', factory)
    with TestClient(app) as client:
        assert client.get('/ready').status_code == 200
