"""Diagnostics of the Marco integration."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.const import CONF_TOKEN, CONF_URL
from homeassistant.core import HomeAssistant

from .coordinator import MarcoConfigEntry


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: MarcoConfigEntry
) -> dict[str, Any]:
    """Return the state of a Marco, without its address, its token or the names of the family's calendars."""
    return {
        "entry": async_redact_data(dict(entry.data), {CONF_TOKEN, CONF_URL}),
        "status": async_redact_data(asdict(entry.runtime_data.data), {"name", "slug", "server_id"}),
    }
