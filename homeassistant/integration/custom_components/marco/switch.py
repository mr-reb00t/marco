"""Night mode and privacy mode of each screen."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MarcoConfigEntry
from .entity import MarcoTargetEntity, add_for_each_target

PARALLEL_UPDATES = 1


async def async_setup_entry(
    hass: HomeAssistant, entry: MarcoConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the switches."""
    add_for_each_target(
        entry,
        async_add_entities,
        lambda coordinator, target: [MarcoNight(coordinator, target), MarcoPrivacy(coordinator, target)],
    )


class MarcoNight(MarcoTargetEntity, SwitchEntity):
    """Night mode, until the screen's own schedule next turns it on or off."""

    _key = "night"
    _attr_translation_key = "night"

    @property
    def available(self) -> bool:
        """Night mode is something the displays do: it needs one connected."""
        return super().available and self.target.online and self.target.night is not None

    @property
    def is_on(self) -> bool | None:
        """Whether the screen is dimmed for the night."""
        return self.target.night

    async def _set(self, on: bool) -> None:
        await self.coordinator.send(
            self.coordinator.client.night(self.target_id, on), self.target_id, night=on
        )

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Turn night mode on."""
        await self._set(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Turn night mode off."""
        await self._set(False)


class MarcoPrivacy(MarcoTargetEntity, SwitchEntity):
    """Privacy mode, until it is turned off."""

    _key = "privacy"
    _attr_translation_key = "privacy"

    @property
    def is_on(self) -> bool:
        """Whether the screen hides what is private."""
        return self.target.privacy

    async def _set(self, on: bool) -> None:
        await self.coordinator.send(
            self.coordinator.client.privacy(list(self.target.screens), on), self.target_id, privacy=on
        )

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Turn privacy mode on."""
        await self._set(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Turn privacy mode off."""
        await self._set(False)
