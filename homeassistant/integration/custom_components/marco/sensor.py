"""Calendars that Marco cannot read."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MarcoConfigEntry, MarcoCoordinator
from .entity import MarcoServerEntity

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant, entry: MarcoConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the sensors."""
    async_add_entities([MarcoCalendarProblems(entry.runtime_data)])


class MarcoCalendarProblems(MarcoServerEntity, SensorEntity):
    """How many calendars failed the last time Marco read them, and which."""

    _attr_translation_key = "calendar_problems"
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: MarcoCoordinator) -> None:
        """Set up the sensor."""
        super().__init__(coordinator, "calendar_problems")

    @property
    def native_value(self) -> int:
        """How many calendars have a problem."""
        return sum(calendar.problem is not None for calendar in self.coordinator.data.calendars)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """The calendars with a problem, by name."""
        return {
            "calendars": [
                {
                    "name": calendar.name,
                    "problem": calendar.problem,
                    "last_success": calendar.last_success,
                }
                for calendar in self.coordinator.data.calendars
                if calendar.problem is not None
            ]
        }
