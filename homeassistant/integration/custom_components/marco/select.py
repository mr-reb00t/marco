"""What each screen or carousel of Marco shows."""

from __future__ import annotations

from collections import Counter

from homeassistant.components.select import SelectEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MarcoConfigEntry
from .entity import MarcoTargetEntity, add_for_each_target

PARALLEL_UPDATES = 1


async def async_setup_entry(
    hass: HomeAssistant, entry: MarcoConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the selects."""
    add_for_each_target(
        entry, async_add_entities, lambda coordinator, target: [MarcoShowing(coordinator, target)]
    )


class MarcoShowing(MarcoTargetEntity, SelectEntity):
    """The screen on display: its own content (its own name) or another screen."""

    _key = "showing"
    _attr_translation_key = "showing"

    def _choices(self) -> dict[str, str]:
        """Option → id. Its own name first; the address tells two screens with the same name apart."""
        rows = [
            self.target,
            *(screen for screen in self.coordinator.data.screens if screen.id != self.target_id),
        ]
        names = Counter(row.name for row in rows)
        return {
            row.name if names[row.name] == 1 else f"{row.name} ({row.slug})": row.id for row in rows
        }

    @property
    def options(self) -> list[str]:
        """The screens to choose from."""
        return list(self._choices())

    @property
    def current_option(self) -> str | None:
        """What it shows now."""
        shown = self.target.showing or self.target_id
        return next((name for name, key in self._choices().items() if key == shown), None)

    async def async_select_option(self, option: str) -> None:
        """Show another screen, or its own content again."""
        chosen = self._choices()[option]
        screen = None if chosen == self.target_id else chosen
        await self.coordinator.send(
            self.coordinator.client.show(self.target_id, screen), self.target_id, showing=screen
        )
