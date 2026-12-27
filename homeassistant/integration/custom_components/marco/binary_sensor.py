"""Whether each screen of Marco is connected."""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MarcoConfigEntry
from .entity import MarcoTargetEntity, add_for_each_target

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant, entry: MarcoConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the binary sensors."""
    add_for_each_target(
        entry, async_add_entities, lambda coordinator, target: [MarcoConnected(coordinator, target)]
    )


class MarcoConnected(MarcoTargetEntity, BinarySensorEntity):
    """On while at least one display shows the screen."""

    _key = "connected"
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    @property
    def is_on(self) -> bool:
        """Whether a display is connected."""
        return self.target.online

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """When a display was last seen."""
        return {"last_seen": self.target.last_seen}
