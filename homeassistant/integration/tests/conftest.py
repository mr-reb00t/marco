"""A Marco to test against: answers like GET /api/hooks/status and remembers what it is asked to do."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker

from custom_components.marco.const import DOMAIN
from homeassistant.core import HomeAssistant

URL = "http://marco.local:3000"
SERVER_ID = "0b1c2d3e-aaaa-bbbb-cccc-0123456789ab"
DATA = {"url": URL, "token": "cs_test", "verify_ssl": True}

STATUS: dict[str, Any] = {
    "server": {"id": SERVER_ID, "version": "0.70.0"},
    "targets": [
        {
            "id": "s_kitchen", "kind": "screen", "slug": "kitchen", "name": "Kitchen",
            "screens": ["s_kitchen"], "online": True, "displays": 1,
            "lastSeen": "2026-12-27T10:00:00.000Z", "night": False, "privacy": False,
            "showing": None, "current": "s_kitchen",
        },
        {
            "id": "s_hall", "kind": "screen", "slug": "hall", "name": "Hall",
            "screens": ["s_hall"], "online": False, "displays": 0, "lastSeen": None,
            "night": None, "privacy": True, "showing": "s_kitchen", "current": None,
        },
        {
            "id": "c_tour", "kind": "carousel", "slug": "tour", "name": "Tour",
            "screens": ["s_kitchen", "s_hall"], "online": True, "displays": 1,
            "lastSeen": "2026-12-27T10:00:00.000Z", "night": False, "privacy": False,
            "showing": None, "current": "s_hall",
        },
    ],
    "calendars": [
        {"id": "a", "name": "Family", "ok": True, "lastSuccess": "2026-12-27T09:59:00.000Z", "problem": None},
        {"id": "b", "name": "School", "ok": False, "lastSuccess": None, "problem": "auth_failed"},
    ],
}


class FakeMarco:
    """The answers of one Marco."""

    def __init__(self, mock: AiohttpClientMocker) -> None:
        """Answer as a Marco with two screens and a carousel."""
        self._mock = mock
        self.status = deepcopy(STATUS)
        self.answer()

    def answer(self, *, status: int = 200, json: Any = None, exc: Exception | None = None) -> None:
        """Answer every request this way; without arguments, as a Marco that works."""
        self._mock.clear_requests()
        body = self.status if json is None else json
        self._mock.get(f"{URL}/api/hooks/status", status=status, json=body, exc=exc)
        for path in ("announce", "reload", "identify", "night", "privacy", "show"):
            self._mock.post(
                f"{URL}/api/hooks/{path}",
                status=status,
                json={"ok": True, "delivered": 1} if json is None else json,
                exc=exc,
            )

    def commands(self) -> list[tuple[str, dict[str, Any]]]:
        """What it was asked to do, in order."""
        return [
            (str(url.path).removeprefix("/api/hooks/"), body)
            for method, url, body, _ in self._mock.mock_calls
            if method == "POST"
        ]


@pytest.fixture(autouse=True)
def _custom_integrations(enable_custom_integrations: None) -> None:
    """Let Home Assistant load the integration of this folder."""


@pytest.fixture
def marco(aioclient_mock: AiohttpClientMocker) -> FakeMarco:
    """A Marco that works."""
    return FakeMarco(aioclient_mock)


@pytest.fixture
async def entry(hass: HomeAssistant, marco: FakeMarco) -> MockConfigEntry:
    """The integration, connected."""
    config_entry = MockConfigEntry(domain=DOMAIN, title="Marco", data=DATA, unique_id=SERVER_ID)
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    return config_entry
