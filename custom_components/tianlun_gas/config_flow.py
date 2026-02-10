"""Config flow for Tianlun Gas integration."""
from __future__ import annotations

import logging
import datetime
from typing import Any

import aiohttp
import voluptuous as vol

from homeassistant import config_entries
from homeassistant.config_entries import ConfigEntry, OptionsFlow
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult

from .const import (
    DOMAIN,
    CONF_METER_UUID,
    CONF_USER_TOKEN,
    CONF_UPDATE_INTERVAL,
    DEFAULT_UPDATE_INTERVAL,
    API_URL,
)

_LOGGER = logging.getLogger(__name__)


class TianlunGasConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for Tianlun Gas."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Handle the initial step."""
        errors = {}

        if user_input is not None:
            # Validate the credentials by making a test API call
            valid = await self._test_credentials(
                user_input[CONF_METER_UUID],
                user_input[CONF_USER_TOKEN],
            )

            if valid:
                # Use meter_uuid as unique id
                await self.async_set_unique_id(user_input[CONF_METER_UUID])
                self._abort_if_unique_id_configured()

                return self.async_create_entry(
                    title="天伦燃气",
                    data=user_input,
                )
            else:
                errors["base"] = "cannot_connect"

        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_METER_UUID): str,
                    vol.Required(CONF_USER_TOKEN): str,
                }
            ),
            errors=errors,
        )

    async def _test_credentials(self, meter_uuid: str, user_token: str) -> bool:
        """Test if the credentials are valid."""
        headers = {
            "Host": "selfhelp-h5.mps.tianlungas.com",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "Origin": "https://selfhelp-h5.mps.tianlungas.com",
            "Referer": "https://selfhelp-h5.mps.tianlungas.com/iotusage",
        }

        data = {
            "meterUUID": meter_uuid,
            "query": datetime.datetime.now().strftime("%Y-%m"),
            "type": "0",
            "userToken": user_token,
        }

        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(API_URL, headers=headers, data=data) as response:
                    if response.status == 200:
                        json_data = await response.json()
                        return json_data.get("responseCode") == "100000"
        except Exception as e:
            _LOGGER.error("Error testing credentials: %s", e)

        return False

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Get the options flow for this handler."""
        return TianlunGasOptionsFlowHandler()


class TianlunGasOptionsFlowHandler(OptionsFlow):
    """Handle options flow for Tianlun Gas."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Manage the options."""
        if user_input is not None:
            # 如果用户修改了 token，同时更新 data
            if CONF_USER_TOKEN in user_input and user_input[CONF_USER_TOKEN]:
                new_data = {**self.config_entry.data, CONF_USER_TOKEN: user_input[CONF_USER_TOKEN]}
                self.hass.config_entries.async_update_entry(self.config_entry, data=new_data)
            return self.async_create_entry(title="", data=user_input)

        # 获取当前 token 用于显示
        current_token = self.config_entry.data.get(CONF_USER_TOKEN, "")

        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Optional(
                        CONF_USER_TOKEN,
                        default=current_token,
                    ): str,
                    vol.Optional(
                        CONF_UPDATE_INTERVAL,
                        default=self.config_entry.options.get(
                            CONF_UPDATE_INTERVAL, DEFAULT_UPDATE_INTERVAL
                        ),
                    ): vol.All(vol.Coerce(int), vol.Range(min=300, max=86400)),
                }
            ),
        )
