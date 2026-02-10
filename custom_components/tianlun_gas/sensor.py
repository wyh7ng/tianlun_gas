"""Sensor platform for Tianlun Gas integration."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import MATCH_ALL
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import COORDINATOR, DOMAIN, SENSOR_TYPES, HISTORY_SENSOR_TYPE

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(
    hass: HomeAssistant,
    config_entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Tianlun Gas sensor entities from a config entry."""
    coordinator = hass.data[DOMAIN][config_entry.entry_id][COORDINATOR]

    sensors = []
    # Normal sensors
    for sensor_type in SENSOR_TYPES:
        sensors.append(TianlunGasSensor(sensor_type, coordinator))
    
    # History sensor (stores full historical data, attributes excluded from recorder)
    sensors.append(TianlunGasHistorySensor(coordinator))

    async_add_entities(sensors, False)


class TianlunGasSensor(CoordinatorEntity, SensorEntity):
    """Define a Tianlun Gas sensor entity."""

    _attr_has_entity_name = True

    def __init__(self, kind: str, coordinator) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator)
        self._kind = kind
        self._attr_unique_id = f"{DOMAIN}_{kind}_{coordinator.meter_uuid}"
        # 设置固定的 entity_id（英文格式）
        self.entity_id = f"sensor.tianlun_gas_{kind}"

    @property
    def name(self) -> str:
        """Return the name of the sensor."""
        return SENSOR_TYPES[self._kind]["name"]

    @property
    def device_info(self):
        """Return device information."""
        return {
            "identifiers": {(DOMAIN, self.coordinator.meter_uuid)},
            "name": "天伦燃气表",
            "manufacturer": "天伦燃气",
            "model": "IoT燃气表",
        }

    @property
    def native_value(self):
        """Return the state of the sensor."""
        if self.coordinator.data:
            return self.coordinator.data.get(self._kind)
        return None

    @property
    def icon(self) -> str:
        """Return the icon of the sensor."""
        return SENSOR_TYPES[self._kind]["icon"]

    @property
    def native_unit_of_measurement(self) -> str | None:
        """Return the unit of measurement."""
        return SENSOR_TYPES[self._kind].get("unit_of_measurement")

    @property
    def device_class(self) -> str | None:
        """Return the device class."""
        return SENSOR_TYPES[self._kind].get("device_class")

    @property
    def extra_state_attributes(self) -> dict:
        """Return the state attributes (limited to avoid 16KB recorder limit)."""
        attrs = {}
        if self.coordinator.data:
            attrs["querytime"] = self.coordinator.data.get("querytime")
            attrs["meter_uuid"] = self.coordinator.data.get("meter_uuid")
            
            # 添加缴费记录用于账户余额传感器 (只存最近10条)
            if self._kind == "account_balance":
                pay_records = self.coordinator.data.get("pay_records", [])
                attrs["pay_records"] = pay_records[-10:]
                attrs["pay_total"] = self.coordinator.data.get("pay_total", 0)
                attrs["pay_count"] = self.coordinator.data.get("pay_count", 0)
                attrs["cust_name"] = self.coordinator.data.get("cust_name")
                attrs["meter_no"] = self.coordinator.data.get("meter_no")
        return attrs


class TianlunGasHistorySensor(CoordinatorEntity, SensorEntity):
    """Define a Tianlun Gas history sensor entity.
    
    This sensor stores full historical data in attributes.
    The _unrecorded_attributes setting prevents these large attributes
    from being stored in the recorder database.
    """

    _attr_has_entity_name = True
    
    # 告诉 Home Assistant 这些属性不需要记录到数据库
    # 使用 MATCH_ALL 排除所有属性的记录
    _unrecorded_attributes = frozenset({MATCH_ALL})

    def __init__(self, coordinator) -> None:
        """Initialize the history sensor."""
        super().__init__(coordinator)
        self._attr_unique_id = f"{DOMAIN}_history_data_{coordinator.meter_uuid}"
        self.entity_id = f"sensor.tianlun_gas_history_data"

    @property
    def name(self) -> str:
        """Return the name of the sensor."""
        return HISTORY_SENSOR_TYPE["history_data"]["name"]

    @property
    def device_info(self):
        """Return device information."""
        return {
            "identifiers": {(DOMAIN, self.coordinator.meter_uuid)},
            "name": "天伦燃气表",
            "manufacturer": "天伦燃气",
            "model": "IoT燃气表",
        }

    @property
    def native_value(self):
        """Return the state of the sensor (count of history records)."""
        if self.coordinator.data:
            daily = len(self.coordinator.data.get("daily_history", []))
            monthly = len(self.coordinator.data.get("monthly_history", []))
            return f"{daily}日/{monthly}月"
        return "0日/0月"

    @property
    def icon(self) -> str:
        """Return the icon of the sensor."""
        return HISTORY_SENSOR_TYPE["history_data"]["icon"]

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return the state attributes with FULL historical data."""
        attrs: dict[str, Any] = {}
        if self.coordinator.data:
            attrs["querytime"] = self.coordinator.data.get("querytime")
            attrs["meter_uuid"] = self.coordinator.data.get("meter_uuid")
            # 存储完整的历史数据 (用于日历和图表)
            attrs["daily_history"] = self.coordinator.data.get("daily_history", [])
            attrs["monthly_history"] = self.coordinator.data.get("monthly_history", [])
        return attrs
