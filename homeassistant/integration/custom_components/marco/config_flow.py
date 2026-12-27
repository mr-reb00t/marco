"""Config flow of the Marco integration."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import voluptuous as vol

from homeassistant.config_entries import SOURCE_RECONFIGURE, ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_HOST, CONF_PORT, CONF_TOKEN, CONF_URL, CONF_VERIFY_SSL
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType
from homeassistant.helpers.service_info.hassio import HassioServiceInfo

from .api import (
    MarcoAuthError,
    MarcoClient,
    MarcoConnectionError,
    MarcoError,
    MarcoScopeError,
    Status,
    normalize_url,
)
from .const import DOMAIN, LOGGER

SECRET = TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))
CONNECTION_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_URL): TextSelector(TextSelectorConfig(autocomplete="url")),
        vol.Required(CONF_TOKEN): SECRET,
        vol.Required(CONF_VERIFY_SSL, default=True): bool,
    }
)


class MarcoConfigFlow(ConfigFlow, domain=DOMAIN):
    """Connect to a Marco."""

    VERSION = 1

    def __init__(self) -> None:
        """Set up the flow."""
        self._discovered: dict[str, Any] = {}

    async def _check(self, data: Mapping[str, Any]) -> tuple[Status | None, dict[str, str]]:
        """Try to read Marco's state: the state, or the errors for the form."""
        session = async_get_clientsession(self.hass, data.get(CONF_VERIFY_SSL, True))
        try:
            status = await MarcoClient(session, data[CONF_URL], data[CONF_TOKEN]).status()
        except MarcoScopeError:
            return None, {"base": "missing_permission"}
        except MarcoAuthError:
            return None, {CONF_TOKEN: "invalid_auth"}
        except MarcoConnectionError:
            return None, {"base": "cannot_connect"}
        except MarcoError as err:
            LOGGER.warning("Marco answered with an error: %s", err)
            return None, {"base": "unknown"}
        return status, {}

    async def _connect(
        self, step_id: str, user_input: dict[str, Any] | None, suggested: Mapping[str, Any]
    ) -> ConfigFlowResult:
        """The form with the address and the token, for a new Marco and to change one."""
        errors: dict[str, str] = {}
        if user_input is not None:
            suggested = user_input
            try:
                data = {**user_input, CONF_URL: normalize_url(user_input[CONF_URL])}
            except ValueError:
                errors[CONF_URL] = "invalid_url"
            else:
                status, errors = await self._check(data)
                if status:
                    await self.async_set_unique_id(status.server_id)
                    if self.source == SOURCE_RECONFIGURE:
                        self._abort_if_unique_id_mismatch(reason="another_marco")
                        return self.async_update_reload_and_abort(
                            self._get_reconfigure_entry(), data=data
                        )
                    self._abort_if_unique_id_configured(updates=data)
                    return self.async_create_entry(title="Marco", data=data)
        return self.async_show_form(
            step_id=step_id,
            data_schema=self.add_suggested_values_to_schema(CONNECTION_SCHEMA, suggested),
            errors=errors,
        )

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Connect to the Marco at an address."""
        return await self._connect("user", user_input, {})

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change the address or the token."""
        entry = self._get_reconfigure_entry()
        return await self._connect(
            "reconfigure", user_input, {key: entry.data[key] for key in (CONF_URL, CONF_VERIFY_SSL)}
        )

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        """The token stopped working."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for a new token."""
        errors: dict[str, str] = {}
        if user_input is not None:
            entry = self._get_reauth_entry()
            status, errors = await self._check({**entry.data, **user_input})
            if status:
                await self.async_set_unique_id(status.server_id)
                self._abort_if_unique_id_mismatch(reason="another_marco")
                return self.async_update_reload_and_abort(entry, data_updates=user_input)
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=vol.Schema({vol.Required(CONF_TOKEN): SECRET}),
            errors=errors,
        )

    async def async_step_hassio(self, discovery_info: HassioServiceInfo) -> ConfigFlowResult:
        """The Marco app of this Home Assistant said it is here, with a token for this integration."""
        config = discovery_info.config
        data = {
            CONF_URL: f"http://{config[CONF_HOST]}:{config[CONF_PORT]}",
            CONF_TOKEN: config[CONF_TOKEN],
            CONF_VERIFY_SSL: True,
        }
        status, errors = await self._check(data)
        if not status:
            return self.async_abort(reason=next(iter(errors.values())))
        await self.async_set_unique_id(status.server_id)
        # one that is set up already takes the new address and token
        self._abort_if_unique_id_configured(updates=data)
        self._discovered = data
        return await self.async_step_hassio_confirm()

    async def async_step_hassio_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask before connecting."""
        if user_input is None:
            self._set_confirm_only()
            return self.async_show_form(step_id="hassio_confirm")
        return self.async_create_entry(title="Marco", data=self._discovered)
