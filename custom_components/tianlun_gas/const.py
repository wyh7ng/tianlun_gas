"""Constants for Tianlun Gas integration."""

DOMAIN = "tianlun_gas"

# Configuration keys
CONF_METER_UUID = "meter_uuid"
CONF_USER_TOKEN = "user_token"
CONF_UPDATE_INTERVAL = "update_interval"

# Default values - 2 hours
DEFAULT_UPDATE_INTERVAL = 7200  # 2 hours in seconds

# API
API_URL = "https://selfhelp-h5.mps.tianlungas.com/prod-api/query/iotUsage"
PAY_RECORD_API_URL = "https://selfhelp-h5.mps.tianlungas.com/prod-api/query/v1/front/payRecord"

# Coordinator key
COORDINATOR = "coordinator"
UNDO_UPDATE_LISTENER = "undo_update_listener"

# Sensor types (normal sensors with limited attributes for recorder)
SENSOR_TYPES = {
    "account_balance": {
        "name": "账户余额",
        "icon": "mdi:currency-cny",
        "unit_of_measurement": "元",
        "device_class": "monetary",
    },
    "yearly_volume": {
        "name": "本年用气量",
        "icon": "mdi:fire",
        "unit_of_measurement": "m³",
        "device_class": "gas",
    },
    "yearly_amount": {
        "name": "本年燃气费",
        "icon": "mdi:currency-cny",
        "unit_of_measurement": "元",
        "device_class": "monetary",
    },
    "monthly_volume": {
        "name": "本月用气量",
        "icon": "mdi:fire",
        "unit_of_measurement": "m³",
        "device_class": "gas",
    },
    "monthly_amount": {
        "name": "本月燃气费",
        "icon": "mdi:currency-cny",
        "unit_of_measurement": "元",
        "device_class": "monetary",
    },
    "daily_volume": {
        "name": "今日用气量",
        "icon": "mdi:fire",
        "unit_of_measurement": "m³",
        "device_class": "gas",
    },
    "daily_amount": {
        "name": "今日燃气费",
        "icon": "mdi:currency-cny",
        "unit_of_measurement": "元",
        "device_class": "monetary",
    },
}

# History sensor type (excluded from recorder, stores full history)
HISTORY_SENSOR_TYPE = {
    "history_data": {
        "name": "历史数据",
        "icon": "mdi:chart-line",
        "unit_of_measurement": None,
        "device_class": None,
    },
}
