"""Actions of the Marco integration."""

from __future__ import annotations

import voluptuous as vol

from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import ATTR_DEVICE_ID, ATTR_ICON
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv, device_registry as dr

from .const import DOMAIN, LEVELS, MAX_MESSAGE, MAX_TITLE
from .coordinator import MarcoCoordinator

SERVICE_ANNOUNCE = "announce"
ATTR_TITLE = "title"
ATTR_MESSAGE = "message"
ATTR_LEVEL = "level"
ATTR_DURATION = "duration"
ATTR_SOUND = "sound"

ANNOUNCE_SCHEMA = vol.All(
    vol.Schema(
        {
            vol.Optional(ATTR_TITLE): vol.All(cv.string, vol.Length(max=MAX_TITLE)),
            vol.Optional(ATTR_MESSAGE): vol.All(cv.string, vol.Length(max=MAX_MESSAGE)),
            vol.Optional(ATTR_ICON): cv.string,
            vol.Optional(ATTR_LEVEL): vol.In(LEVELS),
            vol.Optional(ATTR_DURATION): vol.All(vol.Coerce(int), vol.Range(min=5, max=86400)),
            vol.Optional(ATTR_SOUND): cv.boolean,
            vol.Optional(ATTR_DEVICE_ID): vol.All(cv.ensure_list, [cv.string]),
        }
    ),
    cv.has_at_least_one_key(ATTR_TITLE, ATTR_MESSAGE),
)


@callback
def _targets(
    hass: HomeAssistant, device_ids: list[str] | None
) -> dict[MarcoCoordinator, list[str] | None]:
    """The screens each Marco has to show it on (None: all of them), from the devices picked."""
    coordinators = {
        entry.runtime_data.data.server_id: entry.runtime_data
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.state is ConfigEntryState.LOADED
    }
    if not coordinators:
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="not_connected")
    if not device_ids:
        return dict.fromkeys(coordinators.values())
    chosen: dict[MarcoCoordinator, list[str] | None] = {}
    registry = dr.async_get(hass)
    for device_id in device_ids:
        device = registry.async_get(device_id)
        name = next((key for domain, key in device.identifiers if domain == DOMAIN), "") if device else ""
        server_id, _, target_id = name.partition("_")
        coordinator = coordinators.get(server_id)
        target = coordinator.data.targets.get(target_id) if coordinator else None
        if coordinator and not target_id:
            chosen[coordinator] = None
        elif coordinator and target:
            screens = chosen.setdefault(coordinator, [])
            if screens is not None:
                screens.extend(key for key in target.screens if key not in screens)
        else:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="unknown_screen"
            )
    return chosen


async def _announce(call: ServiceCall) -> None:
    """Show a message on the screens picked."""
    data = call.data
    for coordinator, screens in _targets(call.hass, data.get(ATTR_DEVICE_ID)).items():
        await coordinator.send(
            coordinator.client.announce(
                message=data.get(ATTR_MESSAGE),
                title=data.get(ATTR_TITLE),
                icon=data.get(ATTR_ICON),
                level=data.get(ATTR_LEVEL),
                duration=data.get(ATTR_DURATION),
                sound=data.get(ATTR_SOUND),
                screens=screens,
            )
        )


@callback
def async_setup_services(hass: HomeAssistant) -> None:
    """Register the actions."""
    hass.services.async_register(DOMAIN, SERVICE_ANNOUNCE, _announce, schema=ANNOUNCE_SCHEMA)
