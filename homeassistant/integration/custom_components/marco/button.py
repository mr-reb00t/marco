"""Buttons that act on the displays of a screen."""

from __future__ import annotations

from collections.abc import Callable, Coroutine
from dataclasses import dataclass
from typing import Any

from homeassistant.components.button import ButtonDeviceClass, ButtonEntity, ButtonEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .api import MarcoClient, Target
from .coordinator import MarcoConfigEntry, MarcoCoordinator
from .entity import MarcoTargetEntity, add_for_each_target

PARALLEL_UPDATES = 1


@dataclass(frozen=True, kw_only=True)
class MarcoButtonDescription(ButtonEntityDescription):
    """A button and what it does."""

    press: Callable[[MarcoClient, str], Coroutine[Any, Any, None]]


BUTTONS = (
    MarcoButtonDescription(
        key="reload",
        translation_key="reload",
        entity_category=EntityCategory.CONFIG,
        press=lambda client, target: client.reload(target),
    ),
    MarcoButtonDescription(
        key="identify",
        device_class=ButtonDeviceClass.IDENTIFY,
        entity_category=EntityCategory.DIAGNOSTIC,
        press=lambda client, target: client.identify(target),
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: MarcoConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the buttons."""
    add_for_each_target(
        entry,
        async_add_entities,
        lambda coordinator, target: [MarcoButton(coordinator, target, button) for button in BUTTONS],
    )


class MarcoButton(MarcoTargetEntity, ButtonEntity):
    """A button of one screen."""

    entity_description: MarcoButtonDescription

    def __init__(
        self, coordinator: MarcoCoordinator, target: Target, description: MarcoButtonDescription
    ) -> None:
        """Set up the button."""
        self._key = description.key
        super().__init__(coordinator, target)
        self.entity_description = description

    @property
    def available(self) -> bool:
        """Only while a display is connected: there is nobody to do it otherwise."""
        return super().available and self.target.online

    async def async_press(self) -> None:
        """Press the button."""
        await self.coordinator.send(
            self.entity_description.press(self.coordinator.client, self.target_id)
        )
