"""Coordinator of the Marco integration."""

from __future__ import annotations

from collections.abc import Awaitable
from dataclasses import replace
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed, HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import MarcoAuthError, MarcoClient, MarcoError, Status
from .const import DOMAIN, LOGGER, SCAN_INTERVAL

type MarcoConfigEntry = ConfigEntry[MarcoCoordinator]


class MarcoCoordinator(DataUpdateCoordinator[Status]):
    """Reads Marco's state and sends it commands."""

    config_entry: MarcoConfigEntry

    def __init__(self, hass: HomeAssistant, entry: MarcoConfigEntry, client: MarcoClient) -> None:
        """Set up the coordinator of one Marco."""
        super().__init__(
            hass,
            LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=SCAN_INTERVAL,
            always_update=False,
        )
        self.client = client
        self._known: set[str] | None = None
        # the device of Marco itself, which its screens hang from
        self.server_device_id: str

    async def _async_update_data(self) -> Status:
        """Read the state of every screen."""
        try:
            status = await self.client.status()
        except MarcoAuthError as err:
            raise ConfigEntryAuthFailed(
                translation_domain=DOMAIN, translation_key="invalid_token"
            ) from err
        except MarcoError as err:
            raise UpdateFailed(
                translation_domain=DOMAIN,
                translation_key="update_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        self._forget_removed(status)
        return status

    def _forget_removed(self, status: Status) -> None:
        """Remove the devices of screens that are no longer in Marco."""
        current = set(status.targets)
        # the first read compares with the registry: a screen may have gone while Home Assistant was off
        if self._known is not None and not self._known - current:
            self._known = current
            return
        self._known = current
        registry = dr.async_get(self.hass)
        keep = {f"{status.server_id}_{target}" for target in current} | {status.server_id}
        for device in dr.async_entries_for_config_entry(registry, self.config_entry.entry_id):
            if not any(domain == DOMAIN and name in keep for domain, name in device.identifiers):
                registry.async_remove_device(device.id)

    async def send(self, command: Awaitable[Any], target: str | None = None, **changes: Any) -> None:
        """Run a command; `changes` show on `target` at once, until the next read says how it is."""
        try:
            await command
        except MarcoError as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="command_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        if target and changes and target in self.data.targets:
            targets = dict(self.data.targets)
            targets[target] = replace(targets[target], **changes)
            self.async_set_updated_data(replace(self.data, targets=targets))
