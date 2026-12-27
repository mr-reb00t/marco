"""Connecting to a Marco."""

from __future__ import annotations

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.marco.const import DOMAIN
from homeassistant.config_entries import SOURCE_HASSIO, SOURCE_USER, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers.service_info.hassio import HassioServiceInfo

from .conftest import DATA, SERVER_ID, STATUS, FakeMarco


async def test_user(hass: HomeAssistant, marco: FakeMarco) -> None:
    """The address may be typed as people do; the entry is known by the server's id."""
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    assert flow["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(
        flow["flow_id"], {**DATA, "url": " marco.local:3000/admin/#/home "}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"] == DATA
    assert result["result"].unique_id == SERVER_ID


@pytest.mark.parametrize(
    ("answer", "errors"),
    [
        ({"status": 401, "json": {"error": "unauthorized"}}, {"token": "invalid_auth"}),
        ({"status": 403, "json": {"error": "scope", "scope": "status"}}, {"base": "missing_permission"}),
        ({"status": 404, "json": {"error": "not_found"}}, {"base": "cannot_connect"}),
        ({"exc": TimeoutError()}, {"base": "cannot_connect"}),
        ({"json": {"hello": "I am a router"}}, {"base": "cannot_connect"}),
        ({"status": 429, "json": {"error": "rate_limited"}}, {"base": "unknown"}),
    ],
)
async def test_user_errors(hass: HomeAssistant, marco: FakeMarco, answer: dict, errors: dict) -> None:
    """Each problem says what it is, and the form can be sent again."""
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    marco.answer(**answer)
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], DATA)
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == errors
    marco.answer()
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], DATA)
    assert result["type"] is FlowResultType.CREATE_ENTRY


async def test_not_an_address(hass: HomeAssistant, marco: FakeMarco) -> None:
    """Nothing is sent to what is not an address."""
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(
        flow["flow_id"], {**DATA, "url": "ftp://marco.local"}
    )
    assert result["errors"] == {"url": "invalid_url"}


def discovery(host: str = "marco.local", token: str = "cs_test") -> HassioServiceInfo:
    """What the app sends."""
    return HassioServiceInfo(
        config={"host": host, "port": 3000, "token": token, "addon": "Marco"},
        name="Marco", slug="marco", uuid="1234",
    )


async def test_discovery(hass: HomeAssistant, marco: FakeMarco) -> None:
    """The app of this Home Assistant is offered, and asks before connecting."""
    flow = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_HASSIO}, data=discovery()
    )
    assert flow["type"] is FlowResultType.FORM
    assert flow["step_id"] == "hassio_confirm"
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"] == DATA


async def test_discovery_gives_a_new_token(hass: HomeAssistant, marco: FakeMarco) -> None:
    """One that is connected already takes the address and token the app says now."""
    old = MockConfigEntry(
        domain=DOMAIN, unique_id=SERVER_ID, data={**DATA, "url": "http://old:3000", "token": "cs_old"}
    )
    old.add_to_hass(hass)
    flow = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_HASSIO}, data=discovery()
    )
    assert flow["type"] is FlowResultType.ABORT
    assert flow["reason"] == "already_configured"
    assert old.data == DATA


async def test_revoked_token(hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry) -> None:
    """A revoked token asks for another, and the new one is used."""
    marco.answer(status=401, json={"error": "unauthorized"})
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    (flow,) = hass.config_entries.flow.async_progress()
    assert flow["step_id"] == "reauth_confirm"
    marco.answer()
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {"token": "cs_new"})
    assert result["reason"] == "reauth_successful"
    await hass.async_block_till_done()
    assert entry.data["token"] == "cs_new"
    assert entry.state is ConfigEntryState.LOADED


async def test_reconfigure(hass: HomeAssistant, marco: FakeMarco, entry: MockConfigEntry) -> None:
    """The address can change, but not to another Marco."""
    flow = await entry.start_reconfigure_flow(hass)
    marco.answer(json={**STATUS, "server": {"id": "another", "version": "0.70.0"}})
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], DATA)
    assert result["reason"] == "another_marco"
    marco.answer()
    flow = await entry.start_reconfigure_flow(hass)
    result = await hass.config_entries.flow.async_configure(
        flow["flow_id"], {**DATA, "token": "cs_other"}
    )
    assert result["reason"] == "reconfigure_successful"
    assert entry.data["token"] == "cs_other"
    await hass.async_block_till_done()
