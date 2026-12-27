"""Messages on the screens of Marco."""

from __future__ import annotations

from homeassistant.components.notify import NotifyEntity, NotifyEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import MAX_MESSAGE, MAX_TITLE
from .coordinator import MarcoConfigEntry, MarcoCoordinator
from .entity import MarcoServerEntity, MarcoTargetEntity, add_for_each_target

PARALLEL_UPDATES = 1


async def async_setup_entry(
    hass: HomeAssistant, entry: MarcoConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the notify entities."""
    async_add_entities([MarcoNotifyAll(entry.runtime_data)])
    add_for_each_target(
        entry, async_add_entities, lambda coordinator, target: [MarcoNotify(coordinator, target)]
    )


async def _send(
    coordinator: MarcoCoordinator, message: str, title: str | None, screens: list[str] | None
) -> None:
    """Send a message, cut to what fits: a long text of an automation is better short than lost."""
    await coordinator.send(
        coordinator.client.announce(
            message=message[:MAX_MESSAGE], title=title[:MAX_TITLE] if title else None, screens=screens
        )
    )


class MarcoNotify(MarcoTargetEntity, NotifyEntity):
    """Messages on one screen, or on the screens of a carousel."""

    _key = "message"
    _attr_translation_key = "message"
    _attr_supported_features = NotifyEntityFeature.TITLE

    async def async_send_message(self, message: str, title: str | None = None) -> None:
        """Show a message."""
        await _send(self.coordinator, message, title, list(self.target.screens))


class MarcoNotifyAll(MarcoServerEntity, NotifyEntity):
    """Messages on every screen."""

    _attr_translation_key = "message_all"
    _attr_supported_features = NotifyEntityFeature.TITLE

    def __init__(self, coordinator: MarcoCoordinator) -> None:
        """Set up the entity."""
        super().__init__(coordinator, "message")

    async def async_send_message(self, message: str, title: str | None = None) -> None:
        """Show a message."""
        await _send(self.coordinator, message, title, None)
