# 🔥 天伦燃气 Home Assistant 集成

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![version](https://img.shields.io/badge/version-1.0.0-blue.svg)](https://github.com/)
[![HA](https://img.shields.io/badge/Home%20Assistant-2024.1+-brightgreen.svg)](https://www.home-assistant.io/)

天伦燃气 Home Assistant 自定义集成，支持实时查询燃气用量、费用、账户余额及缴费历史，并提供美观的 Lovelace 前端卡片。

## ✨ 功能特性

### 后端集成
- 📊 **实时数据** — 账户余额、日/月/年用气量及费用
- 📈 **历史数据** — 自动拉取近两年月度数据和近12个月每日数据
- 💰 **缴费记录** — 自动获取历史缴费记录
- ⚙️ **可配置** — 支持修改更新间隔和用户令牌
- 🔄 **自动更新** — 默认每2小时自动刷新数据

### 前端卡片
- 🎨 **精美界面** — 渐变背景、圆角卡片、现代设计
- 📅 **日历视图** — 按日显示每日用气量与费用
- 📊 **图表视图** — 近7日/近12月交互式柱状图
- 🏠 **概览视图** — 本月/本年用量费用汇总 + 年度进度条
- 🌙 **暗色主题** — 支持浅色/暗色两种主题
- 💳 **缴费弹窗** — 点击余额查看完整缴费历史

## 📦 安装

### 方式一：HACS 安装（推荐）

1. 在 HACS 中点击右上角 **⋮** → **自定义存储库**
2. 填入本仓库地址，类别选择 **Integration**
3. 搜索 **天伦燃气** 并安装
4. 重启 Home Assistant
5. 前端卡片会自动注册，无需手动添加资源

> [!TIP]
> 安装后集成会自动将前端卡片注册为 Lovelace 资源，无需手动到 `设置 → 仪表盘 → 资源` 中添加。

### 方式二：手动安装

1. 下载最新 Release
2. 将 `custom_components/tianlun_gas/` 整个文件夹复制到你的 HA 配置目录下的 `custom_components/`
3. 重启 Home Assistant

> [!NOTE]
> 手动安装同样会自动注册前端卡片。如果自动注册失败，可手动在 `设置 → 仪表盘 → 资源` 中添加 `/tianlun_gas/gas-info-card-v3.js`，类型选择 **JavaScript 模块**。

## 🔧 配置

### 第一步：获取凭据

需要从天伦燃气微信小程序中抓包获取两个参数：

| 参数 | 说明 |
|------|------|
| `meterUUID` | 燃气表 UUID |
| `userToken` | 用户令牌 |

> [!TIP]
> 使用抓包工具（如 Fiddler、Charles）打开天伦燃气微信小程序的 IoT 用量查询页面，在请求参数中即可找到 `meterUUID` 和 `userToken`。

### 第二步：添加集成

1. 进入 **设置** → **设备与服务** → **添加集成**
2. 搜索 **天伦燃气**
3. 填写 `meterUUID` 和 `userToken`
4. 点击 **提交**

### 第三步：选项配置（可选）

集成安装后，可通过齿轮图标 ⚙️ 修改以下选项：

| 选项 | 说明 | 默认值 |
|------|------|--------|
| 用户令牌 (userToken) | 令牌过期时可随时更新 | 初始配置值 |
| 更新间隔 | 数据刷新间隔（秒），最小300 | 7200（2小时） |

### 第四步：添加卡片

在仪表盘中添加 **手动卡片**，使用以下 YAML 配置：

```yaml
type: custom:gas-info-card
title: 天伦燃气
theme: ""                    # 可选: dark
yearly_target: "2000"        # 年度用气目标 (m³)
entity_balance: sensor.tianlun_gas_account_balance
entity_yearly_volume: sensor.tianlun_gas_yearly_volume
entity_yearly_amount: sensor.tianlun_gas_yearly_amount
entity_monthly_volume: sensor.tianlun_gas_monthly_volume
entity_monthly_amount: sensor.tianlun_gas_monthly_amount
entity_daily_volume: sensor.tianlun_gas_daily_volume
entity_daily_amount: sensor.tianlun_gas_daily_amount
entity_history_data: sensor.tianlun_gas_history_data
```

## 📡 传感器实体

集成安装后会自动创建以下传感器：

| 实体 ID | 名称 | 单位 | 说明 |
|---------|------|------|------|
| `sensor.tianlun_gas_account_balance` | 账户余额 | 元 | 当前余额（属性含缴费记录） |
| `sensor.tianlun_gas_yearly_volume` | 本年用气量 | m³ | 当年累计用气量 |
| `sensor.tianlun_gas_yearly_amount` | 本年燃气费 | 元 | 当年累计费用 |
| `sensor.tianlun_gas_monthly_volume` | 本月用气量 | m³ | 当月累计用气量 |
| `sensor.tianlun_gas_monthly_amount` | 本月燃气费 | 元 | 当月累计费用 |
| `sensor.tianlun_gas_daily_volume` | 今日用气量 | m³ | 今日用气量 |
| `sensor.tianlun_gas_daily_amount` | 今日燃气费 | 元 | 今日燃气费用 |
| `sensor.tianlun_gas_history_data` | 历史数据 | — | 完整日/月历史（不记入数据库） |

## 🗂️ 项目结构

```
custom_components/
└── tianlun_gas/
    ├── __init__.py          # 集成入口 + 数据拉取 + 前端注册
    ├── config_flow.py       # 配置流程（首次配置 + 选项）
    ├── const.py             # 常量定义
    ├── sensor.py            # 传感器实体定义
    ├── manifest.json        # 集成清单
    ├── strings.json         # 国际化字符串
    ├── translations/
    │   └── zh-Hans.json     # 中文翻译
    └── www/
        └── gas-info-card-v3.js  # Lovelace 前端卡片（自动注册）
```

## ❓ 常见问题

<details>
<summary><b>Q: userToken 过期了怎么办？</b></summary>

进入 **设置** → **设备与服务** → **天伦燃气** → 点击齿轮图标 ⚙️ → 更新用户令牌即可，无需删除重新配置。

</details>

<details>
<summary><b>Q: 数据多久更新一次？</b></summary>

默认每2小时更新一次，可在选项中修改（最小300秒）。

</details>

<details>
<summary><b>Q: 为什么今日用气量为0？</b></summary>

部分燃气表的当日数据在次日才上传，卡片已默认显示昨日用气数据。

</details>

<details>
<summary><b>Q: 历史数据会占用数据库空间吗？</b></summary>

不会。历史数据传感器使用了 `_unrecorded_attributes` 机制，不会写入 recorder 数据库。

</details>

<details>
<summary><b>Q: 前端卡片没有自动加载？</b></summary>

手动在 **设置** → **仪表盘** → **资源** 中添加 `/tianlun_gas/gas-info-card-v3.js`，类型选择 **JavaScript 模块**。

</details>

## 📄 License

MIT License

## 🙏 致谢

- [Home Assistant](https://www.home-assistant.io/) 开源智能家居平台
- 天伦燃气提供的数据接口
