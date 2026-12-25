/* ============================================================
   逆马交易所 · Canvas 图表
   ============================================================ */
'use strict';

let priceChartGeometry = null;
let priceHoverIndex = -1;
let priceHoverY = 0;
let priceHoverKey = '';
let equityChartGeometry = null;
let equityHoverIndex = -1;
let equityHoverY = 0;

function fitCanvas(canvas) {
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const targetW = Math.max(1, Math.round(rect.width * dpr));
  const targetH = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  return { ctx, w: rect.width, h: rect.height };
}

function sparkSvg(values, positive = true) {
  const data = values.slice(-26);
  if (!data.length) return '';
  const w = 60;
  const h = 26;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const step = data.length > 1 ? (w - 4) / (data.length - 1) : 0;
  const pts = data.map((value, index) => {
    const x = 2 + index * step;
    const y = 3 + (1 - (value - min) / span) * (h - 6);
    return [x, y];
  });
  const line = pts.map((point, index) => `${index ? 'L' : 'M'}${point[0].toFixed(1)} ${point[1].toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h} L${pts[0][0].toFixed(1)} ${h} Z`;
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${area}" fill="currentColor" opacity="0.10"/><path d="${line}" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function movingAverage(values, index, period) {
  if (index + 1 < period) return null;
  let sum = 0;
  for (let i = index - period + 1; i <= index; i++) sum += values[i];
  return sum / period;
}

function priceRangeCount(range) {
  return range === '1m' ? 22 : range === '3m' ? 66 : CFG.maxHistory;
}

function drawPriceChart() {
  const canvas = $('#priceChart');
  if (!canvas) return;
  const size = fitCanvas(canvas);
  if (!size) return;
  const asset = selectedAsset();
  const type = state.ui.market;
  const key = `${type}:${asset.id}`;
  if (key !== priceHoverKey) {
    priceHoverKey = key;
    priceHoverIndex = -1;
  }
  const { ctx, w, h } = size;
  const digits = priceDigits(type, asset);
  const all = asset.candles;
  const n = Math.min(priceRangeCount(state.ui.range), all.length);
  const startIdx = all.length - n;
  const candles = all.slice(startIdx);
  const closes = all.map(candle => candle.close);
  const ma5 = [];
  const ma20 = [];
  for (let i = 0; i < n; i++) {
    ma5.push(movingAverage(closes, startIdx + i, 5));
    ma20.push(movingAverage(closes, startIdx + i, 20));
  }

  const padL = 12;
  const padR = 69;
  const padT = 14;
  const padB = 22;
  const gap = 13;
  const plotW = Math.max(10, w - padL - padR);
  const plotH = Math.max(20, h - padT - padB - 22);
  const volH = Math.max(18, Math.floor(plotH * 0.20));
  const priceH = plotH - volH - gap;
  const x0 = padL;
  const x1 = w - padR;
  const pTop = padT;
  const pBottom = padT + priceH;
  const vTop = pBottom + gap;
  const vBottom = vTop + volH;
  const step = plotW / n;

  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < n; i++) {
    low = Math.min(low, candles[i].low);
    high = Math.max(high, candles[i].high);
    if (ma5[i] != null) { low = Math.min(low, ma5[i]); high = Math.max(high, ma5[i]); }
    if (ma20[i] != null) { low = Math.min(low, ma20[i]); high = Math.max(high, ma20[i]); }
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) return;
  if (high - low < 1e-9) { high += Math.max(0.01, high * 0.01); low -= Math.max(0.01, low * 0.01); }
  const pad = (high - low) * 0.075;
  low -= pad;
  high += pad;
  const yPrice = value => pTop + (high - value) / (high - low) * priceH;
  const xAt = index => x0 + (index + 0.5) * step;
  let maxVolume = 1;
  for (const candle of candles) maxVolume = Math.max(maxVolume, candle.volume);

  priceChartGeometry = { x0, x1, pTop, pBottom, step, n, startIdx, candles, digits, type, asset };

  // 背景横向与纵向网格
  ctx.lineWidth = 1;
  ctx.font = '10px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(pTop + (priceH * i) / 4) + 0.5;
    ctx.strokeStyle = 'rgba(124, 154, 163, 0.105)';
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    const value = high - ((high - low) * i) / 4;
    ctx.fillStyle = '#647b80';
    ctx.fillText(fmtAxisPrice(value, digits), x1 + 9, y);
  }
  for (let i = 1; i < 4; i++) {
    const x = Math.round(x0 + (plotW * i) / 4) + 0.5;
    ctx.strokeStyle = 'rgba(124, 154, 163, 0.07)';
    ctx.beginPath();
    ctx.moveTo(x, pTop);
    ctx.lineTo(x, pBottom);
    ctx.stroke();
  }

  // 成交量柱
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < n; i++) {
    const candle = candles[i];
    const up = candle.close >= candle.open;
    const barW = Math.max(1.4, Math.min(9, step * 0.58));
    const barH = Math.max(1, (candle.volume / maxVolume) * (volH - 2));
    const x = xAt(i) - barW / 2;
    const y = vBottom - barH;
    ctx.fillStyle = up ? 'rgba(255, 102, 86, 0.30)' : 'rgba(28, 199, 160, 0.27)';
    ctx.fillRect(x, y, barW, barH);
  }
  ctx.fillStyle = 'rgba(124, 154, 163, 0.45)';
  ctx.font = '9px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('VOL', x0 + 2, vTop + 2);
  ctx.textAlign = 'right';
  ctx.fillText(fmtCompact(maxVolume), x1 + 3, vTop + 2);

  // K 线
  for (let i = 0; i < n; i++) {
    const candle = candles[i];
    const up = candle.close >= candle.open;
    const color = up ? '#ff6656' : '#1cc7a0';
    const x = xAt(i);
    const bodyW = Math.max(1.8, Math.min(10, step * 0.62));
    const yHigh = yPrice(candle.high);
    const yLow = yPrice(candle.low);
    const yOpen = yPrice(candle.open);
    const yClose = yPrice(candle.close);
    ctx.strokeStyle = up ? 'rgba(255, 102, 86, 0.78)' : 'rgba(28, 199, 160, 0.74)';
    ctx.lineWidth = Math.max(1, Math.min(1.4, step * 0.15));
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, yHigh);
    ctx.lineTo(Math.round(x) + 0.5, yLow);
    ctx.stroke();
    const top = Math.min(yOpen, yClose);
    const bodyH = Math.max(1.3, Math.abs(yClose - yOpen));
    ctx.fillStyle = up ? '#ff6b5a' : '#1bc59f';
    ctx.fillRect(x - bodyW / 2, top, bodyW, bodyH);
  }

  // 均线
  const drawLine = (values, color, width) => {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < n; i++) {
      if (values[i] == null) { started = false; continue; }
      const x = xAt(i);
      const y = yPrice(values[i]);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  drawLine(ma20, 'rgba(116, 169, 248, 0.9)', 1.35);
  drawLine(ma5, 'rgba(232, 185, 106, 0.92)', 1.35);

  // 当前价格线与右侧标签
  const last = candles[n - 1];
  const lastY = Math.round(yPrice(last.close)) + 0.5;
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(229, 186, 110, 0.48)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, lastY);
  ctx.lineTo(x1, lastY);
  ctx.stroke();
  ctx.setLineDash([]);
  const tag = fmtNum(last.close, digits);
  ctx.font = '600 10px "Bahnschrift", "Segoe UI", sans-serif';
  const tagW = ctx.measureText(tag).width + 12;
  const tagX = x1 + 4;
  const tagY = clamp(lastY - 10, pTop - 2, pBottom - 18);
  ctx.fillStyle = last.close >= last.open ? '#5b2825' : '#0e3b34';
  roundRect(ctx, tagX, tagY, Math.min(tagW, padR - 7), 18, 5);
  ctx.fill();
  ctx.fillStyle = last.close >= last.open ? '#ff9b8f' : '#5fdfc3';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, tagX + Math.min(tagW, padR - 7) / 2, tagY + 9.5);

  // 日期刻度
  ctx.fillStyle = '#526a70';
  ctx.font = '9px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textBaseline = 'alphabetic';
  const ticks = Math.min(n, 4);
  for (let i = 0; i < ticks; i++) {
    const idx = Math.round((n - 1) * (i / Math.max(1, ticks - 1)));
    const day = candles[idx].day;
    ctx.textAlign = i === 0 ? 'left' : i === ticks - 1 ? 'right' : 'center';
    const label = day >= 1 ? `D${day}` : `T${day - 1}`;
    const px = i === 0 ? x0 + 1 : i === ticks - 1 ? x1 - 1 : xAt(idx);
    ctx.fillText(label, px, h - 6);
  }

  // 十字光标
  if (priceHoverIndex >= 0 && priceHoverIndex < n) {
    const c = candles[priceHoverIndex];
    const hx = Math.round(xAt(priceHoverIndex)) + 0.5;
    const hy = clamp(priceHoverY, pTop, pBottom);
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgba(207, 226, 230, 0.36)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx, pTop);
    ctx.lineTo(hx, vBottom);
    ctx.moveTo(x0, hy);
    ctx.lineTo(x1, hy);
    ctx.stroke();
    ctx.setLineDash([]);
    const cy = yPrice(c.close);
    ctx.beginPath();
    ctx.arc(hx, cy, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#0a1418';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = c.close >= c.open ? '#ff8072' : '#43d8b7';
    ctx.stroke();
    const hyTag = fmtAxisPrice(high - ((hy - pTop) / priceH) * (high - low), digits);
    ctx.font = '600 9.5px "Bahnschrift", "Segoe UI", sans-serif';
    const tW = ctx.measureText(hyTag).width + 10;
    ctx.fillStyle = '#263c45';
    roundRect(ctx, x1 + 4, hy - 9, Math.min(tW, padR - 7), 18, 5);
    ctx.fill();
    ctx.fillStyle = '#e7efeb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hyTag, x1 + 4 + Math.min(tW, padR - 7) / 2, hy + 0.5);
  }
}

function fmtAxisPrice(value, digits) {
  if (Math.abs(value) >= 10000) return fmtNum(value, 0);
  return fmtNum(value, digits);
}

function fmtAxisMoney(value) {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e8) return `${sign}¥${(abs / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${sign}¥${(abs / 1e4).toFixed(1)}万`;
  return `${sign}¥${fmtNum(abs, 0)}`;
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function handlePricePointer(event) {
  if (!priceChartGeometry) return;
  const canvas = event.currentTarget || $('#priceChart');
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const geo = priceChartGeometry;
  if (x < geo.x0 || x > geo.x1 || y < geo.pTop || y > geo.vBottom) {
    hidePriceTip();
    return;
  }
  const index = clamp(Math.floor((x - geo.x0) / geo.step), 0, geo.n - 1);
  priceHoverIndex = index;
  priceHoverY = clamp(y, geo.pTop, geo.pBottom);
  drawPriceChart();
  const c = geo.candles[index];
  const all = geo.asset.candles;
  const absolute = geo.startIdx + index;
  const prevClose = absolute > 0 ? all[absolute - 1].close : c.open;
  const change = prevClose ? c.close / prevClose - 1 : 0;
  const tip = $('#chartTip');
  const d = geo.digits;
  const dayLabel = c.day >= 1 ? `第 ${c.day} 交易日` : `盘前 · T${c.day - 1}`;
  tip.innerHTML = [
    `<div class="tip-head"><span>${escapeHtml(dayLabel)}</span><span class="${change >= 0 ? 'up' : 'down'}">${fmtPct(change)}</span></div>`,
    `<div class="tip-row"><span>开盘</span><b>${fmtNum(c.open, d)}</b></div>`,
    `<div class="tip-row"><span>最高</span><b>${fmtNum(c.high, d)}</b></div>`,
    `<div class="tip-row"><span>最低</span><b>${fmtNum(c.low, d)}</b></div>`,
    `<div class="tip-row"><span>收盘</span><b>${fmtNum(c.close, d)}</b></div>`,
    `<div class="tip-row"><span>成交量</span><b>${fmtCompact(c.volume)}</b></div>`
  ].join('');
  tip.classList.add('show');
  const tipW = Math.min(190, rect.width - 16);
  let left = x + 16;
  if (left + tipW > rect.width - 8) left = x - tipW - 14;
  left = clamp(left, 8, Math.max(8, rect.width - tipW - 8));
  const tipRect = tip.getBoundingClientRect();
  let top = y - 20;
  if (top + tipRect.height > rect.height - 8) top = rect.height - tipRect.height - 8;
  top = Math.max(8, top);
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function hidePriceTip() {
  priceHoverIndex = -1;
  const tip = $('#chartTip');
  if (tip) tip.classList.remove('show');
  drawPriceChart();
}

function bindPriceChartEvents() {
  const canvas = $('#priceChart');
  if (!canvas) return;
  canvas.addEventListener('pointermove', handlePricePointer);
  canvas.addEventListener('pointerleave', hidePriceTip);
  canvas.addEventListener('pointercancel', hidePriceTip);
}

/* ---------- 净值曲线 ---------- */
function drawEquityChart() {
  const canvas = $('#equityChart');
  if (!canvas) return;
  const size = fitCanvas(canvas);
  if (!size) return;
  const { ctx, w, h } = size;
  const points = state.equity.slice(-180);
  if (!points.length) return;
  if (equityHoverIndex >= points.length) equityHoverIndex = -1;
  const startValue = state.startCash;
  const values = points.map(point => point.value);
  let low = Math.min(startValue, ...values);
  let high = Math.max(startValue, ...values);
  if (high - low < 1) { high += 1000; low -= 1000; }
  const pad = (high - low) * 0.10;
  low -= pad;
  high += pad;
  const x0 = 12;
  const x1 = w - 70;
  const y0 = 14;
  const y1 = h - 24;
  const plotW = x1 - x0;
  const plotH = y1 - y0;
  const n = points.length;
  const xAt = i => x0 + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yAt = value => y0 + ((high - value) / (high - low)) * plotH;
  equityChartGeometry = { x0, x1, y0, y1, n, points };

  ctx.font = '10px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(y0 + (plotH * i) / 4) + 0.5;
    ctx.strokeStyle = 'rgba(124, 154, 163, 0.105)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.fillStyle = '#647b80';
    ctx.fillText(fmtAxisMoney(high - ((high - low) * i) / 4), x1 + 9, y);
  }
  for (let i = 1; i < 4; i++) {
    const x = Math.round(x0 + (plotW * i) / 4) + 0.5;
    ctx.strokeStyle = 'rgba(124, 154, 163, 0.065)';
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
  }

  // 初始资金基准线
  const baseY = Math.round(yAt(startValue)) + 0.5;
  ctx.strokeStyle = 'rgba(229, 186, 110, 0.42)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x0, baseY);
  ctx.lineTo(x1, baseY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(229, 186, 110, 0.82)';
  ctx.font = '9px "Microsoft YaHei UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('初始资金', x0 + 5, baseY - 8);

  const last = points[n - 1].value;
  const rising = last >= startValue;
  const color = rising ? '#ff7562' : '#1cc7a0';
  const rgb = rising ? '255, 117, 98' : '28, 199, 160';
  const coords = points.map((point, i) => [xAt(i), yAt(point.value)]);
  const linePath = new Path2D();
  coords.forEach(([x, y], i) => { if (i === 0) linePath.moveTo(x, y); else linePath.lineTo(x, y); });
  const fillPath = new Path2D(linePath);
  fillPath.lineTo(coords[coords.length - 1][0], y1);
  fillPath.lineTo(coords[0][0], y1);
  fillPath.closePath();
  const gradient = ctx.createLinearGradient(0, y0, 0, y1);
  gradient.addColorStop(0, `rgba(${rgb}, 0.24)`);
  gradient.addColorStop(0.7, `rgba(${rgb}, 0.05)`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fill(fillPath);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = `rgba(${rgb}, 0.35)`;
  ctx.shadowBlur = 10;
  ctx.stroke(linePath);
  ctx.shadowBlur = 0;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(coords[n - 1][0], coords[n - 1][1], 3.2, 0, Math.PI * 2);
  ctx.fill();

  // 日期刻度
  ctx.fillStyle = '#526a70';
  ctx.font = '9px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textBaseline = 'alphabetic';
  const labels = Math.min(4, n);
  for (let i = 0; i < labels; i++) {
    const idx = labels === 1 ? 0 : Math.round((n - 1) * (i / (labels - 1)));
    ctx.textAlign = labels === 1 ? 'center' : i === 0 ? 'left' : i === labels - 1 ? 'right' : 'center';
    const labelX = labels === 1 ? xAt(idx) : i === 0 ? x0 : i === labels - 1 ? x1 : xAt(idx);
    ctx.fillText(`D${points[idx].day}`, labelX, h - 7);
  }

  if (equityHoverIndex >= 0 && equityHoverIndex < n) {
    const point = points[equityHoverIndex];
    const hx = Math.round(xAt(equityHoverIndex)) + 0.5;
    ctx.strokeStyle = 'rgba(207, 226, 230, 0.34)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(hx, y0);
    ctx.lineTo(hx, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    const hy = yAt(point.value);
    ctx.beginPath();
    ctx.arc(hx, hy, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#0a1418';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    ctx.stroke();
  }
}

function handleEquityPointer(event) {
  if (!equityChartGeometry) return;
  const canvas = event.currentTarget || $('#equityChart');
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const geo = equityChartGeometry;
  if (x < geo.x0 - 4 || x > geo.x1 + 4) { hideEquityTip(); return; }
  const ratio = clamp((x - geo.x0) / Math.max(1, geo.x1 - geo.x0), 0, 1);
  const index = clamp(Math.round(ratio * (geo.n - 1)), 0, geo.n - 1);
  equityHoverIndex = index;
  drawEquityChart();
  const point = geo.points[index];
  const pnl = point.value - state.startCash;
  const pnlPct = state.startCash ? pnl / state.startCash : 0;
  const tip = $('#equityTip');
  tip.innerHTML = [
    `<div class="tip-head"><span>第 ${point.day} 交易日</span><span class="${pnl >= 0 ? 'up' : 'down'}">${fmtPct(pnlPct)}</span></div>`,
    `<div class="tip-row"><span>净资产</span><b>${fmtMoney(point.value)}</b></div>`,
    `<div class="tip-row"><span>累计盈亏</span><b class="${pnl >= 0 ? 'up' : 'down'}">${fmtSignedMoney(pnl)}</b></div>`
  ].join('');
  tip.classList.add('show');
  const tipRect = tip.getBoundingClientRect();
  const px = x + 15;
  const left = px + tipRect.width > rect.width - 6 ? x - tipRect.width - 14 : px;
  tip.style.left = `${clamp(left, 6, Math.max(6, rect.width - tipRect.width - 6))}px`;
  tip.style.top = `${clamp(10, 6, Math.max(6, rect.height - tipRect.height - 6))}px`;
}

function hideEquityTip() {
  equityHoverIndex = -1;
  const tip = $('#equityTip');
  if (tip) tip.classList.remove('show');
  drawEquityChart();
}

function bindEquityChartEvents() {
  const canvas = $('#equityChart');
  if (!canvas) return;
  canvas.addEventListener('pointermove', handleEquityPointer);
  canvas.addEventListener('pointerleave', hideEquityTip);
  canvas.addEventListener('pointercancel', hideEquityTip);
}

/* ---------- 全指走势 ---------- */
function drawIndexChart() {
  const canvas = $('#indexChart');
  if (!canvas) return;
  const size = fitCanvas(canvas);
  if (!size) return;
  const { ctx, w, h } = size;
  const all = state.indexHistory;
  if (!all || all.length < 2) return;
  const n = Math.min(all.length, 110);
  const startIdx = all.length - n;
  const values = all.slice(startIdx);
  const minRaw = Math.min(...values);
  const maxRaw = Math.max(...values);
  const pad = Math.max((maxRaw - minRaw) * 0.12, 0.3);
  const low = minRaw - pad;
  const high = maxRaw + pad;
  const x0 = 10;
  const x1 = w - 64;
  const y0 = 12;
  const y1 = h - 22;
  const plotW = x1 - x0;
  const plotH = y1 - y0;
  const xAt = i => x0 + (i / (n - 1)) * plotW;
  const yAt = value => y0 + ((high - value) / (high - low)) * plotH;
  const rising = values[n - 1] >= values[0];
  const color = rising ? '#ff7562' : '#1cc7a0';
  const rgb = rising ? '255, 117, 98' : '28, 199, 160';

  ctx.font = '9.5px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (let i = 0; i <= 3; i++) {
    const y = Math.round(y0 + (plotH * i) / 3) + 0.5;
    ctx.strokeStyle = 'rgba(124, 154, 163, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.fillStyle = '#647b80';
    ctx.fillText(fmtNum(high - ((high - low) * i) / 3, 1), x1 + 8, y);
  }
  const path = new Path2D();
  values.forEach((value, i) => {
    const x = xAt(i);
    const y = yAt(value);
    if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
  });
  const fill = new Path2D(path);
  fill.lineTo(x1, y1);
  fill.lineTo(x0, y1);
  fill.closePath();
  const gradient = ctx.createLinearGradient(0, y0, 0, y1);
  gradient.addColorStop(0, `rgba(${rgb}, 0.23)`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fill(fill);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  const lastX = xAt(n - 1);
  const lastY = yAt(values[n - 1]);
  ctx.beginPath();
  ctx.arc(lastX, lastY, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(lastX, lastY, 6.2, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(${rgb}, 0.25)`;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#526a70';
  ctx.font = '9px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const firstDay = state.day - (all.length - 1 - startIdx);
  ctx.fillText(firstDay >= 1 ? `D${firstDay}` : `T${firstDay - 1}`, x0, h - 6);
  ctx.textAlign = 'right';
  ctx.fillText(`D${state.day}`, x1, h - 6);
}

function redrawCurrentCharts() {
  if (state.ui.view === 'market') drawPriceChart();
  if (state.ui.view === 'portfolio') drawEquityChart();
  if (state.ui.view === 'news') drawIndexChart();
}

let resizeRedrawTimer = null;
function scheduleChartRedraw() {
  clearTimeout(resizeRedrawTimer);
  resizeRedrawTimer = setTimeout(() => { redrawCurrentCharts(); }, 80);
}
