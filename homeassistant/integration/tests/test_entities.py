"""The screens of Marco as devices."""

from __future__ import annotations

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.marco.const import DOMAIN
from custom_components.marco.diagnostics import async_get_config_entry_diagnostics
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr

from .conftest import SERVER_ID, FakeMarco


def device_id(hass: HomeAssistant, entry: MockConfigEntry, name: str) -> str:
    """The device of a screen ("" for Marco itself)."""
    key = f"{SERVER_ID}_{name}" if name else SERVER_ID
    devices = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    return next(device.id for device in devices if (DOMAIN, key) in device.identifiers)


async def refresh(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """Read Marco again."""
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()


async def test_states(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """Every entity says what Marco says."""
    states = {state.entity_id: state.state for state in hass.states.async_all()}
    assert states["binary_sensor.kitchen_connectivity"] == "on"
    assert states["binary_sensor.hall_connectivity"] == "off"
    assert states["switch.kitchen_night_mode"] == "off"
    # nobody is there to be in night mode or to reload
    assert states["switch.hall_night_mode"] == "unavailable"
    assert states["button.hall_reload"] == "unavailable"
    assert states["switch.hall_privacy_mode"] == "on"
    assert states["select.kitchen_shows"] == "Kitchen"
    assert states["select.hall_shows"] == "Kitchen"
    assert states["select.tour_shows"] == "Tour"
    problems = hass.states.get("sensor.marco_calendars_with_a_problem")
    assert problems.state == "1"
    assert problems.attributes["calendars"] == [
        {"name": "School", "problem": "auth_failed", "last_success": None}
    ]


async def test_commands(hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry) -> None:
    """Each control asks Marco for the right thing, and shows it at once."""

    async def call(domain: str, service: str, entity: str, **data: object) -> None:
        await hass.services.async_call(domain, service, {"entity_id": entity, **data}, blocking=True)

    await call("switch", "turn_on", "switch.kitchen_night_mode")
    assert hass.states.get("switch.kitchen_night_mode").state == "on"
    await call("switch", "turn_on", "switch.tour_privacy_mode")
    await call("select", "select_option", "select.hall_shows", option="Hall")
    assert hass.states.get("select.hall_shows").state == "Hall"
    await call("select", "select_option", "select.tour_shows", option="Kitchen")
    await call("button", "press", "button.kitchen_reload")
    await call("button", "press", "button.kitchen_identify")
    assert marco.commands() == [
        ("night", {"mode": "on", "screens": ["s_kitchen"]}),
        ("privacy", {"mode": "on", "screens": ["s_kitchen", "s_hall"]}),
        ("show", {"target": "s_hall", "screen": None}),
        ("show", {"target": "c_tour", "screen": "s_kitchen"}),
        ("reload", {"screens": ["s_kitchen"]}),
        ("identify", {"screens": ["s_kitchen"]}),
    ]


async def test_same_name(hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry) -> None:
    """Two screens with one name can still be told apart."""
    marco.status["targets"][1]["name"] = "Kitchen"
    marco.answer()
    await refresh(hass, entry)
    state = hass.states.get("select.kitchen_shows")
    assert state.attributes["options"] == ["Kitchen (kitchen)", "Kitchen (hall)"]
    assert state.state == "Kitchen (kitchen)"


async def test_messages(hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry) -> None:
    """Messages reach the screens picked: one, a carousel's, or all."""

    async def notify(entity: str, **data: str) -> None:
        await hass.services.async_call(
            "notify", "send_message", {"entity_id": entity, **data}, blocking=True
        )

    await notify("notify.kitchen_message", message="Dinner", title="Now")
    await notify("notify.marco_message_on_every_screen", message="x" * 600)
    await hass.services.async_call(
        DOMAIN,
        "announce",
        {
            "title": "Leak", "icon": "💧", "level": "urgent", "duration": 60, "sound": True,
            "device_id": [device_id(hass, entry, "c_tour"), device_id(hass, entry, "s_hall")],
        },
        blocking=True,
    )
    await hass.services.async_call(DOMAIN, "announce", {"message": "Hello"}, blocking=True)
    await hass.services.async_call(
        DOMAIN, "announce", {"message": "Hi", "device_id": device_id(hass, entry, "")}, blocking=True
    )
    assert marco.commands() == [
        ("announce", {"title": "Now", "body": "Dinner", "screens": ["s_kitchen"]}),
        ("announce", {"body": "x" * 500}),
        (
            "announce",
            {
                "title": "Leak", "emoji": "💧", "style": "urgent", "durationSec": 60, "sound": True,
                "screens": ["s_kitchen", "s_hall"],
            },
        ),
        ("announce", {"body": "Hello"}),
        ("announce", {"body": "Hi"}),
    ]


async def test_announce_errors(hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry) -> None:
    """A device that is no screen, and what Marco refuses, are said."""
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(
            DOMAIN, "announce", {"message": "Hi", "device_id": "nothing"}, blocking=True
        )
    assert marco.commands() == []
    marco.answer(status=400, json={"error": "invalid", "details": [{"path": "emoji", "message": "Bad emoji"}]})
    with pytest.raises(HomeAssistantError, match="Bad emoji"):
        await hass.services.async_call(DOMAIN, "announce", {"message": "Hi"}, blocking=True)
    await hass.config_entries.async_unload(entry.entry_id)
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "announce", {"message": "Hi"}, blocking=True)


async def test_marco_goes_and_comes_back(
    hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry
) -> None:
    """Nothing is made up while Marco does not answer."""
    marco.answer(exc=TimeoutError())
    await refresh(hass, entry)
    assert hass.states.get("select.kitchen_shows").state == "unavailable"
    marco.answer()
    await refresh(hass, entry)
    assert hass.states.get("select.kitchen_shows").state == "Kitchen"


async def test_screens_come_and_go(
    hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry
) -> None:
    """A screen created in Marco appears without a restart; a deleted one leaves."""
    new = {**marco.status["targets"][0], "id": "s_bath", "slug": "bath", "name": "Bath", "screens": ["s_bath"]}
    hall = marco.status["targets"].pop(1)
    marco.status["targets"].append(new)
    marco.answer()
    await refresh(hass, entry)
    assert hass.states.get("select.bath_shows").state == "Bath"
    assert hass.states.get("select.hall_shows") is None
    device_id(hass, entry, "s_kitchen")
    # and one that comes back (a restored copy) is a device again
    marco.status["targets"].append(hall)
    marco.answer()
    await refresh(hass, entry)
    assert hass.states.get("select.hall_shows").state == "Kitchen"


async def test_diagnostics(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """What people attach to a report has no token and no names."""
    text = str(await async_get_config_entry_diagnostics(hass, entry))
    for secret in ("cs_test", "marco.local", "Kitchen", "School", SERVER_ID):
        assert secret not in text
    assert "auth_failed" in text
