"""The Tianlun Gas integration."""
from __future__ import annotations

import asyncio
import datetime
import logging
from datetime import timedelta
from pathlib import Path

import aiohttp
from async_timeout import timeout

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.exceptions import ConfigEntryNotReady
from homeassistant.components.http import StaticPathConfig

from .const import (
    DOMAIN,
    CONF_METER_UUID,
    CONF_USER_TOKEN,
    CONF_UPDATE_INTERVAL,
    DEFAULT_UPDATE_INTERVAL,
    API_URL,
    PAY_RECORD_API_URL,
    COORDINATOR,
    UNDO_UPDATE_LISTENER,
)

_LOGGER = logging.getLogger(__name__)

PLATFORMS: list[Platform] = [Platform.SENSOR]

# 前端卡片文件路径
CARD_JS = "gas-info-card-v3.js"
CARD_URL = f"/tianlun_gas/{CARD_JS}"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Tianlun Gas from a config entry."""
    hass.data.setdefault(DOMAIN, {})

    # 注册前端资源（只注册一次）
    if "frontend_registered" not in hass.data[DOMAIN]:
        card_path = Path(__file__).parent / "www" / CARD_JS
        if card_path.exists():
            try:
                await hass.http.async_register_static_paths(
                    [StaticPathConfig(CARD_URL, str(card_path), cache_headers=False)]
                )
            except Exception:
                # 兼容旧版本 HA
                hass.http.register_static_path(CARD_URL, str(card_path), cache_headers=False)

            # 自动添加到 Lovelace 资源
            await _async_register_lovelace_resource(hass, CARD_URL)
            hass.data[DOMAIN]["frontend_registered"] = True
            _LOGGER.info("Gas info card frontend registered: %s", CARD_URL)

    meter_uuid = entry.data[CONF_METER_UUID]
    user_token = entry.data[CONF_USER_TOKEN]
    update_interval = entry.options.get(CONF_UPDATE_INTERVAL, DEFAULT_UPDATE_INTERVAL)

    coordinator = TianlunGasDataUpdateCoordinator(
        hass, meter_uuid, user_token, update_interval
    )

    await coordinator.async_config_entry_first_refresh()

    if not coordinator.last_update_success:
        raise ConfigEntryNotReady

    undo_listener = entry.add_update_listener(update_listener)

    hass.data[DOMAIN][entry.entry_id] = {
        COORDINATOR: coordinator,
        UNDO_UPDATE_LISTENER: undo_listener,
    }

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    return True


async def _async_register_lovelace_resource(hass: HomeAssistant, url: str) -> None:
    """Register the card as a Lovelace resource if not already registered."""
    try:
        # 尝试使用 lovelace resources (storage 模式)
        from homeassistant.components.lovelace import _LOGGER as ll_logger
        from homeassistant.components.lovelace.resources import (
            ResourceStorageCollection,
        )

        resources = hass.data.get("lovelace", {})
        if hasattr(resources, "resources") and isinstance(
            resources.resources, ResourceStorageCollection
        ):
            # 检查是否已注册
            for item in resources.resources.async_items():
                if item.get("url", "") == url:
                    return
            # 添加资源
            await resources.resources.async_create_item(
                {"res_type": "module", "url": url}
            )
            _LOGGER.info("Auto-added Lovelace resource: %s", url)
            return
    except Exception:
        pass

    # 如果上面方法不行，通过 websocket API 注册
    try:
        from homeassistant.components.lovelace import DOMAIN as LOVELACE_DOMAIN

        if LOVELACE_DOMAIN in hass.data:
            resources_col = hass.data[LOVELACE_DOMAIN]
            if hasattr(resources_col, "resources"):
                existing = [
                    r
                    for r in resources_col.resources.async_items()
                    if r.get("url") == url
                ]
                if not existing:
                    await resources_col.resources.async_create_item(
                        {"res_type": "module", "url": url}
                    )
                    _LOGGER.info("Auto-added Lovelace resource via fallback: %s", url)
    except Exception as e:
        _LOGGER.warning(
            "Could not auto-register Lovelace resource. "
            "Please manually add '%s' as a JavaScript Module resource. Error: %s",
            url,
            e,
        )


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry."""
    unload_ok = all(
        await asyncio.gather(
            *[
                hass.config_entries.async_forward_entry_unload(entry, component)
                for component in PLATFORMS
            ]
        )
    )

    hass.data[DOMAIN][entry.entry_id][UNDO_UPDATE_LISTENER]()

    if unload_ok:
        hass.data[DOMAIN].pop(entry.entry_id)

    return unload_ok


async def update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Handle options update."""
    await hass.config_entries.async_reload(entry.entry_id)


class TianlunGasDataUpdateCoordinator(DataUpdateCoordinator):
    """Class to manage fetching Tianlun Gas data."""

    def __init__(
        self,
        hass: HomeAssistant,
        meter_uuid: str,
        user_token: str,
        update_interval_seconds: int,
    ):
        """Initialize the coordinator."""
        update_interval = timedelta(seconds=update_interval_seconds)
        _LOGGER.debug("Data will be updated every %s", update_interval)

        super().__init__(hass, _LOGGER, name=DOMAIN, update_interval=update_interval)

        self.meter_uuid = meter_uuid
        self.user_token = user_token

    async def _async_update_data(self) -> dict:
        """Fetch data from Tianlun Gas API."""
        try:
            async with timeout(120):
                return await self._fetch_gas_data()
        except Exception as error:
            raise UpdateFailed(f"Error fetching data: {error}") from error

    async def _fetch_gas_data(self) -> dict:
        """Fetch gas usage data from the API."""
        headers = {
            "Host": "selfhelp-h5.mps.tianlungas.com",
            "Connection": "keep-alive",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "Origin": "https://selfhelp-h5.mps.tianlungas.com",
            "Referer": "https://selfhelp-h5.mps.tianlungas.com/iotusage",
        }

        now = datetime.datetime.now()
        current_year = now.year
        current_month_str = now.strftime("%Y-%m")
        today = now.strftime("%Y-%m-%d")

        result_data = {
            "account_balance": 0.0,
            "yearly_volume": 0.0,
            "yearly_amount": 0.0,
            "monthly_volume": 0.0,
            "monthly_amount": 0.0,
            "daily_volume": 0.0,
            "daily_amount": 0.0,
            "last_reading_time": None,
            "querytime": now.isoformat(),
            "meter_uuid": self.meter_uuid,
            # 历史数据用于图表和日历显示
            "daily_history": [],
            "monthly_history": [],
            # 表具信息
            "meter_no": None,
            "cust_name": None,
            # 缴费历史
            "pay_records": [],
            "pay_total": 0.0,
            "pay_count": 0,
        }

        connector = aiohttp.TCPConnector(limit=5)
        async with aiohttp.ClientSession(connector=connector) as session:
            monthly_history = []
            daily_history = []
            yearly_vol = 0.0
            yearly_amt = 0.0
            
            # Fetch current year and previous year
            years_to_fetch = [current_year - 1, current_year]
            
            for year in years_to_fetch:
                year_str = str(year)
                year_data = {
                    "meterUUID": self.meter_uuid,
                    "query": year_str,
                    "type": "1",
                    "userToken": self.user_token,
                }
                
                try:
                    async with session.post(API_URL, headers=headers, data=year_data, timeout=aiohttp.ClientTimeout(total=15)) as response:
                        if response.status == 200:
                            json_data = await response.json()
                            if json_data.get("responseCode") == "100000":
                                result = json_data.get("result", {})
                                items = result.get("data", [])
                                
                                for item in items:
                                    vol = float(item.get("cycleTotalVolume", 0) or 0)
                                    amt = float(item.get("billAmt", 0) or 0)
                                    reading_time = item.get("readingTime", "")
                                    
                                    if year == current_year:
                                        yearly_vol += vol
                                        yearly_amt += amt
                                    
                                    if reading_time and vol > 0:
                                        monthly_history.append({
                                            "date": reading_time,
                                            "volume": round(vol, 4),
                                            "amount": round(amt, 2)
                                        })
                                
                                if year == current_year:
                                    meter_info = result.get("meterInfo", {})
                                    meter_list = meter_info.get("meterList", [])
                                    if meter_list:
                                        first_meter = meter_list[0]
                                        balance = first_meter.get("acctBalance", "0")
                                        result_data["account_balance"] = round(float(balance or 0), 2)
                                        result_data["meter_no"] = first_meter.get("meterNo")
                                    result_data["cust_name"] = meter_info.get("custName")
                except asyncio.TimeoutError:
                    _LOGGER.warning("Timeout fetching year %s", year_str)
                except Exception as e:
                    _LOGGER.warning("Error fetching year %s: %s", year_str, e)
            
            result_data["yearly_volume"] = round(yearly_vol, 4)
            result_data["yearly_amount"] = round(yearly_amt, 2)
            
            monthly_history.sort(key=lambda x: x["date"])
            result_data["monthly_history"] = monthly_history
            
            # Fetch daily data for last 12 months
            months_to_fetch = [m["date"] for m in monthly_history[-12:]]
            if current_month_str not in months_to_fetch:
                months_to_fetch.append(current_month_str)
            
            monthly_vol = 0.0
            monthly_amt = 0.0
            last_time = None
            
            for month_str in months_to_fetch:
                monthly_data = {
                    "meterUUID": self.meter_uuid,
                    "query": month_str,
                    "type": "0",
                    "userToken": self.user_token,
                }

                try:
                    async with session.post(API_URL, headers=headers, data=monthly_data, timeout=aiohttp.ClientTimeout(total=15)) as response:
                        if response.status == 200:
                            json_data = await response.json()
                            if json_data.get("responseCode") == "100000":
                                items = json_data.get("result", {}).get("data", [])
                                is_current_month = (month_str == current_month_str)
                                
                                for item in items:
                                    vol = float(item.get("cycleTotalVolume", 0) or 0)
                                    amt = float(item.get("billAmt", 0) or 0)
                                    reading_time = item.get("readingTime", "")

                                    if is_current_month:
                                        monthly_vol += vol
                                        monthly_amt += amt

                                    if reading_time:
                                        if is_current_month:
                                            last_time = reading_time
                                        
                                        daily_history.append({
                                            "date": reading_time,
                                            "volume": round(vol, 4),
                                            "amount": round(amt, 2)
                                        })

                                    if reading_time and reading_time.startswith(today):
                                        result_data["daily_volume"] = vol
                                        result_data["daily_amount"] = amt
                except asyncio.TimeoutError:
                    _LOGGER.warning("Timeout fetching month %s", month_str)
                except Exception as e:
                    _LOGGER.warning("Error fetching month %s: %s", month_str, e)
                
                await asyncio.sleep(0.1)
            
            result_data["monthly_volume"] = round(monthly_vol, 4)
            result_data["monthly_amount"] = round(monthly_amt, 2)
            result_data["last_reading_time"] = last_time
            
            daily_history.sort(key=lambda x: x["date"])
            result_data["daily_history"] = daily_history

            # Query payment records
            try:
                pay_record_url = f"{PAY_RECORD_API_URL}?meterUUID={self.meter_uuid}&clientType=1&clientVersion=1.0.16&channelType=0&tenantId=010205&userToken={self.user_token}"
                
                async with session.get(pay_record_url, headers=headers, timeout=aiohttp.ClientTimeout(total=15)) as response:
                    if response.status == 200:
                        json_data = await response.json()
                        if json_data.get("responseCode") == "100000":
                            result = json_data.get("result", {})
                            pay_list = result.get("list", [])
                            
                            pay_records = []
                            pay_total = 0.0
                            
                            for record in pay_list:
                                amount = float(record.get("payAmount", 0) or 0)
                                pay_time_raw = record.get("payTime", "")
                                if len(pay_time_raw) == 14:
                                    pay_time = f"{pay_time_raw[:4]}-{pay_time_raw[4:6]}-{pay_time_raw[6:8]} {pay_time_raw[8:10]}:{pay_time_raw[10:12]}:{pay_time_raw[12:14]}"
                                else:
                                    pay_time = pay_time_raw
                                
                                pay_records.append({
                                    "time": pay_time,
                                    "amount": round(amount, 2),
                                    "method": record.get("payWayDesc", ""),
                                })
                                pay_total += amount
                            
                            result_data["pay_records"] = pay_records
                            result_data["pay_total"] = round(pay_total, 2)
                            result_data["pay_count"] = len(pay_records)
            except Exception as e:
                _LOGGER.warning("Error fetching payment records: %s", e)

        return result_data
