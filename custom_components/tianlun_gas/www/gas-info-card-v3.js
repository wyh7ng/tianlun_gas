/**
 * Gas Info Card for Home Assistant
 * 燃气信息卡片 v3.0.0
 * 功能: 余额+缴费历史弹窗、日历视图、交互式图表、动态单价计算
 */

class GasInfoCardV3 extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._currentView = 'overview';
    this._calendarMonth = new Date();
    this._showPaymentModal = false;
    this._lastDataHash = null;
    this._animationPlayed = {};
  }

  set hass(hass) {
    this._hass = hass;
    this._updateCard();
  }

  setConfig(config) {
    if (!config.entity_yearly_volume && !config.entity_monthly_volume) {
      throw new Error('请至少配置一个实体');
    }
    this._config = config;
  }

  _getState(entityId) {
    if (!entityId || !this._hass) return null;
    const entity = this._hass.states[entityId];
    return entity ? entity.state : null;
  }

  _getAttribute(entityId, attr) {
    if (!entityId || !this._hass) return null;
    const entity = this._hass.states[entityId];
    return entity && entity.attributes ? entity.attributes[attr] : null;
  }

  _switchView(view) {
    this._currentView = view;
    this._animationPlayed[view] = false;  // 切换视图时重置动画状态
    this._updateCard();
  }

  _togglePaymentModal() {
    this._showPaymentModal = !this._showPaymentModal;
    this._updateCard();
  }

  _changeCalendarMonth(delta) {
    this._calendarMonth = new Date(this._calendarMonth.getFullYear(), this._calendarMonth.getMonth() + delta, 1);
    this._updateCard();
  }

  // 计算单价 (费用/用量)
  _calcUnitPrice(amount, volume) {
    if (!volume || parseFloat(volume) === 0) return '--';
    return (parseFloat(amount) / parseFloat(volume)).toFixed(2);
  }

  _updateCard() {
    if (!this._hass || !this._config) return;

    const config = this._config;
    const theme = config.theme || '';
    const title = config.title || '天伦燃气';

    // 获取数据
    const balance = this._getState(config.entity_balance) || '--';
    const yearlyVolume = this._getState(config.entity_yearly_volume) || '0';
    const yearlyAmount = this._getState(config.entity_yearly_amount) || '0';
    const monthlyVolume = this._getState(config.entity_monthly_volume) || '0';
    const monthlyAmount = this._getState(config.entity_monthly_amount) || '0';
    const dailyVolume = this._getState(config.entity_daily_volume) || '0';
    const dailyAmount = this._getState(config.entity_daily_amount) || '0';

    // 获取昨日数据
    let yesterdayVolume = '0';
    let yesterdayAmount = '0';

    // 获取历史数据 - 优先从 history_data 传感器获取完整数据
    const historyEntity = config.entity_history_data || 'sensor.tianlun_gas_history_data';
    let dailyHistory = this._getAttribute(historyEntity, 'daily_history') || [];
    let monthlyHistory = this._getAttribute(historyEntity, 'monthly_history') || [];

    // 向后兼容：如果新传感器没有数据，尝试从旧位置获取
    if (dailyHistory.length === 0) {
      dailyHistory = this._getAttribute(config.entity_monthly_volume, 'daily_history') || [];
    }
    if (monthlyHistory.length === 0) {
      monthlyHistory = this._getAttribute(config.entity_yearly_volume, 'monthly_history') || [];
    }


    // 计算单价 - 优先使用今日数据，其次使用前一天，最后使用任意有效数据
    let gasPrice = '--';
    const todayVol = parseFloat(dailyVolume);
    const todayAmt = parseFloat(dailyAmount);

    if (todayVol > 0 && todayAmt > 0) {
      // 使用今日数据
      gasPrice = this._calcUnitPrice(todayAmt, todayVol);
    } else if (dailyHistory.length >= 2) {
      // 使用前一天数据
      const yesterday = dailyHistory[dailyHistory.length - 2];
      if (yesterday && yesterday.volume > 0) {
        gasPrice = this._calcUnitPrice(yesterday.amount, yesterday.volume);
      }
    } else if (dailyHistory.length >= 1) {
      // 使用最后一天有数据的
      for (let i = dailyHistory.length - 1; i >= 0; i--) {
        if (dailyHistory[i].volume > 0) {
          gasPrice = this._calcUnitPrice(dailyHistory[i].amount, dailyHistory[i].volume);
          break;
        }
      }
    }

    // 最后备用：使用本月数据计算
    if (gasPrice === '--') {
      const monthVol = parseFloat(monthlyVolume);
      const monthAmt = parseFloat(monthlyAmount);
      if (monthVol > 0 && monthAmt > 0) {
        gasPrice = this._calcUnitPrice(monthAmt, monthVol);
      }
    }

    // 从历史数据中提取昨日数据
    if (dailyHistory.length > 0) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
      const yesterdayData = dailyHistory.find(d => d.date === yesterdayStr);
      if (yesterdayData) {
        yesterdayVolume = String(yesterdayData.volume || 0);
        yesterdayAmount = String(yesterdayData.amount || 0);
      }
    }

    // 获取缴费记录
    const payRecords = this._getAttribute(config.entity_balance, 'pay_records') || [];
    const payTotal = this._getAttribute(config.entity_balance, 'pay_total') || 0;
    const payCount = this._getAttribute(config.entity_balance, 'pay_count') || 0;

    // 更新时间
    const querytime = this._getAttribute(config.entity_monthly_volume, 'querytime') ||
      this._getAttribute(config.entity_yearly_volume, 'querytime');
    let formattedTime = '--';
    if (querytime) {
      const date = new Date(querytime);
      formattedTime = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }

    // 计算数据哈希，判断是否需要重新渲染
    const dataHash = JSON.stringify({
      balance, monthlyAmount, dailyHistory: dailyHistory.length, monthlyHistory: monthlyHistory.length,
      view: this._currentView, modal: this._showPaymentModal, calMonth: this._calendarMonth.getTime()
    });

    const needFullRender = this._lastDataHash !== dataHash;
    if (!needFullRender) return;

    this._lastDataHash = dataHash;

    // 检查当前视图动画是否已播放
    const shouldAnimate = !this._animationPlayed[this._currentView];
    if (shouldAnimate) {
      this._animationPlayed[this._currentView] = true;
    }

    // 年度进度条
    let progressHtml = '';
    if (config.yearly_target) {
      const target = parseFloat(config.yearly_target);
      const current = parseFloat(yearlyVolume);
      const percentage = Math.min((current / target) * 100, 100);
      progressHtml = `
        <div class="progress-section">
          <div class="progress-label">
            <span>年度用气进度</span>
            <span>${percentage.toFixed(1)}%</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${percentage}%"></div>
          </div>
          <div class="progress-markers">
            <span>0</span>
            <span>目标: ${target} m³</span>
            <span>${target}</span>
          </div>
        </div>
      `;
    }

    // 生成日历 HTML
    const renderCalendar = () => {
      const year = this._calendarMonth.getFullYear();
      const month = this._calendarMonth.getMonth();
      const firstDay = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const today = new Date();

      const usageMap = {};
      dailyHistory.forEach(d => {
        if (d.date) {
          const parts = d.date.split('-');
          const dataYear = parseInt(parts[0], 10);
          const dataMonth = parseInt(parts[1], 10) - 1;
          const day = parseInt(parts[2], 10);
          if (dataYear === year && dataMonth === month) {
            const unitPrice = d.volume > 0 ? (d.amount / d.volume).toFixed(2) : '--';
            usageMap[day] = { volume: d.volume, amount: d.amount, date: d.date, unitPrice };
          }
        }
      });

      const weekDays = ['一', '二', '三', '四', '五', '六', '日'];
      let calendarHtml = `
        <div class="calendar-header">
          <button class="cal-nav" id="cal-prev">&lt;</button>
          <span>${year}年${month + 1}月</span>
          <button class="cal-nav" id="cal-next">&gt;</button>
        </div>
        <div class="calendar-weekdays">
          ${weekDays.map(d => `<div class="weekday">${d}</div>`).join('')}
        </div>
        <div class="calendar-days">
      `;

      // 调整为周一开始 (getDay返回0=周日，需要转换为周一=0)
      const firstDayMon = (firstDay + 6) % 7;
      for (let i = 0; i < firstDayMon; i++) {
        calendarHtml += '<div class="cal-day empty"></div>';
      }

      for (let day = 1; day <= daysInMonth; day++) {
        const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
        const usage = usageMap[day];
        const hasData = usage && usage.volume > 0;

        calendarHtml += `
          <div class="cal-day ${isToday ? 'today' : ''} ${hasData ? 'has-data' : ''}" 
               data-volume="${hasData ? usage.volume : ''}" 
               data-amount="${hasData ? usage.amount : ''}" 
               data-date="${hasData ? usage.date : ''}"
               data-price="${hasData ? usage.unitPrice : ''}">
            <span class="day-num">${day}</span>
            ${hasData ? `<span class="day-usage">${usage.volume}m³</span>` : ''}
          </div>
        `;
      }

      calendarHtml += '</div><div class="calendar-tooltip" id="cal-tooltip"></div>';
      return calendarHtml;
    };

    // 生成交互式图表 (最近7天)
    const renderDailyChart = () => {
      // 以昨天为最后一天
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

      let endIndex = dailyHistory.findIndex(d => d.date === yesterdayStr);
      if (endIndex === -1) endIndex = dailyHistory.length - 1;
      const startIndex = Math.max(0, endIndex - 6);
      const last7Days = dailyHistory.slice(startIndex, endIndex + 1);

      if (last7Days.length === 0) {
        return '<div class="no-data">暂无数据</div>';
      }
      const maxVolume = Math.max(...last7Days.map(d => d.volume || 0), 0.1);
      const yTicks = [0, Math.round(maxVolume / 2), Math.round(maxVolume)];

      let html = `
        <div class="chart-container">
          <div class="chart-y-axis">
            <span class="y-label">${yTicks[2]}</span>
            <span class="y-label">${yTicks[1]}</span>
            <span class="y-label">${yTicks[0]}</span>
            <span class="y-unit">m³</span>
          </div>
          <div class="chart-main">
            <div class="chart-bars">
      `;
      last7Days.forEach((item, index) => {
        const volumeHeight = (item.volume / maxVolume) * 100;
        const day = item.date ? item.date.split('-')[2] : (index + 1);
        const unitPrice = item.volume > 0 ? (item.amount / item.volume).toFixed(2) : '--';
        const animClass = shouldAnimate ? 'animated' : '';
        const delay = shouldAnimate ? index * 100 : 0;
        const heightStyle = shouldAnimate ? `--target-height: ${volumeHeight}%; animation-delay: ${delay}ms;` : `height: ${volumeHeight}%;`;
        html += `
          <div class="chart-bar-wrapper">
            <div class="chart-bar" data-volume="${item.volume}" data-amount="${item.amount}" data-date="${item.date || ''}" data-price="${unitPrice}">
              <div class="bar-fill ${animClass}" style="${heightStyle}"></div>
            </div>
            <div class="bar-label">${day}日</div>
          </div>
        `;
      });
      html += '</div></div><div class="tooltip" id="tooltip"></div></div>';
      return html;
    };

    // 生成交互式图表 (近12个月)
    const renderMonthlyChart = () => {
      const today = new Date();
      const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

      let endIndex = monthlyHistory.findIndex(d => d.date === currentMonthStr);
      if (endIndex === -1) endIndex = monthlyHistory.length - 1;
      const startIndex = Math.max(0, endIndex - 11);
      const last12Months = monthlyHistory.slice(startIndex, endIndex + 1);

      if (last12Months.length === 0) {
        return '<div class="no-data">暂无数据</div>';
      }
      const maxVolume = Math.max(...last12Months.map(d => d.volume || 0), 0.1);
      const yTicks = [0, Math.round(maxVolume / 2), Math.round(maxVolume)];

      let html = `
        <div class="chart-container">
          <div class="chart-y-axis">
            <span class="y-label">${yTicks[2]}</span>
            <span class="y-label">${yTicks[1]}</span>
            <span class="y-label">${yTicks[0]}</span>
            <span class="y-unit">m³</span>
          </div>
          <div class="chart-main">
            <div class="chart-bars monthly">
      `;
      last12Months.forEach((item, index) => {
        const volumeHeight = (item.volume / maxVolume) * 100;
        let label = '';
        if (item.date) {
          const parts = item.date.split('-');
          label = parts[0].slice(2) + '-' + parts[1];
        } else {
          label = (index + 1) + '月';
        }
        const unitPrice = item.volume > 0 ? (item.amount / item.volume).toFixed(2) : '--';
        const animClass = shouldAnimate ? 'animated' : '';
        const delay = shouldAnimate ? index * 80 : 0;
        const heightStyle = shouldAnimate ? `--target-height: ${volumeHeight}%; animation-delay: ${delay}ms;` : `height: ${volumeHeight}%;`;
        html += `
          <div class="chart-bar-wrapper">
            <div class="chart-bar" data-volume="${item.volume}" data-amount="${item.amount}" data-date="${item.date || ''}" data-price="${unitPrice}">
              <div class="bar-fill monthly ${animClass}" style="${heightStyle}"></div>
            </div>
            <div class="bar-label">${label}</div>
          </div>
        `;
      });
      html += '</div></div><div class="tooltip" id="tooltip-monthly"></div></div>';
      return html;
    };

    // 生成缴费历史弹窗
    const paymentModalHtml = this._showPaymentModal ? `
      <div class="modal-overlay" id="modal-overlay">
        <div class="modal-content">
          <div class="modal-header">
            <span>缴费历史</span>
            <button class="modal-close" id="modal-close">×</button>
          </div>
          <div class="modal-summary">
            <div class="summary-item">
              <span class="summary-label">缴费总额</span>
              <span class="summary-value">¥${parseFloat(payTotal).toFixed(2)}</span>
            </div>
            <div class="summary-item">
              <span class="summary-label">缴费次数</span>
              <span class="summary-value">${payCount}</span>
            </div>
          </div>
          <div class="modal-list">
            ${payRecords.length > 0 ? payRecords.map(r => `
              <div class="pay-record">
                <div class="pay-info">
                  <span class="pay-time">${r.time}</span>
                  <span class="pay-method">${r.method}</span>
                </div>
                <span class="pay-amount">¥${parseFloat(r.amount).toFixed(2)}</span>
              </div>
            `).join('') : '<div class="no-data">暂无缴费记录</div>'}
          </div>
        </div>
      </div>
    ` : '';

    // 根据当前视图生成内容
    let viewContent = '';
    if (this._currentView === 'overview') {
      viewContent = `
        <div class="overview-section">
          <div class="stats-container">
            <div class="stat-box">
              <div class="stat-header">📅 本月</div>
              <div class="stat-row">
                <div class="stat-item">
                  <div class="stat-value green">${parseFloat(monthlyVolume).toFixed(2)}<span class="stat-unit">m³</span></div>
                  <div class="stat-label">用量</div>
                </div>
                <div class="stat-item">
                  <div class="stat-value orange">${parseFloat(monthlyAmount).toFixed(2)}<span class="stat-unit">元</span></div>
                  <div class="stat-label">费用</div>
                </div>
              </div>
            </div>
            <div class="stat-box">
              <div class="stat-header">📊 本年</div>
              <div class="stat-row">
                <div class="stat-item">
                  <div class="stat-value green">${parseFloat(yearlyVolume).toFixed(2)}<span class="stat-unit">m³</span></div>
                  <div class="stat-label">用量</div>
                </div>
                <div class="stat-item">
                  <div class="stat-value orange">${parseFloat(yearlyAmount).toFixed(2)}<span class="stat-unit">元</span></div>
                  <div class="stat-label">费用</div>
                </div>
              </div>
            </div>
          </div>
          ${progressHtml}
        </div>
      `;
    } else if (this._currentView === 'calendar') {
      viewContent = `<div class="calendar-section">${renderCalendar()}</div>`;
    } else if (this._currentView === 'daily') {
      viewContent = `
        <div class="chart-section">
          <div class="chart-header">近7日用气量 (鼠标悬停查看详情)</div>
          ${renderDailyChart()}
        </div>
      `;
    } else if (this._currentView === 'monthly') {
      viewContent = `
        <div class="chart-section">
          <div class="chart-header">近12个月用气量 (鼠标悬停查看详情)</div>
          ${renderMonthlyChart()}
        </div>
      `;
    }

    const balanceDisplay = balance !== '--' ? parseFloat(balance).toFixed(2) : '--';

    this.shadowRoot.innerHTML = `
      <style>
        :host { 
          display: block; 
        }
        .gas-card {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          background: linear-gradient(135deg, #fff3e0 0%, #ffe0b2 100%);
          border-radius: 16px;
          padding: 16px;
          color: #333;
          position: relative;
          box-sizing: border-box;
          height: 430px;
          display: flex;
          flex-direction: column;
        }
        .gas-card.dark {
          background: linear-gradient(135deg, #424242 0%, #303030 100%);
          color: #e0e0e0;
        }
        .header { text-align: center; margin-bottom: 8px; }
        .title {
          font-size: 18px; font-weight: 600; color: #ff9800;
          display: flex; align-items: center; justify-content: center; gap: 4px;
        }
        .balance-section {
          display: flex; justify-content: space-between; align-items: flex-start;
          padding: 8px 0; border-bottom: 1px solid rgba(0,0,0,0.1); margin-bottom: 12px;
        }
        .balance-left { display: flex; flex-direction: column; gap: 2px; }
        .info-row { font-size: 13px; color: #333; }
        .info-label { color: #888; }
        .info-value { font-weight: 600; color: #26a69a; }
        .info-value.price { color: #ff5722; }
        .reading-value { font-size: 13px; font-weight: 600; color: #26a69a; }
        .reading-unit { font-size: 13px; color: #888; margin-left: 2px; }
        .balance-right { text-align: right; cursor: pointer; }
        .balance-right:hover { opacity: 0.8; }
        .cost-row { font-size: 13px; color: #333; }
        .cost-label { color: #888; font-size: 12px; }
        .balance-value { font-size: 13px; font-weight: 600; color: #4caf50; }
        .update-time { font-size: 11px; color: #888; margin-top: 4px; }
        
        .tabs { display: flex; gap: 6px; margin-bottom: 12px; margin-top: 8px; flex-wrap: wrap; }
        .tab-btn {
          flex: 1; min-width: 60px; padding: 8px 6px; border: none;
          background: rgba(255,255,255,0.6); border-radius: 8px;
          cursor: pointer; font-size: 12px; font-weight: 500; color: #666;
          transition: all 0.2s;
        }
        .tab-btn:hover { background: rgba(255,255,255,0.9); }
        .tab-btn.active {
          background: linear-gradient(135deg, #ff9800, #ff5722);
          color: white;
        }
        
        .view-content { 
          flex: 1;
          overflow: visible;
        }
        
        .overview-section { padding: 6px; }
        .stats-container { display: flex; gap: 10px; margin-bottom: 12px; margin-top: 20px; }
        .stat-box {
          flex: 1; background: rgba(255,255,255,0.6); border-radius: 12px; padding: 10px;
        }
        .stat-header { font-size: 12px; color: #666; margin-bottom: 8px; font-weight: 500; }
        .stat-row { display: flex; justify-content: space-around; }
        .stat-item { text-align: center; }
        .stat-value { font-size: 16px; font-weight: 600; }
        .stat-value.green { color: #4caf50; }
        .stat-value.orange { color: #ff9800; }
        .stat-unit { font-size: 10px; margin-left: 2px; color: #888; }
        .stat-label { font-size: 10px; color: #888; }
        
        .progress-section { margin-top: 20px; padding-top: 12px; border-top: 1px solid rgba(0,0,0,0.1); }
        .progress-label { display: flex; justify-content: space-between; font-size: 12px; color: #666; margin-bottom: 6px; }
        .progress-bar { height: 16px; background: rgba(0,0,0,0.1); border-radius: 8px; overflow: hidden; }
        .progress-fill {
          height: 100%; background: linear-gradient(90deg, #4caf50, #8bc34a, #ffeb3b, #ff9800, #f44336);
          border-radius: 8px; transition: width 0.5s;
        }
        .progress-markers { display: flex; justify-content: space-between; font-size: 10px; color: #888; margin-top: 4px; }
        
        /* 日历样式 - 紧凑版 */
        .calendar-section { background: rgba(255,255,255,0.6); border-radius: 12px; padding: 6px; position: relative; }
        .calendar-header {
          display: flex; justify-content: space-between; align-items: center;
          margin-bottom: 4px; font-weight: 600; color: #26a69a; font-size: 11px;
        }
        .cal-nav {
          background: none; border: none; font-size: 11px; cursor: pointer;
          color: #26a69a; padding: 2px 6px;
        }
        .calendar-weekdays {
          display: grid; grid-template-columns: repeat(7, 1fr);
          text-align: center; font-size: 8px; color: #26a69a; margin-bottom: 1px;
        }
        .calendar-days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 1px; flex: 1; }
        .cal-day {
          min-height: 28px; display: flex; flex-direction: column;
          align-items: center; justify-content: center; font-size: 10px;
          border-radius: 3px; background: rgba(255,255,255,0.5); padding: 1px;
        }
        .cal-day.empty { background: transparent; }
        .cal-day.today { background: #e0f2f1; border: 1px solid #26a69a; }
        .cal-day.has-data { background: #ffecb3; cursor: pointer; }
        .day-num { font-weight: 500; font-size: 9px; }
        .day-usage { font-size: 6px; color: #26a69a; }
        .calendar-tooltip {
          position: absolute; background: rgba(0,0,0,0.85); color: white;
          padding: 10px 14px; border-radius: 8px; font-size: 12px;
          pointer-events: none; opacity: 0; transition: opacity 0.2s;
          z-index: 100; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        }
        .calendar-tooltip.visible { opacity: 1; }
        
        /* 图表样式 */
        .chart-section { background: rgba(255,255,255,0.6); border-radius: 12px; padding: 12px; }
        .chart-header { font-size: 13px; font-weight: 500; color: #666; margin-bottom: 12px; }
        .chart-container { display: flex; position: relative; }
        .chart-y-axis {
          display: flex; flex-direction: column; justify-content: space-between;
          align-items: flex-end; padding-right: 8px; width: 35px; height: 150px;
        }
        .y-label { font-size: 10px; color: #888; }
        .y-unit { font-size: 10px; color: #26a69a; font-weight: 600; margin-top: 4px; }
        .chart-main { flex: 1; position: relative; }
        .chart-bars { display: flex; align-items: flex-end; height: 150px; gap: 6px; }
        .chart-bars.monthly { gap: 4px; }
        .chart-bar-wrapper { flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; }
        .chart-bar {
          width: 100%; max-width: 30px; background: rgba(0,0,0,0.05);
          border-radius: 4px 4px 0 0; flex: 1; display: flex;
          flex-direction: column; justify-content: flex-end; cursor: pointer;
        }
        .bar-fill {
          width: 100%; background: linear-gradient(180deg, #4caf50, #81c784);
          border-radius: 4px 4px 0 0;
        }
        .bar-fill.animated {
          height: 0;
          animation: growBar 0.6s ease-out forwards;
        }
        @keyframes growBar {
          from { height: 0; }
          to { height: var(--target-height); }
        }
        .bar-fill.monthly { background: linear-gradient(180deg, #42a5f5, #90caf9); }
        .bar-label { font-size: 10px; color: #888; margin-top: 4px; }
        
        .tooltip {
          position: absolute; background: rgba(0,0,0,0.85); color: white;
          padding: 10px 14px; border-radius: 8px; font-size: 12px;
          pointer-events: none; opacity: 0; transition: opacity 0.2s;
          z-index: 100; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        }
        .tooltip.visible { opacity: 1; }
        
        .no-data { text-align: center; color: #888; padding: 30px; }
        
        /* 弹窗样式 */
        .modal-overlay {
          position: fixed; top: 0; left: 0; right: 0; bottom: 0;
          background: rgba(0,0,0,0.5); display: flex;
          align-items: center; justify-content: center; z-index: 1000;
        }
        .modal-content {
          background: white; border-radius: 16px; width: 90%; max-width: 400px;
          max-height: 80vh; overflow: hidden; display: flex; flex-direction: column;
        }
        .modal-header {
          display: flex; justify-content: space-between; align-items: center;
          padding: 16px; border-bottom: 1px solid #eee; font-weight: 600;
        }
        .modal-close {
          background: none; border: none; font-size: 24px; cursor: pointer; color: #888;
        }
        .modal-summary {
          display: flex; justify-content: space-around; padding: 16px; background: #f5f5f5;
        }
        .summary-item { text-align: center; }
        .summary-label { font-size: 12px; color: #888; display: block; }
        .summary-value { font-size: 20px; font-weight: 600; color: #333; }
        .modal-list { overflow-y: auto; max-height: 400px; }
        .pay-record {
          display: flex; justify-content: space-between; align-items: center;
          padding: 12px 16px; border-bottom: 1px solid #f0f0f0;
        }
        .pay-info { display: flex; flex-direction: column; }
        .pay-time { font-size: 13px; color: #333; }
        .pay-method { font-size: 11px; color: #888; }
        .pay-amount { font-size: 16px; font-weight: 600; color: #7c4dff; }
      </style>

      <div class="gas-card ${theme}">
        <div class="header">
          <div class="title">🔥 ${title}</div>
        </div>

        <div class="balance-section">
          <div class="balance-left">
            <div class="info-row"><span class="info-label">昨日用气: </span><span class="info-value">${parseFloat(yesterdayVolume).toFixed(2)} m³</span></div>
            <div class="info-row"><span class="info-label">费用: </span><span class="info-value price">¥${parseFloat(yesterdayAmount).toFixed(2)}</span></div>
            <div class="info-row"><span class="info-label">单价: </span><span class="info-value price">${gasPrice} 元/m³</span></div>
          </div>
          <div class="balance-right" id="balance-click">
            <div class="cost-row"><span class="cost-label">余额: </span><span class="cost-value" style="color: ${parseFloat(balance) < 200 ? '#f44336' : '#4caf50'}">¥${balanceDisplay}</span></div>
            <div class="update-time">更新: ${formattedTime}</div>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn ${this._currentView === 'overview' ? 'active' : ''}" id="tab-overview">概览</button>
          <button class="tab-btn ${this._currentView === 'daily' ? 'active' : ''}" id="tab-daily">日用气</button>
          <button class="tab-btn ${this._currentView === 'monthly' ? 'active' : ''}" id="tab-monthly">月用气</button>
          <button class="tab-btn ${this._currentView === 'calendar' ? 'active' : ''}" id="tab-calendar">日历</button>
        </div>

        <div class="view-content">${viewContent}</div>
        
        ${paymentModalHtml}
      </div>
    `;

    // 绑定事件
    this.shadowRoot.getElementById('tab-overview')?.addEventListener('click', () => this._switchView('overview'));
    this.shadowRoot.getElementById('tab-calendar')?.addEventListener('click', () => this._switchView('calendar'));
    this.shadowRoot.getElementById('tab-daily')?.addEventListener('click', () => this._switchView('daily'));
    this.shadowRoot.getElementById('tab-monthly')?.addEventListener('click', () => this._switchView('monthly'));
    this.shadowRoot.getElementById('balance-click')?.addEventListener('click', () => this._togglePaymentModal());
    this.shadowRoot.getElementById('modal-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-overlay') this._togglePaymentModal();
    });
    this.shadowRoot.getElementById('modal-close')?.addEventListener('click', () => this._togglePaymentModal());
    this.shadowRoot.getElementById('cal-prev')?.addEventListener('click', () => this._changeCalendarMonth(-1));
    this.shadowRoot.getElementById('cal-next')?.addEventListener('click', () => this._changeCalendarMonth(1));

    // 绑定悬停事件
    this._setupCalendarTooltips();
    this._setupChartTooltips();
  }

  _setupCalendarTooltips() {
    const calDays = this.shadowRoot.querySelectorAll('.cal-day.has-data');
    const calTooltip = this.shadowRoot.getElementById('cal-tooltip');
    const calSection = this.shadowRoot.querySelector('.calendar-section');

    if (!calTooltip || !calSection) return;

    calDays.forEach(day => {
      day.addEventListener('mouseenter', (e) => {
        const volume = day.dataset.volume;
        const amount = day.dataset.amount;
        const date = day.dataset.date;
        const price = day.dataset.price;

        if (!volume) return;

        calTooltip.innerHTML = `
          <div><strong>${date}</strong></div>
          <div>🔥 用气量: ${volume} m³</div>
          <div>💰 费用: ¥${parseFloat(amount).toFixed(2)}</div>
          <div>📊 单价: ${price} 元/m³</div>
        `;
        calTooltip.classList.add('visible');

        const rect = day.getBoundingClientRect();
        const containerRect = calSection.getBoundingClientRect();
        const left = rect.left - containerRect.left + rect.width / 2;
        const top = rect.bottom - containerRect.top + 8;
        calTooltip.style.left = `${left}px`;
        calTooltip.style.top = `${top}px`;
        calTooltip.style.transform = 'translateX(-50%)';
      });

      day.addEventListener('mouseleave', () => {
        calTooltip.classList.remove('visible');
      });
    });
  }

  _setupChartTooltips() {
    const chartBars = this.shadowRoot.querySelectorAll('.chart-bar');
    const tooltip = this.shadowRoot.getElementById('tooltip') || this.shadowRoot.getElementById('tooltip-monthly');

    if (!tooltip) return;

    chartBars.forEach(bar => {
      bar.addEventListener('mouseenter', (e) => {
        const volume = bar.dataset.volume;
        const amount = bar.dataset.amount;
        const date = bar.dataset.date;
        const price = bar.dataset.price;

        tooltip.innerHTML = `
          <div><strong>${date}</strong></div>
          <div>🔥 用气量: ${volume} m³</div>
          <div>💰 费用: ¥${parseFloat(amount).toFixed(2)}</div>
          <div>📊 单价: ${price} 元/m³</div>
        `;
        tooltip.classList.add('visible');

        const rect = bar.getBoundingClientRect();
        const containerRect = bar.closest('.chart-container').getBoundingClientRect();
        tooltip.style.left = `${rect.left - containerRect.left + rect.width / 2}px`;
        tooltip.style.top = `${rect.top - containerRect.top - 80}px`;
        tooltip.style.transform = 'translateX(-50%)';
      });

      bar.addEventListener('mouseleave', () => {
        tooltip.classList.remove('visible');
      });
    });
  }

  getCardSize() {
    return 8;
  }

  static getConfigElement() {
    return document.createElement('gas-info-card-editor');
  }

  static getStubConfig() {
    return {
      title: "天伦燃气",
      theme: "",
      yearly_target: "2000",
      entity_balance: "sensor.tianlun_gas_account_balance",
      entity_yearly_volume: "sensor.tianlun_gas_yearly_volume",
      entity_yearly_amount: "sensor.tianlun_gas_yearly_amount",
      entity_monthly_volume: "sensor.tianlun_gas_monthly_volume",
      entity_monthly_amount: "sensor.tianlun_gas_monthly_amount",
      entity_daily_volume: "sensor.tianlun_gas_daily_volume",
      entity_daily_amount: "sensor.tianlun_gas_daily_amount"
    };
  }
}

// 配置编辑器
class GasInfoCardEditorV3 extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  set hass(hass) { this._hass = hass; }

  setConfig(config) {
    this._config = config;
    this._render();
  }

  _render() {
    this.shadowRoot.innerHTML = `
      <style>
        .form-group { margin-bottom: 12px; }
        label { display: block; margin-bottom: 4px; font-weight: 500; }
        input, select { width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px; box-sizing: border-box; }
        .section-title { font-weight: 600; margin: 16px 0 8px 0; padding-bottom: 4px; border-bottom: 1px solid #eee; }
      </style>
      
      <div class="form-group">
        <label>卡片标题</label>
        <input type="text" id="title" value="${this._config.title || '天伦燃气'}">
      </div>
      <div class="form-group">
        <label>主题</label>
        <select id="theme">
          <option value="" ${!this._config.theme ? 'selected' : ''}>默认</option>
          <option value="dark" ${this._config.theme === 'dark' ? 'selected' : ''}>暗色</option>
        </select>
      </div>
      <div class="form-group">
        <label>年度目标用量 (m³)</label>
        <input type="text" id="yearly_target" value="${this._config.yearly_target || ''}">
      </div>
      <div class="section-title">传感器实体</div>
      <div class="form-group"><label>账户余额</label><input type="text" id="entity_balance" value="${this._config.entity_balance || ''}"></div>
      <div class="form-group"><label>本年用气量</label><input type="text" id="entity_yearly_volume" value="${this._config.entity_yearly_volume || ''}"></div>
      <div class="form-group"><label>本年燃气费</label><input type="text" id="entity_yearly_amount" value="${this._config.entity_yearly_amount || ''}"></div>
      <div class="form-group"><label>本月用气量</label><input type="text" id="entity_monthly_volume" value="${this._config.entity_monthly_volume || ''}"></div>
      <div class="form-group"><label>本月燃气费</label><input type="text" id="entity_monthly_amount" value="${this._config.entity_monthly_amount || ''}"></div>
      <div class="form-group"><label>今日用气量</label><input type="text" id="entity_daily_volume" value="${this._config.entity_daily_volume || ''}"></div>
      <div class="form-group"><label>今日燃气费</label><input type="text" id="entity_daily_amount" value="${this._config.entity_daily_amount || ''}"></div>
    `;

    this.shadowRoot.querySelectorAll('input, select').forEach(input => {
      input.addEventListener('change', (e) => {
        const newConfig = { ...this._config };
        newConfig[e.target.id] = e.target.value;
        this._config = newConfig;
        this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: this._config }, bubbles: true, composed: true }));
      });
    });
  }
}

customElements.define('gas-info-card', GasInfoCardV3);
customElements.define('gas-info-card-editor', GasInfoCardEditorV3);

window.customCards = window.customCards || [];
window.customCards.push({ type: 'gas-info-card', name: '燃气信息卡片 V3', description: '天伦燃气信息卡片 v3.0', preview: true });

console.info('%c GAS-INFO-CARD %c v3.0.0 ', 'color: white; background: #ff9800; font-weight: bold;', 'color: #ff9800; background: white; font-weight: bold;');
