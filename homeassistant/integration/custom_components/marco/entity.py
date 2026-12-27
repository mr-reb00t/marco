"""Base entities of the Marco integration."""

from __future__ import annotations

from collections.abc import Callable, Iterable

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .api import Target
from .const import DOMAIN
from .coordinator import MarcoConfigEntry, MarcoCoordinator


def server_device(coordinator: MarcoCoordinator) -> DeviceInfo:
    """Marco itself."""
    return DeviceInfo(
        identifiers={(DOMAIN, coordinator.data.server_id)},
        entry_type=DeviceEntryType.SERVICE,
        name="Marco",
        manufacturer="Marco",
        sw_version=coordinator.data.version,
        configuration_url=f"{coordinator.config_entry.data['url']}/admin/",
    )


class MarcoServerEntity(CoordinatorEntity[MarcoCoordinator]):
    """An entity of Marco itself."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: MarcoCoordinator, key: str) -> None:
        """Set up the entity."""
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.data.server_id}_{key}"
        self._attr_device_info = server_device(coordinator)


class MarcoTargetEntity(CoordinatorEntity[MarcoCoordinator]):
    """An entity of one screen or carousel."""

    _attr_has_entity_name = True
    _key: str

    def __init__(self, coordinator: MarcoCoordinator, target: Target) -> None:
        """Set up the entity."""
        super().__init__(coordinator)
        self.target_id = target.id
        device = f"{coordinator.data.server_id}_{target.id}"
        self._attr_unique_id = f"{device}_{self._key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, device)},
            name=target.name,
            manufacturer="Marco",
            model="Carousel" if target.carousel else "Screen",
            via_device_id=coordinator.server_device_id,
        )

    @property
    def target(self) -> Target:
        """The screen or carousel as last read."""
        return self.coordinator.data.targets[self.target_id]

    @property
    def available(self) -> bool:
        """Not once the screen is deleted in Marco."""
        return super().available and self.target_id in self.coordinator.data.targets


@callback
def add_for_each_target(
    entry: MarcoConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
    build: Callable[[MarcoCoordinator, Target], Iterable[Entity]],
) -> None:
    """Add the entities of every screen and carousel, now and when one is created in Marco."""
    coordinator = entry.runtime_data
    known: set[str] = set()

    @callback
    def add_new() -> None:
        current = coordinator.data.targets
        new = [target for key, target in current.items() if key not in known]
        # one that is deleted and comes back (a restored copy) is added again
        known.clear()
        known.update(current)
        if new:
            async_add_entities(entity for target in new for entity in build(coordinator, target))

    add_new()
    entry.async_on_unload(coordinator.async_add_listener(add_new))
