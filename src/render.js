/* ============================================================
   逆马交易所 · 视图渲染
   ============================================================ */
'use strict';

let autoTimer = null;
const WATCH_TIPS = [
  '先定止损，再定仓位。活着，才有下一笔交易。',
  '红涨绿跌：红柱是上涨，绿柱是下跌。',
  '传闻第二天可能被证实，也可能被辟谣。',
  '借款到期会先取储蓄，再卖股票、平期货。',
  '保证金不是手续费，它仍然属于你的资产。',
  '强平价会随加仓均价变化，不要只看开仓价。',
  '分散不是保守，是承认自己无法预测每一次波动。',
  '空仓也是一种仓位，现金也是一种选择。'
];

function toneWord(tone) {
  return tone === 'up' ? '偏多' : tone === 'down' ? '偏空' : '中性';
}

function marketExposurePct() {
  const assets = totalAssets();
  if (assets <= 0) return 0;
  return (stocksMarketValue() + futuresMarginTotal()) / assets;
}

function renderAll() {
  if (!state) return;
  ensureUi(state);
  renderHeader();
  renderNavigation();
  renderTicker();
  renderMarket();
  renderPortfolio();
  renderFinance();
  renderNews();
  updateAutoButton();
  requestAnimationFrame(() => { requestAnimationFrame(redrawCurrentCharts); });
}

/* ---------- 顶栏 / 导航 / 行情条 ---------- */
function renderHeader() {
  const nw = netWorth();
  const pnl = nw - state.startCash;
  const pnlPct = state.startCash ? pnl / state.startCash : 0;
  const debt = totalDebt();
  const status = creditStatus();

  $('#hNet').textContent = fmtMoney(nw, 2);
  $('#hNet').title = `净资产 ${fmtMoney(nw, 2)}`;
  if (nw >= state.target) $('#hNetSub').textContent = '千万目标已达成 · 可继续交易';
  else if (nw < 0) $('#hNetSub').textContent = '净资产为负 · 游戏结束';
  else $('#hNetSub').textContent = `目标 ${fmtMoney(state.target, 0)} · 完成 ${((Math.max(0, nw) / state.target) * 100).toFixed(1)}%`;

  $('#hCash').textContent = fmtMoney(state.cash, 2);
  $('#hCash').title = `可用现金 ${fmtMoney(state.cash, 2)}`;
  $('#hCashSub').textContent = `储蓄 ${fmtMoney(state.bank, 2)}`;
  $('#hPnl').textContent = fmtPct(pnlPct);
  $('#hPnl').className = `num ${toneOf(pnl)}`;
  $('#hPnlAbs').textContent = fmtSignedMoney(pnl, 2);
  $('#hDebt').textContent = fmtMoney(debt, 2);
  $('#hDebt').title = `负债合计 ${fmtMoney(debt, 2)}`;
  $('#hDebtSub').textContent = debt <= 0 ? '目前无负债' : `信用状态：${status.label}`;
  $('#hDebtSub').className = debt > 0 && status.key !== 'healthy' ? 'up' : '';
  $('#hDay').textContent = String(state.day).padStart(2, '0');

  $('#btnNext').disabled = !!state.ended;
  $('#btnAuto').disabled = !!state.ended;
}

function renderNavigation() {
  const view = state.ui.view;
  $$('.rail-btn').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $$('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
}

function renderTicker() {
  const prev = state.indexHistory[state.indexHistory.length - 2] ?? 1000;
  const change = prev ? state.index / prev - 1 : 0;
  $('#tickerIndex').textContent = fmtNum(state.index, 2);
  $('#tickerIndexChg').textContent = fmtPct(change);
  $('#tickerIndexChg').className = `num ${toneOf(change)}`;

  const buildSet = hidden => {
    const items = [];
    const append = (asset, type) => {
      const move = latestMove(asset);
      const digits = priceDigits(type, asset);
      items.push(`<button type="button" class="ticker-item" data-select-asset="${type}:${asset.id}" ${hidden ? 'tabindex="-1"' : ''}><span class="ticker-name">${escapeHtml(asset.name)}</span><span class="ticker-price">${fmtNum(asset.price, digits)}</span><span class="ticker-chg ${toneOf(move)}">${fmtPct(move)}</span></button>`);
    };
    state.stocks.forEach(asset => append(asset, 'stock'));
    state.futures.forEach(asset => append(asset, 'future'));
    return `<div class="ticker-set" ${hidden ? 'aria-hidden="true"' : ''}>${items.join('')}</div>`;
  };
  $('#tickerTrack').innerHTML = buildSet(false) + buildSet(true);
}

/* ---------- 行情与交易 ---------- */
function renderMarket() {
  const market = state.ui.market;
  const asset = selectedAsset();
  const list = market === 'stock' ? state.stocks : state.futures;
  const digits = priceDigits(market, asset);

  $$('#marketSwitch button').forEach(button => {
    const active = button.dataset.market === market;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $('#marketSwitch button[data-market="stock"] span').textContent = String(state.stocks.length);
  $('#marketSwitch button[data-market="future"] span').textContent = String(state.futures.length);

  $('#watchList').innerHTML = list.map(item => {
    const move = latestMove(item);
    const selected = item.id === asset.id;
    const d = priceDigits(market, item);
    const recent = item.candles.slice(-26).map(candle => candle.close);
    return `<button type="button" class="quote-row ${selected ? 'selected' : ''}" data-select-asset="${market}:${item.id}" aria-pressed="${selected}" style="--accent:${item.color};--accent-soft:${hexToRgba(item.color, 0.12)};--accent-line:${hexToRgba(item.color, 0.30)}">
      <span class="quote-glyph">${escapeHtml(item.glyph)}</span>
      <span class="quote-main"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.code)} · ${escapeHtml(item.sector)}</small></span>
      <span class="quote-spark ${move < 0 ? 'down' : ''}">${sparkSvg(recent, move >= 0)}</span>
      <span class="quote-num"><b>${fmtNum(item.price, d)}</b><small class="${toneOf(move)}">${fmtPct(move)}</small></span>
    </button>`;
  }).join('');
  $('#watchNote').textContent = market === 'stock'
    ? '股票 · 100 股/手 · 当日可买卖'
    : '期货 · 保证金交易 · 双向可做空';
  const tipIndex = (state.day + (market === 'future' ? 3 : 0)) % WATCH_TIPS.length;
  $('#watchTip').innerHTML = `<span>交易备忘</span><p>${WATCH_TIPS[tipIndex]}</p>`;

  const move = latestMove(asset);
  const delta = asset.price - previousCandle(asset).close;
  const glyph = $('#chartGlyph');
  glyph.textContent = asset.glyph;
  glyph.style.setProperty('--accent', asset.color);
  glyph.style.setProperty('--accent-soft', hexToRgba(asset.color, 0.12));
  glyph.style.setProperty('--accent-line', hexToRgba(asset.color, 0.30));
  $('#chartName').textContent = asset.name;
  $('#chartCode').textContent = asset.code;
  $('#chartSubtitle').textContent = market === 'stock'
    ? `${asset.sector} · ${asset.theme} · 100 股/手`
    : `${asset.sector} · ${asset.theme} · ${asset.unit}`;
  $('#chartPrice').textContent = fmtNum(asset.price, digits);
  $('#chartChange').className = `quote-change num ${toneOf(move)}`;
  $('#chartChange').textContent = `${fmtPct(move)}  ${delta >= 0 ? '+' : '−'}${fmtNum(Math.abs(delta), digits)}`;

  $$('#rangeSwitch button').forEach(button => {
    const active = button.dataset.range === state.ui.range;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const last = latestCandle(asset);
  const prev = previousCandle(asset);
  const amplitude = prev.close ? Math.abs(last.high - last.low) / prev.close : 0;
  const stat = (label, value, cls = '') => `<div class="chart-stat"><span>${label}</span><b class="${cls}">${value}</b></div>`;
  let statsHtml = [
    stat('今开', fmtNum(last.open, digits)),
    stat('最高', fmtNum(last.high, digits)),
    stat('最低', fmtNum(last.low, digits)),
    stat('成交量', fmtCompact(last.volume)),
    stat('振幅', `${(amplitude * 100).toFixed(2)}%`)
  ].join('');
  if (market === 'future') statsHtml += stat('保证金 / 手', fmtMoney(marginPerLot(asset), 0));
  $('#chartStats').innerHTML = statsHtml;

  const related = state.news.find(item => item.assetType === market && item.assetId === asset.id);
  if (related) {
    const tone = toneOf(related.impact);
    $('#relatedNews').innerHTML = `<span class="rel-label">情报</span><button type="button" data-view="news" title="${escapeHtml(related.title)}">${escapeHtml(related.title)}</button><span class="wire-impact ${tone}">${related.impact === 0 ? '—' : fmtPct(related.impact)}</span>`;
  } else {
    $('#relatedNews').innerHTML = '<span class="rel-label">情报</span><span>暂无该标的的独立快讯，短线主要由市场环境驱动。</span>';
  }

  $('#ticketMode').textContent = market === 'stock' ? '股票 · T+0' : '期货 · 保证金';
  renderTicket();
  renderMarketNews();
  renderPulse();
  bindPriceChartEventsOnce();
}

function renderMarketNews() {
  const items = state.news.slice(0, 4);
  if (!items.length) {
    $('#marketNews').innerHTML = '<div class="empty-wire">市场暂时风平浪静。推进交易日，等待新的消息。</div>';
    return;
  }
  const rows = items.map(item => {
    const clickable = !!(item.assetType && item.assetId);
    const tag = clickable ? ` data-select-asset="${item.assetType}:${item.assetId}"` : '';
    const tagName = clickable ? 'button' : 'div';
    const attribute = clickable ? ' type="button"' : '';
    return `<${tagName}${attribute} class="wire-item"${tag}>
      <span class="wire-time">D${String(item.day).padStart(2, '0')}</span>
      <span class="wire-body"><span class="wire-title"><span class="wire-tag">${escapeHtml(item.tag)}</span>${escapeHtml(item.title)}</span></span>
      <span class="wire-impact ${toneOf(item.impact)}">${item.impact === 0 ? '—' : fmtPct(item.impact)}</span>
    </${tagName}>`;
  }).join('');
  $('#marketNews').innerHTML = rows;
}

function renderPulse() {
  const regime = REGIMES[state.macro.id];
  const breadth = marketBreadth();
  const prevIndex = state.indexHistory[state.indexHistory.length - 2] ?? state.index;
  const indexChange = prevIndex ? state.index / prevIndex - 1 : 0;
  const pulse = $('#pulseRegime');
  pulse.className = `macro-pill tone-${regime.tone}`;
  pulse.textContent = `${regime.name} · ${regime.label}`;
  const total = state.stocks.length;
  const upW = (breadth.up / total) * 100;
  const flatW = (breadth.flat / total) * 100;
  const downW = (breadth.down / total) * 100;
  $('#pulseBody').innerHTML = `
    <p class="pulse-desc">${escapeHtml(regime.desc)}</p>
    <div class="breadth-bar" aria-hidden="true">
      ${upW > 0 ? `<i class="b-up" style="width:${upW}%"></i>` : ''}
      ${flatW > 0 ? `<i class="b-flat" style="width:${flatW}%"></i>` : ''}
      ${downW > 0 ? `<i class="b-down" style="width:${downW}%"></i>` : ''}
    </div>
    <div class="breadth-labels"><span>上涨 <b class="up">${breadth.up}</b></span><span>平盘 <b>${breadth.flat}</b></span><span>下跌 <b class="down">${breadth.down}</b></span></div>
    <div class="pulse-metrics">
      <div class="pulse-metric"><span>全指今日</span><b class="${toneOf(indexChange)}">${fmtPct(indexChange)}</b></div>
      <div class="pulse-metric"><span>阶段已持续</span><b>${state.macro.age} 个交易日</b></div>
      <div class="pulse-metric"><span>股票平均涨跌</span><b class="${toneOf(breadth.avg)}">${fmtPct(breadth.avg)}</b></div>
      <div class="pulse-metric"><span>你的持仓暴露</span><b>${(marketExposurePct() * 100).toFixed(1)}%</b></div>
    </div>`;
}

function stockHoldingCard(stock) {
  const avgCost = stock.qty > 0 ? stock.cost / stock.qty : 0;
  const pnl = round2(stock.qty * stock.price - stock.cost);
  const pnlPct = stock.cost > 0 ? pnl / stock.cost : 0;
  return `<div class="position-card">
    <div class="position-head"><span class="side-tag long">股票持仓</span><span class="pos-pnl ${toneOf(pnl)}">${fmtSignedMoney(pnl)}</span></div>
    <div class="position-grid">
      <div><span>持仓 / 可卖</span><b>${fmtNum(stock.qty, 0)} 股</b></div>
      <div><span>平均成本</span><b>${fmtMoney(avgCost)}</b></div>
      <div><span>持仓市值</span><b>${fmtMoney(stock.qty * stock.price)}</b></div>
      <div><span>浮动收益率</span><b class="${toneOf(pnl)}">${fmtPct(pnlPct)}</b></div>
    </div>
  </div>`;
}

function futurePositionCard(future, side, position) {
  const pnl = futurePnl(future, side, position);
  const liq = liquidationPrice(future, side, position.avgPrice);
  const roe = position.margin > 0 ? pnl / position.margin : 0;
  return `<div class="position-card">
    <div class="position-head"><span class="side-tag ${side}">${side === 'long' ? '多头' : '空头'} ${position.qty} 手</span><span class="pos-pnl ${toneOf(pnl)}">${fmtSignedMoney(pnl)}</span></div>
    <div class="position-grid">
      <div><span>开仓均价</span><b>${fmtNum(position.avgPrice, future.digits)}</b></div>
      <div><span>强平参考价</span><b>${fmtNum(liq, future.digits)}</b></div>
      <div><span>占用保证金</span><b>${fmtMoney(position.margin)}</b></div>
      <div><span>保证金收益率</span><b class="${toneOf(pnl)}">${fmtPct(roe)}</b></div>
    </div>
    <div class="position-actions">
      <button type="button" class="mini-btn close-${side}" data-close-future="${side}" data-close-mode="ticket">按手数平仓</button>
      <button type="button" class="mini-btn close-${side}" data-close-future="${side}" data-close-mode="all">全部平仓</button>
    </div>
  </div>`;
}

function renderTicket() {
  const market = state.ui.market;
  const asset = selectedAsset();
  const ended = !!state.ended;
  let html = '';

  if (market === 'stock') {
    const side = state.ui.stockSide;
    const maxBuy = maxBuyStock(asset);
    const quickButtons = side === 'buy'
      ? `<button type="button" class="quick-btn" data-stock-qty="quarter">1/4 仓</button><button type="button" class="quick-btn" data-stock-qty="half">半仓</button><button type="button" class="quick-btn" data-stock-qty="max">最大可买</button>`
      : `<button type="button" class="quick-btn" data-stock-qty="quarter">1/4 持仓</button><button type="button" class="quick-btn" data-stock-qty="half">半仓</button><button type="button" class="quick-btn" data-stock-qty="holding">全部持仓</button>`;
    const feeNote = asset.stamp ? '佣金万 2.5 + 印花税万 5' : '佣金万 2.5 · ETF 免印花税';
    const positions = asset.qty > 0
      ? stockHoldingCard(asset)
      : `<div class="empty-mini">还没有持有 ${escapeHtml(asset.name)}。<br>先想好退出条件，再按下买入。</div>`;
    html = `<div class="ticket-body">
      <div class="ticket-form">
        <div class="ticket-tabs" role="tablist" aria-label="买卖方向">
          <button type="button" role="tab" class="buy ${side === 'buy' ? 'active' : ''}" data-stock-side="buy" aria-selected="${side === 'buy'}">买入</button>
          <button type="button" role="tab" class="sell ${side === 'sell' ? 'active' : ''}" data-stock-side="sell" aria-selected="${side === 'sell'}">卖出</button>
        </div>
        <div class="ticket-meta"><span>现价 <b>${fmtNum(asset.price, 2)}</b></span><span>可用资金 <b>${fmtMoney(state.cash, 0)}</b></span></div>
        <div class="ticket-label-row"><span>数量 <small>100 股 / 手</small></span><span>${side === 'buy' ? `最多可买 ${fmtNum(maxBuy, 0)} 股` : `当前可卖 ${fmtNum(asset.qty, 0)} 股`}</span></div>
        <div class="qty-stepper">
          <button type="button" class="step-btn" data-stock-step="-100" aria-label="减少 100 股">−</button>
          <input id="stockQtyInput" class="qty-input" type="number" inputmode="numeric" min="0" step="100" value="${escapeHtml(state.ui.stockQty)}" aria-label="股票交易数量">
          <button type="button" class="step-btn" data-stock-step="100" aria-label="增加 100 股">+</button>
        </div>
        <div class="quick-row cols-3">${quickButtons}</div>
        <div class="ticket-breakdown">
          <div class="breakdown-row"><span>成交金额</span><dd id="ticketAmount">—</dd></div>
          <div class="breakdown-row"><span>预估费用 <small>${feeNote}</small></span><dd id="ticketFee">—</dd></div>
          <div class="breakdown-row total"><span id="ticketTotalLabel">预计支出</span><dd id="ticketTotal">—</dd></div>
        </div>
        <div class="ticket-warning" id="ticketWarning"></div>
        <button type="button" class="trade-submit ${side}" id="ticketSubmit">—</button>
      </div>
      <div class="ticket-positions">
        <div class="positions-title"><span>当前持仓</span><b>${asset.qty > 0 ? `${fmtNum(asset.qty, 0)} 股` : '未持有'}</b></div>
        ${positions}
      </div>
    </div>`;
  } else {
    const side = state.ui.futureSide;
    const contract = side === 'long' ? '做多 · 看涨' : '做空 · 看跌';
    const liq = liquidationPrice(asset, side, asset.price);
    const maxOpen = maxOpenContracts(asset);
    let cards = '';
    for (const posSide of ['long', 'short']) {
      const position = asset.positions[posSide];
      if (position) cards += futurePositionCard(asset, posSide, position);
    }
    if (!cards) cards = '<div class="empty-mini">当前没有该合约的持仓。<br>保证金交易自带杠杆，先看强平价，再决定手数。</div>';
    html = `<div class="ticket-body">
      <div class="ticket-form">
        <div class="ticket-tabs" role="tablist" aria-label="期货方向">
          <button type="button" role="tab" class="long ${side === 'long' ? 'active' : ''}" data-future-side="long" aria-selected="${side === 'long'}">做多</button>
          <button type="button" role="tab" class="short ${side === 'short' ? 'active' : ''}" data-future-side="short" aria-selected="${side === 'short'}">做空</button>
        </div>
        <div class="ticket-meta"><span>现价 <b>${fmtNum(asset.price, asset.digits)}</b></span><span>可用现金 <b>${fmtMoney(state.cash, 0)}</b></span></div>
        <div class="ticket-note">${contract} · 保证金率 <b>${(asset.marginRate * 100).toFixed(0)}%</b> · 约 <b>${(1 / asset.marginRate).toFixed(1)}x</b> 杠杆<br>合约乘数 <b>${fmtNum(asset.multiplier, 0)}</b>${escapeHtml(asset.unit)} / 手 · 手续费 <b>${fmtMoney(asset.fee, 0)}</b> / 手</div>
        <div class="ticket-label-row"><span>开仓手数 <small>1 手 = ${asset.multiplier} 单位</small></span><span>最多可开 ${fmtNum(maxOpen, 0)} 手</span></div>
        <div class="qty-stepper">
          <button type="button" class="step-btn" data-future-step="-1" aria-label="减少 1 手">−</button>
          <input id="futureQtyInput" class="qty-input" type="number" inputmode="numeric" min="0" step="1" value="${escapeHtml(state.ui.futureQty)}" aria-label="期货开仓手数">
          <button type="button" class="step-btn" data-future-step="1" aria-label="增加 1 手">+</button>
        </div>
        <div class="quick-row cols-3">
          <button type="button" class="quick-btn" data-future-qty="1">1 手</button>
          <button type="button" class="quick-btn" data-future-qty="3">3 手</button>
          <button type="button" class="quick-btn" data-future-qty="max">最大可开</button>
        </div>
        <div class="ticket-breakdown">
          <div class="breakdown-row"><span>每手保证金</span><dd>${fmtMoney(marginPerLot(asset), 2)}</dd></div>
          <div class="breakdown-row"><span>预估保证金</span><dd id="ticketMargin">—</dd></div>
          <div class="breakdown-row"><span>开仓手续费</span><dd id="ticketFee">—</dd></div>
          <div class="breakdown-row total"><span>预计占用资金</span><dd id="ticketTotal">—</dd></div>
        </div>
        <div class="ticket-warning" id="ticketWarning"></div>
        <button type="button" class="trade-submit ${side}" id="ticketSubmit">—</button>
      </div>
      <div class="ticket-positions">
        <div class="positions-title"><span>该合约持仓</span><b>新仓强平参考 ${fmtNum(liq, asset.digits)}</b></div>
        ${cards}
      </div>
    </div>`;
  }

  $('#tradeTicket').innerHTML = html;
  if (ended) {
    const submit = $('#ticketSubmit');
    if (submit) submit.disabled = true;
  }
  updateTicketPreview();
}

function updateTicketPreview() {
  const submit = $('#ticketSubmit');
  if (!submit) return;
  const asset = selectedAsset();
  const warning = $('#ticketWarning');
  let invalid = null;

  if (state.ui.market === 'stock') {
    const side = state.ui.stockSide;
    const input = $('#stockQtyInput');
    const raw = input ? input.value.trim() : state.ui.stockQty;
    const qty = Number(raw);
    const isNumber = raw !== '' && Number.isFinite(qty) && qty > 0;
    const isInteger = isNumber && Number.isInteger(qty);
    const lotOk = isInteger && qty % 100 === 0;
    const amount = isNumber ? round2(asset.price * qty) : 0;
    const fees = isNumber ? stockFeeParts(asset, side, amount).total : 0;
    const total = side === 'buy' ? round2(amount + fees) : round2(amount - fees);
    const amountEl = $('#ticketAmount');
    const feeEl = $('#ticketFee');
    const totalEl = $('#ticketTotal');
    if (amountEl) amountEl.textContent = isNumber ? fmtMoney(amount) : '—';
    if (feeEl) feeEl.textContent = isNumber ? fmtMoney(fees) : '—';
    if (totalEl) totalEl.textContent = isNumber ? fmtMoney(total) : '—';
    const labelEl = $('#ticketTotalLabel');
    if (labelEl) labelEl.textContent = side === 'buy' ? '预计支出' : '预计到账';
    if (state.ended) invalid = '本局已结束，请重新开始。';
    else if (!isNumber) invalid = '请输入大于 0 的交易数量。';
    else if (!isInteger) invalid = '股票数量必须是整数。';
    else if (!lotOk) invalid = '股票数量必须是 100 股的整数倍。';
    else if (side === 'buy' && total > state.cash + 0.00001) invalid = `可用资金不足，还差 ${fmtMoney(total - state.cash)}。`;
    else if (side === 'sell' && qty > asset.qty) invalid = `可卖持仓不足，当前持有 ${fmtNum(asset.qty, 0)} 股。`;
    if (warning) warning.textContent = invalid || '';
    submit.disabled = !!invalid;
    submit.className = `trade-submit ${side}`;
    submit.textContent = state.ended ? '本局已结束' : `${side === 'buy' ? '确认买入' : '确认卖出'} ${isInteger ? fmtNum(qty, 0) : '—'} 股`;
  } else {
    const side = state.ui.futureSide;
    const input = $('#futureQtyInput');
    const raw = input ? input.value.trim() : state.ui.futureQty;
    const qty = Number(raw);
    const isNumber = raw !== '' && Number.isFinite(qty) && qty > 0;
    const isInteger = isNumber && Number.isInteger(qty);
    const margin = marginPerLot(asset);
    const marginTotal = isInteger ? round2(margin * qty) : 0;
    const fee = isInteger ? round2(asset.fee * qty) : 0;
    const total = round2(marginTotal + fee);
    const marginEl = $('#ticketMargin');
    const feeEl = $('#ticketFee');
    const totalEl = $('#ticketTotal');
    if (marginEl) marginEl.textContent = isInteger ? fmtMoney(marginTotal) : '—';
    if (feeEl) feeEl.textContent = isInteger ? fmtMoney(fee) : '—';
    if (totalEl) totalEl.textContent = isInteger ? fmtMoney(total) : '—';
    if (state.ended) invalid = '本局已结束，请重新开始。';
    else if (!isNumber) invalid = '请输入大于 0 的开仓手数。';
    else if (!isInteger) invalid = '开仓手数必须是整数。';
    else if (total > state.cash + 0.00001) invalid = `可用现金不足，还差 ${fmtMoney(total - state.cash)}。`;
    if (warning) warning.textContent = invalid || '';
    submit.disabled = !!invalid;
    submit.className = `trade-submit ${side}`;
    submit.textContent = state.ended ? '本局已结束' : `${side === 'long' ? '确认开多' : '确认开空'} ${isInteger ? fmtNum(qty, 0) : '—'} 手`;
  }
}

/* ---------- 资产总览 ---------- */
function renderPortfolio() {
  const nw = netWorth();
  const pnl = nw - state.startCash;
  const pnlPct = state.startCash ? pnl / state.startCash : 0;
  const status = creditStatus();
  const stockValue = stocksMarketValue();
  const futureEquity = futuresEquityTotal();
  const debt = totalDebt();

  $('#portfolioKpis').innerHTML = [
    `<div class="kpi-card highlight"><span>净资产</span><b>${fmtMoney(nw, 2)}</b><small>第 ${state.day} 交易日 · 目标 ${fmtMoney(state.target, 0)}</small></div>`,
    `<div class="kpi-card"><span>累计收益率</span><b class="${toneOf(pnl)}">${fmtPct(pnlPct)}</b><small>${fmtSignedMoney(pnl)} · 初始 ${fmtMoney(state.startCash, 0)}</small></div>`,
    `<div class="kpi-card"><span>持仓市值</span><b>${fmtMoney(stockValue, 2)}</b><small>期货权益 ${fmtMoney(futureEquity, 2)}</small></div>`,
    `<div class="kpi-card gold"><span>负债与杠杆</span><b>${fmtMoney(debt, 2)}</b><small>负债率 ${(debtRatio() * 100).toFixed(1)}% · 信用${status.label}</small></div>`
  ].join('');
  $('#equityNote').textContent = `最新 ${fmtMoney(nw, 0)} · 最大回撤 ${((state.stats.maxDrawdown || 0) * 100).toFixed(1)}%`;

  const alloc = [
    { label: '股票', value: stockValue, color: '#ff796a' },
    { label: '期货权益', value: futureEquity, color: '#bda2ff' },
    { label: '现金', value: Math.max(0, state.cash), color: '#6fc7d8' },
    { label: '储蓄', value: state.bank, color: '#e5ba6e' }
  ].filter(item => item.value > 0.004);
  const total = alloc.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) {
    $('#allocationBody').innerHTML = '<div class="empty-state">当前没有可分配的资产。</div>';
  } else {
    let cursor = 0;
    const stops = [];
    for (const item of alloc) {
      const start = (cursor / total) * 100;
      cursor += item.value;
      const end = (cursor / total) * 100;
      stops.push(`${item.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`);
    }
    const legend = alloc.map(item => `<div class="alloc-row"><i class="alloc-dot" style="background:${item.color}"></i><span class="alloc-name">${item.label}</span><span class="alloc-val">${fmtMoney(item.value, 0)}</span><span class="alloc-pct">${((item.value / total) * 100).toFixed(1)}%</span></div>`).join('');
    $('#allocationBody').innerHTML = `<div class="allocation-inner"><div class="donut" style="background:conic-gradient(${stops.join(',')})"><div class="donut-center"><span>总资产</span><b>¥${fmtCompact(total)}</b><small>负债前</small></div></div><div class="alloc-legend">${legend}</div></div>`;
  }

  renderHoldings();
  renderLedger();
  renderMilestones();
  equityHoverIndex = -1;
  const equityTip = $('#equityTip');
  if (equityTip) equityTip.classList.remove('show');
  bindEquityChartEventsOnce();
}

function renderHoldings() {
  const stocks = state.stocks.filter(stock => stock.qty > 0);
  const futurePositions = [];
  for (const future of state.futures) {
    for (const side of ['long', 'short']) {
      if (future.positions[side]) futurePositions.push({ future, side, position: future.positions[side] });
    }
  }
  $('#holdingsSummary').textContent = `股票 ${stocks.length} 只 · 期货 ${futurePositions.length} 个持仓`;
  if (!stocks.length && !futurePositions.length) {
    $('#holdingsBody').innerHTML = '<div class="empty-state">目前空仓，全部资金都在等待机会。<br><button type="button" class="link-btn gold" data-view="market">去行情看看</button></div>';
    return;
  }
  let html = '';
  if (stocks.length) {
    const rows = stocks.map(stock => {
      const pnl = round2(stock.qty * stock.price - stock.cost);
      const avgCost = stock.cost / stock.qty;
      const pnlPct = stock.cost > 0 ? pnl / stock.cost : 0;
      return `<tr>
        <td><div class="asset-cell"><span class="small-glyph" style="--accent:${stock.color}">${escapeHtml(stock.glyph)}</span><div><b>${escapeHtml(stock.name)}</b><small>${escapeHtml(stock.code)}</small></div></div></td>
        <td class="num-cell">${fmtNum(stock.price, 2)}</td>
        <td class="num-cell">${fmtNum(stock.qty, 0)}</td>
        <td class="num-cell">${fmtMoney(avgCost)}</td>
        <td class="num-cell">${fmtMoney(stock.qty * stock.price)}</td>
        <td class="num-cell ${toneOf(pnl)}">${fmtSignedMoney(pnl)}<small>${fmtPct(pnlPct)}</small></td>
        <td style="text-align:right"><button type="button" class="link-btn" data-select-asset="stock:${stock.id}">查看</button></td>
      </tr>`;
    }).join('');
    html += `<div class="holding-group-title"><i></i>股票持仓<small>浮动盈亏按最新收盘价计算</small></div>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>标的</th><th class="num-cell">现价</th><th class="num-cell">持仓</th><th class="num-cell">平均成本</th><th class="num-cell">市值</th><th class="num-cell">浮动盈亏</th><th class="num-cell">操作</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  if (futurePositions.length) {
    const rows = futurePositions.map(({ future, side, position }) => {
      const pnl = futurePnl(future, side, position);
      const liq = liquidationPrice(future, side, position.avgPrice);
      return `<tr>
        <td><div class="asset-cell"><span class="small-glyph" style="--accent:${future.color}">${escapeHtml(future.glyph)}</span><div><b>${escapeHtml(future.name)}</b><small>${escapeHtml(future.code)}</small></div></div></td>
        <td><span class="side-tag ${side}">${side === 'long' ? '多' : '空'} ${position.qty} 手</span></td>
        <td class="num-cell">${fmtNum(position.avgPrice, future.digits)}</td>
        <td class="num-cell">${fmtNum(future.price, future.digits)}</td>
        <td class="num-cell">${fmtMoney(position.margin)}</td>
        <td class="num-cell ${toneOf(pnl)}">${fmtSignedMoney(pnl)}<small>${fmtPct(position.margin > 0 ? pnl / position.margin : 0)}</small></td>
        <td class="num-cell">${fmtNum(liq, future.digits)}</td>
        <td style="text-align:right"><button type="button" class="link-btn" data-select-asset="future:${future.id}">查看</button></td>
      </tr>`;
    }).join('');
    html += `<div class="holding-group-title future"><i></i>期货持仓<small>浮动盈亏 = 方向 ×（现价 − 开仓均价）× 乘数 × 手数</small></div>
      <div class="table-wrap"><table class="data-table" style="min-width:850px"><thead><tr><th>合约</th><th>方向 / 手数</th><th class="num-cell">开仓均价</th><th class="num-cell">现价</th><th class="num-cell">占用保证金</th><th class="num-cell">浮动盈亏</th><th class="num-cell">强平参考价</th><th class="num-cell">操作</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  $('#holdingsBody').innerHTML = html;
}

function renderLedger() {
  const items = state.ledger.slice(0, 16);
  if (!items.length) {
    $('#ledgerBody').innerHTML = '<div class="empty-ledger">还没有流水记录。你的第一笔交易会出现在这里。</div>';
    return;
  }
  $('#ledgerBody').innerHTML = items.map(item => {
    const iconClass = item.tone === 'danger' ? 'danger' : item.tone === 'gold' ? 'gold' : item.tone === 'good' ? 'good' : '';
    const amount = item.amount === null ? '' : fmtSignedMoney(item.amount, 2);
    return `<div class="ledger-item"><span class="ledger-icon ${iconClass}">${escapeHtml(item.icon)}</span><div class="ledger-text"><b>${escapeHtml(item.title)}</b><small>D${item.day} · ${escapeHtml(item.detail)}</small></div><span class="ledger-amount">${amount}</span></div>`;
  }).join('');
}

function renderMilestones() {
  const maxNW = state.stats.maxNetWorth || state.startCash;
  const list = [
    { title: '启程', desc: '完成第一笔交易，开始理解价格与仓位。', done: state.stats.trades > 0, progress: state.stats.trades > 0 ? 1 : 0, note: state.stats.trades > 0 ? `${state.stats.trades} 笔成交` : '尚未成交' },
    { title: '翻倍', desc: '净资产最高达到 ¥2,000,000。', done: maxNW >= 2000000, progress: clamp(maxNW / 2000000, 0, 1), note: `${fmtMoney(Math.min(maxNW, 2000000), 0)} / ¥2,000,000` },
    { title: '五倍', desc: '净资产最高达到 ¥5,000,000。', done: maxNW >= 5000000, progress: clamp(maxNW / 5000000, 0, 1), note: `${fmtMoney(Math.min(maxNW, 5000000), 0)} / ¥5,000,000` },
    { title: '千万自由', desc: '把启动资金做到十倍，跨过第一道潮汐。', done: state.won || maxNW >= state.target, progress: clamp(maxNW / state.target, 0, 1), note: `${fmtMoney(Math.min(maxNW, state.target), 0)} / ¥10,000,000` }
  ];
  $('#milestonesBody').innerHTML = list.map(item => `<div class="milestone-card ${item.done ? 'done' : ''}"><div class="milestone-top"><b>${item.title}</b><span class="milestone-check">✓</span></div><p>${item.desc}</p><div class="milestone-progress"><i style="width:${(item.progress * 100).toFixed(1)}%"></i></div><small>${item.done ? '已达成 · ' : ''}${item.note}</small></div>`).join('');
}

/* ---------- 融资中心 ---------- */
function renderFinance() {
  const status = creditStatus();
  const statusEl = $('#creditStatus');
  statusEl.className = `status-pill ${status.tone}`;
  statusEl.textContent = status.label;
  const limit = creditLimit();
  const debt = totalDebt();
  const available = availableCredit();
  const util = limit > 0 ? clamp(debt / limit, 0, 1) * 100 : 0;
  $('#creditBody').innerHTML = `
    <div class="credit-main"><b>${fmtMoney(available, 2)}</b><span>当前可借额度</span></div>
    <div class="credit-bar"><i style="width:${util.toFixed(1)}%"></i></div>
    <div class="credit-balance-note">额度使用率 ${util.toFixed(1)}% · 总授信随净资产每日浮动</div>
    <div class="credit-stats">
      <div class="credit-stat"><span>总授信</span><b>${fmtMoney(limit, 2)}</b></div>
      <div class="credit-stat"><span>已用负债</span><b>${fmtMoney(debt, 2)}</b></div>
      <div class="credit-stat"><span>今日预计计息</span><b>${fmtMoney(dailyLoanInterest(), 2)}</b></div>
    </div>
    <p class="credit-note">${escapeHtml(status.note)} 可借额度 = max(0, 净资产 − 负债合计)。</p>`;

  const ratio = debtRatio();
  const ratioShown = clamp(ratio, 0, 1);
  const riskColor = ratio >= 1 ? '#ff6656' : ratio >= 0.75 ? '#ff8a5f' : ratio >= 0.45 ? '#e5ba6e' : '#1cc7a0';
  const riskLabel = ratio < 0.30 ? '稳健' : ratio < 0.55 ? '平衡' : ratio < 0.75 ? '偏高' : ratio < 1 ? '冒险' : '危险';
  const riskNote = ratio < 0.30
    ? '负债率低，抗回撤能力较强。'
    : ratio < 0.55
      ? '杠杆适中，仍需留足利息与保证金。'
      : ratio < 0.75
        ? '负债偏高，急跌时容易被迫变现。'
        : ratio < 1
          ? '已非常接近资不抵债，任何急跌都可能出局。'
          : '净资产已为负，游戏结束。';
  $('#riskBody').innerHTML = `
    <div class="risk-ring-wrap">
      <div class="risk-ring" style="background:conic-gradient(${riskColor} 0 ${(ratioShown * 100).toFixed(1)}%, #1a2a31 ${(ratioShown * 100).toFixed(1)}% 100%)"><div class="risk-center"><b>${(ratio * 100).toFixed(1)}%</b><span>负债率</span></div></div>
      <div class="risk-summary"><b>${riskLabel}</b><p>${riskNote}</p></div>
    </div>
    <div class="risk-metrics">
      <div><span>总资产</span><b>${fmtMoney(totalAssets(), 0)}</b></div>
      <div><span>净资产</span><b>${fmtMoney(netWorth(), 0)}</b></div>
      <div><span>期货保证金</span><b>${fmtMoney(futuresMarginTotal(), 0)}</b></div>
      <div><span>现金 + 储蓄</span><b>${fmtMoney(state.cash + state.bank, 0)}</b></div>
    </div>`;

  $('#savingsBody').innerHTML = `
    <div class="savings-balance"><b>${fmtMoney(state.bank, 2)}</b><small>年化约 ${(CFG.bankRate * 365 * 100).toFixed(2)}%</small></div>
    <div class="savings-rate">日利率 ${(CFG.bankRate * 100).toFixed(3)}% · 每日收盘结算利息</div>
    <div class="savings-form">
      <label for="savingsAmount">存入 / 取出金额</label>
      <div class="input-affix"><span>¥</span><input id="savingsAmount" type="number" inputmode="decimal" min="0" step="1000" value="${escapeHtml(state.ui.savingsAmount)}" aria-label="储蓄存取金额"></div>
      <div class="savings-actions">
        <button type="button" class="btn btn-soft-teal" data-bank-action="deposit">存入</button>
        <button type="button" class="btn btn-outline" data-bank-action="withdraw">取出</button>
      </div>
    </div>
    <p class="savings-note">储蓄是流动性缓冲，不计入信用额度；借款到期时会被优先自动取用。</p>`;

  $('#creditHint').textContent = `当前可借 ${fmtMoney(available, 0)} · 按产品档位取整`;
  $('#loanProducts').innerHTML = LOAN_PRODUCTS.map(product => {
    const maxBorrow = Math.floor((available + 0.00001) / product.step) * product.step;
    const disabled = state.ended || maxBorrow < product.min;
    const value = state.ui.loanInputs[product.id] ?? '100000';
    return `<div class="loan-card" style="--loan-accent:${product.accent};--loan-accent-soft:${product.accentSoft};--loan-accent-line:${product.accentLine}">
      <div class="loan-card-top"><span class="loan-tag">${product.tag}</span><span class="loan-term">${product.termLabel}</span></div>
      <h3 class="loan-name">${product.name}</h3>
      <div class="loan-rate">${(product.rate * 100).toFixed(3)}%<small>/ 日 · 单利</small></div>
      <p class="loan-desc">${product.desc}</p>
      <div class="loan-input-row">
        <div class="input-affix"><span>¥</span><input id="loanInput-${product.id}" data-loan-input="${product.id}" type="number" inputmode="decimal" min="${product.min}" step="${product.step}" value="${escapeHtml(value)}" aria-label="${product.name}借款金额"></div>
        <button type="button" class="loan-quick" data-loan-fill="${product.id}" ${disabled ? 'disabled' : ''}>借满</button>
      </div>
      <div class="loan-preview" id="loanPreview-${product.id}"></div>
      <button type="button" class="loan-apply" data-loan-apply="${product.id}" ${disabled ? 'disabled' : ''}>申请借款</button>
    </div>`;
  }).join('');
  updateLoanPreviewAll();

  const loans = [...state.loans].sort((a, b) => {
    const aDue = a.dueDay ?? Number.MAX_SAFE_INTEGER;
    const bDue = b.dueDay ?? Number.MAX_SAFE_INTEGER;
    return aDue - bDue || a.id - b.id;
  });
  $('#loanCount').textContent = String(loans.length);
  $('#btnRepayAll').disabled = state.ended || !loans.length;
  if (!loans.length) {
    $('#loanList').innerHTML = '<div class="loan-empty">当前没有借款。先想清楚还款来源，再使用融资工具。</div>';
  } else {
    $('#loanList').innerHTML = loans.map(loan => {
      const product = LOAN_MAP[loan.product];
      const remainingDays = loan.dueDay === null ? null : loan.dueDay - state.day;
      let dueText = '随借随还';
      let dueClass = '';
      if (loan.overdue) { dueText = '已逾期 · 罚息 0.08% / 日'; dueClass = 'danger'; }
      else if (remainingDays !== null && remainingDays <= 0) { dueText = '今日到期'; dueClass = 'danger'; }
      else if (remainingDays !== null && remainingDays <= 3) { dueText = `${remainingDays} 天后到期`; dueClass = 'warn'; }
      else if (remainingDays !== null) dueText = `${remainingDays} 天后到期`;
      const currentRate = loan.overdue ? CFG.overdueRate : loan.rate;
      return `<div class="loan-row ${loan.overdue ? 'overdue' : ''}">
        <div class="loan-prod"><span class="loan-prod-icon" style="color:${product.accent};border-color:${product.accentLine};background:${product.accentSoft}">${product.icon}</span><div class="loan-prod-text"><b>${product.name}</b><small>日息 ${(loan.rate * 100).toFixed(3)}%${loan.term ? ` · 第 ${loan.dueDay} 日到期` : ' · 无固定到期日'}</small></div></div>
        <div class="loan-nums">
          <div class="loan-num"><span>剩余本金</span><b>${fmtMoney(loan.principal)}</b></div>
          <div class="loan-num"><span>应计利息</span><b>${fmtMoney(loan.accrued)}</b></div>
          <div class="loan-num"><span>应还合计</span><b>${fmtMoney(loanTotal(loan))}</b></div>
          <div class="loan-num"><span>当前日息</span><b>${fmtMoney(loan.principal * currentRate)}</b></div>
        </div>
        <div class="loan-actions"><span class="loan-due ${dueClass}">${dueText}</span><button type="button" class="btn btn-sm btn-gold-soft" data-open-repay="${loan.id}">还款</button></div>
      </div>`;
    }).join('');
  }
}

function updateLoanPreview(productId) {
  const product = LOAN_MAP[productId];
  if (!product) return;
  const input = $(`#loanInput-${productId}`);
  const preview = $(`#loanPreview-${productId}`);
  const apply = $(`[data-loan-apply="${productId}"]`);
  if (!input || !preview) return;
  const raw = input.value.trim();
  const value = Number(raw);
  const available = availableCredit();
  let invalid = null;
  if (state.ended) invalid = '本局已结束。';
  else if (raw === '' || !Number.isFinite(value) || value <= 0) invalid = '请输入借款金额。';
  else if (value < product.min) invalid = `最低起借 ${fmtMoney(product.min, 0)}。`;
  else if (Math.abs(value / product.step - Math.round(value / product.step)) > 1e-7) invalid = `金额需为 ${fmtMoney(product.step, 0)} 的整数倍。`;
  else if (value > available + 0.00001) invalid = `超出可借额度 ${fmtMoney(available)}。`;
  if (invalid) {
    preview.innerHTML = `<span style="color:#c39365">${escapeHtml(invalid)}</span>`;
  } else {
    const daily = value * product.rate;
    const totalDue = product.term ? value + daily * product.term : null;
    preview.innerHTML = `预计日息 <b>${fmtMoney(daily)}</b> · ${totalDue !== null ? `到期应还约 <b>${fmtMoney(totalDue)}</b>` : '无固定到期日，可随时归还'}`;
  }
  if (apply) apply.disabled = !!invalid;
}

function updateLoanPreviewAll() {
  LOAN_PRODUCTS.forEach(product => updateLoanPreview(product.id));
}

/* ---------- 情报中心 ---------- */
function renderNews() {
  const prev = state.indexHistory[state.indexHistory.length - 2] ?? state.index;
  const indexChange = prev ? state.index / prev - 1 : 0;
  const badge = $('#indexChangeBadge');
  badge.className = `status-pill ${indexChange > 0 ? 'tone-up' : indexChange < 0 ? 'tone-down' : 'tone-flat'}`;
  badge.textContent = `${fmtPct(indexChange)} 今日`;
  $('#indexValue').textContent = fmtNum(state.index, 2);
  $('#indexValueSub').textContent = `较前一交易日 ${indexChange >= 0 ? '+' : '−'}${fmtNum(Math.abs(state.index - prev), 2)} 点`;

  const breadth = marketBreadth();
  const total = state.stocks.length;
  $('#breadthBody').innerHTML = `
    <div class="index-breadth">
      <div class="index-breadth-labels"><span>上涨 <b class="up">${breadth.up}</b> 家</span><span>平盘 <b>${breadth.flat}</b> 家</span><span>下跌 <b class="down">${breadth.down}</b> 家</span></div>
      <div class="breadth-bar" aria-hidden="true">${breadth.up ? `<i class="b-up" style="width:${(breadth.up / total) * 100}%"></i>` : ''}${breadth.flat ? `<i class="b-flat" style="width:${(breadth.flat / total) * 100}%"></i>` : ''}${breadth.down ? `<i class="b-down" style="width:${(breadth.down / total) * 100}%"></i>` : ''}</div>
    </div>
    <p class="index-foot">逆马全指等权跟踪 6 只股票，每个交易日收盘后更新。平均涨跌 ${fmtPct(breadth.avg)}。</p>`;

  const regime = REGIMES[state.macro.id];
  const stageChips = ['recovery', 'range', 'riskoff', 'mania', 'crisis'].map(id => {
    const stage = REGIMES[id];
    const current = id === state.macro.id;
    return `<span class="regime-chip ${current ? `current tone-${stage.tone}` : ''}">${stage.name}</span>`;
  }).join('');
  $('#regimeBody').innerHTML = `
    <div class="regime-name-row"><span class="regime-orb tone-${regime.tone}">${regime.glyph}</span><div><div class="regime-name">${regime.name}</div><div class="regime-label">${regime.label}</div></div></div>
    <p class="regime-desc">${regime.desc}</p>
    <div class="regime-meta"><div><span>已持续</span><b>第 ${state.macro.age} 个交易日</b></div><div><span>当前偏向</span><b>${toneWord(regime.tone)}</b></div></div>
    <div class="regime-map"><span>五种阶段</span><div class="regime-chips">${stageChips}</div><p>阶段不会提前通知你，也没有哪种风格永远占优。</p></div>
    <p class="regime-note"><b>叠加在阶段之上的，还有宏观冲击、个股与品种事件。</b> 单日脉冲常见，连续趋势少见。</p>`;

  const counts = {
    all: state.news.length,
    macro: state.news.filter(item => item.kind === 'macro').length,
    stock: state.news.filter(item => item.kind === 'stock').length,
    future: state.news.filter(item => item.kind === 'future').length
  };
  const labels = { all: '全部', macro: '宏观', stock: '股票', future: '期货' };
  $$('#newsFilters .filter-btn').forEach(button => {
    const key = button.dataset.newsFilter;
    button.classList.toggle('active', key === state.ui.newsFilter);
    button.setAttribute('aria-pressed', key === state.ui.newsFilter ? 'true' : 'false');
    button.innerHTML = `${labels[key]}<span>${counts[key] || 0}</span>`;
  });
  const filtered = state.ui.newsFilter === 'all' ? state.news : state.news.filter(item => item.kind === state.ui.newsFilter);
  if (!filtered.length) {
    $('#newsFeed').innerHTML = '<div class="news-empty">这个分类下暂时没有新消息。<br>推进几个交易日，让市场继续运转。</div>';
    return;
  }
  $('#newsFeed').innerHTML = filtered.map(item => {
    const clickable = !!(item.assetType && item.assetId);
    const clickAttr = clickable ? ` data-select-asset="${item.assetType}:${item.assetId}" role="button" tabindex="0"` : '';
    const tagClass = `${item.kind === 'macro' ? 'macro' : ''} ${item.rumor ? 'rumor' : ''}`.trim();
    const effectText = item.impact > 0.0000001 ? '利好' : item.impact < -0.0000001 ? '利空' : '中性';
    return `<article class="news-item"${clickAttr}>
      <div class="news-day"><small>DAY</small>${String(item.day).padStart(2, '0')}</div>
      <div class="news-content">
        <div class="news-meta"><span class="news-tag ${tagClass}">${escapeHtml(item.tag)}</span><time>第 ${item.day} 交易日</time></div>
        <h3 class="news-title">${escapeHtml(item.title)}</h3>
        <p class="news-detail">${escapeHtml(item.detail)}</p>
      </div>
      <div class="news-impact"><span>${effectText}</span><b class="${toneOf(item.impact)}">${Math.abs(item.impact) < 0.0000001 ? '—' : fmtPct(item.impact)}</b></div>
    </article>`;
  }).join('');
}

/* ---------- 自动推进按钮 ---------- */
function updateAutoButton() {
  const button = $('#btnAuto');
  if (!button) return;
  const active = !!autoTimer;
  button.classList.toggle('active', active);
  button.setAttribute('aria-pressed', active ? 'true' : 'false');
  button.disabled = !!state.ended;
  const label = $('#autoLabel');
  if (label) label.textContent = active ? '自动中' : '自动';
  button.title = active ? '点击暂停自动推进' : '每个交易日自动推进';
}

/* ---------- 提示与浮动金额 ---------- */
function showToast(message, tone = 'info') {
  const container = $('#toasts');
  if (!container) return;
  while (container.children.length >= 3) container.firstElementChild.remove();
  const toast = document.createElement('div');
  toast.className = `toast ${tone}`;
  const mark = document.createElement('span');
  mark.className = 'toast-mark';
  mark.textContent = tone === 'success' ? '✓' : tone === 'danger' ? '!' : tone === 'gold' ? '◆' : 'i';
  const text = document.createElement('span');
  text.textContent = message;
  toast.append(mark, text);
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('leaving');
    setTimeout(() => toast.remove(), 240);
  }, tone === 'danger' ? 3900 : 3300);
}

function flashCash(delta) {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.005) return;
  const target = $('#hCash');
  if (!target) return;
  const positive = delta > 0;
  target.classList.remove('flash-up', 'flash-down');
  void target.offsetWidth;
  target.classList.add(positive ? 'flash-up' : 'flash-down');
  setTimeout(() => target.classList.remove('flash-up', 'flash-down'), 650);
  const fly = document.createElement('span');
  fly.className = 'fly-money';
  fly.textContent = fmtSignedMoney(delta, 2);
  fly.style.color = positive ? '#ff8678' : '#48d8b8';
  const rect = target.getBoundingClientRect();
  fly.style.left = `${clamp(rect.left + rect.width / 2 - 38, 10, window.innerWidth - 140)}px`;
  fly.style.top = `${rect.top + rect.height + 2}px`;
  document.body.appendChild(fly);
  setTimeout(() => fly.remove(), 1150);
}

/* ---------- 静态事件绑定（只执行一次） ---------- */
let priceEventsBound = false;
let equityEventsBound = false;
function bindPriceChartEventsOnce() {
  if (priceEventsBound) return;
  const canvas = $('#priceChart');
  if (!canvas) return;
  priceEventsBound = true;
  canvas.addEventListener('pointermove', handlePricePointer);
  canvas.addEventListener('pointerleave', hidePriceTip);
  canvas.addEventListener('pointercancel', hidePriceTip);
}
function bindEquityChartEventsOnce() {
  if (equityEventsBound) return;
  const canvas = $('#equityChart');
  if (!canvas) return;
  equityEventsBound = true;
  canvas.addEventListener('pointermove', handleEquityPointer);
  canvas.addEventListener('pointerleave', hideEquityTip);
  canvas.addEventListener('pointercancel', hideEquityTip);
}
