/* ============================================================
   逆马交易所 · 交互、弹窗与启动
   ============================================================ */
'use strict';

let modalContext = null;
let modalFocusReturn = null;
let uiSaveTimer = null;

/* ---------- 自动推进 ---------- */
function stopAuto() {
  if (autoTimer) {
    clearInterval(autoTimer);
    autoTimer = null;
  }
  updateAutoButton();
}

function startAuto() {
  if (!state || state.ended) { showToast('本局已结束，请重新开始。', 'info'); return; }
  if (isModalOpen() || autoTimer) return;
  autoTimer = setInterval(() => {
    if (!state || state.ended || isModalOpen()) { stopAuto(); return; }
    handleNextDay();
  }, CFG.autoIntervalMs);
  updateAutoButton();
  showToast('已开启自动推进：每 1.9 秒进入下一交易日。再点一次可暂停。', 'info');
}

function toggleAuto() {
  if (autoTimer) {
    stopAuto();
    showToast('已暂停自动推进。', 'info');
  } else {
    startAuto();
  }
}

function handleNextDay() {
  if (!state || state.ended) {
    if (state && state.ended) showToast('本局已结束，请重新开始。', 'info');
    return;
  }
  if (isModalOpen()) return;
  const outcome = advanceDay();
  saveGame();
  renderAll();
  if (outcome.bankrupt) {
    stopAuto();
    openBankruptModal();
    return;
  }
  if (outcome.victory && !state.victoryAcknowledged) {
    stopAuto();
    openVictoryModal();
    return;
  }
  if (outcome.alerts && outcome.alerts.length) {
    const important = outcome.alerts.some(text => /强平|逾期|未能/.test(text));
    showToast(outcome.alerts.slice(-2).join(' '), important ? 'danger' : 'gold');
  }
  if (state.ended) stopAuto();
}

/* ---------- 弹窗基础 ---------- */
function isModalOpen() {
  return !!modalContext;
}

function modalFocusables() {
  const card = $('#modalCard');
  if (!card) return [];
  return $$('button:not([disabled]), input:not([disabled]), [tabindex="0"]', card).filter(el => el.offsetParent !== null);
}

function openModal(html, options = {}) {
  const root = $('#modalRoot');
  const card = $('#modalCard');
  if (!root || !card) return;
  const wasOpen = root.classList.contains('open');
  if (!wasOpen) modalFocusReturn = document.activeElement;
  stopAuto();
  modalContext = {
    type: options.type || 'generic',
    dismissible: options.dismissible !== false,
    loanId: options.loanId ?? null
  };
  document.body.classList.add('modal-open');
  root.classList.add('open');
  root.setAttribute('aria-hidden', 'false');
  card.className = `modal-card ${options.cardClass || ''}`.trim();
  card.innerHTML = html;
  setTimeout(() => {
    if (!modalContext) return;
    const preferred = card.querySelector('[autofocus]') || modalFocusables()[0];
    if (preferred && typeof preferred.focus === 'function') preferred.focus({ preventScroll: true });
  }, 30);
}

function closeModal() {
  const root = $('#modalRoot');
  const card = $('#modalCard');
  if (!root || !card || !modalContext) return;
  root.classList.remove('open');
  root.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  card.innerHTML = '';
  modalContext = null;
  const returnTarget = modalFocusReturn;
  modalFocusReturn = null;
  if (returnTarget && returnTarget.isConnected && typeof returnTarget.focus === 'function') {
    setTimeout(() => returnTarget.focus({ preventScroll: true }), 0);
  }
}

function trapModalFocus(event) {
  const focusables = modalFocusables();
  if (!focusables.length) { event.preventDefault(); return; }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function modalCloseButton() {
  return '<button type="button" class="modal-close" data-modal-action="close" aria-label="关闭弹窗">×</button>';
}

/* ---------- 欢迎页 ---------- */
function welcomeHtml() {
  return `<div class="welcome-left">
    <span class="eyebrow">NIMA EXCHANGE · 01</span>
    <h1 class="welcome-title" id="modalTitle">在潮汐里，<br><em>换一种活法。</em></h1>
    <p class="welcome-lead">这里没有稳赚的代码，也没有永远上涨的资产。你只有一张资产负债表、三个市场和每一次选择。</p>
    <div class="pillar-list">
      <div class="pillar-item"><span class="pillar-num">01</span><b>股票</b><span class="pillar-body">低买高卖，100 股即可起步；看懂价格，也看懂自己。</span></div>
      <div class="pillar-item"><span class="pillar-num">02</span><b>期货</b><span class="pillar-body">做多或做空，用保证金撬动波动；强平线永远比故事更诚实。</span></div>
      <div class="pillar-item"><span class="pillar-num">03</span><b>信用</b><span class="pillar-body">按日计息借钱，额度随净资产浮动；借来的每一分钱都要还。</span></div>
    </div>
    <div class="welcome-cta-row">
      <button type="button" class="btn btn-primary btn-lg" data-modal-action="start" autofocus>进入交易大厅 <span aria-hidden="true">→</span></button>
      <span>完全离线运行<br>进度自动保存在本机</span>
    </div>
    <p class="welcome-fine">本游戏中的公司、行情、新闻与金融产品均为虚构模拟，仅用于娱乐与学习，不构成任何投资建议。</p>
  </div>
  <div class="welcome-right">
    <div class="account-preview">
      <div class="preview-kicker"><span>账户初始状态</span><i>SIMULATED</i></div>
      <div class="preview-net"><small>启动净资产</small><b>${fmtMoney(CFG.startCash, 0)}</b></div>
      <svg class="preview-chart" viewBox="0 0 360 120" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="previewFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7562" stop-opacity=".28"/><stop offset="1" stop-color="#ff7562" stop-opacity="0"/></linearGradient></defs>
        <g stroke="rgba(124,154,163,.13)" stroke-width="1"><path d="M0 30H360M0 60H360M0 90H360"/></g>
        <path d="M0 99 C28 95 45 101 67 86 S96 76 116 81 S149 65 176 61 S207 70 232 49 S271 46 299 32 S331 23 360 9 L360 120 L0 120 Z" fill="url(#previewFill)"/>
        <path d="M0 99 C28 95 45 101 67 86 S96 76 116 81 S149 65 176 61 S207 70 232 49 S271 46 299 32 S331 23 360 9" fill="none" stroke="#ff7868" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="360" cy="9" r="4" fill="#ff7868"/><circle cx="360" cy="9" r="9" fill="none" stroke="rgba(255,120,104,.28)" stroke-width="2"/>
      </svg>
      <div class="preview-rows">
        <div class="preview-row"><span>股票市场</span><b>6 只 · 100 股 / 手</b></div>
        <div class="preview-row"><span>期货市场</span><b>5 个品种 · 双向保证金</b></div>
        <div class="preview-row"><span>信用额度</span><b>最高 100% 净资产</b></div>
        <div class="preview-row"><span>目标净资产</span><b class="red">${fmtMoney(CFG.target, 0)}</b></div>
      </div>
      <p class="preview-foot">红涨绿跌 · 所有行情由市场引擎实时推演。<br>没有固定剧本，只有不断变化的概率。</p>
    </div>
  </div>`;
}

function openWelcomeModal() {
  openModal(welcomeHtml(), { type: 'welcome', dismissible: false, cardClass: 'welcome-card' });
}

/* ---------- 玩法说明 ---------- */
function helpHtml() {
  return `${modalCloseButton()}
    <div class="modal-icon">?</div>
    <h2 id="modalTitle">玩法说明</h2>
    <p class="modal-lead">从 ${fmtMoney(CFG.startCash, 0)} 出发，把净资产做到 ${fmtMoney(CFG.target, 0)}。可以交易股票、期货和借钱，但任何操作都会真实地改变你的资产负债表。</p>
    <div class="help-grid">
      <div class="help-block">
        <h3>股票 · 100 股 / 手</h3>
        <p>当日买入即可卖出。佣金为成交额的 <b>0.025%</b>（最低 ¥5），卖出另收 <b>0.05%</b> 印花税，黄金 ETF 免印花税。</p>
        <p>上涨靠差价获利；方向不明时，空仓也是一种仓位。</p>
      </div>
      <div class="help-block">
        <h3>期货 · 保证金与双向交易</h3>
        <p>做多、做空都可以；只需缴纳保证金：黄金 10%、原油 14%、沪铜 12%、豆粕 10%、纳指 14%。</p>
        <p>盈亏 = 方向 ×（平仓价 − 开仓价）× 合约乘数 × 手数。强平价约 <span class="formula">开仓价 × (1 ∓ 保证金率 × 40%)</span>，盘中最高 / 最低价触及即强制平仓。</p>
      </div>
      <div class="help-block">
        <h3>融资 · 借来的钱有利息</h3>
        <p><b>总授信 = 当前净资产</b>；<b>可借 = 总授信 − 负债合计</b>。随借随还 0.045%/日、30 日周转 0.032%/日、90 日项目 0.025%/日，均为单利。</p>
        <p>到期依次用现金、储蓄、卖出股票、平掉期货补足；仍不足则逾期（0.08%/日罚息）并冻结新增借款。收盘净资产为负即出局。</p>
      </div>
      <div class="help-block">
        <h3>储蓄、新闻与阶段</h3>
        <p>储蓄日息 0.01%，随存随取，不计入信用额度。市场会在复苏、震荡、避险、狂热、危机之间切换；新闻和传闻会叠加在阶段之上，<b>传闻第二天可能证实或辟谣</b>。</p>
        <p>行情有涨有跌，强平最多亏掉该笔保证金，但仍会减少可用现金。</p>
      </div>
    </div>
    <div class="help-shortcuts">
      <span><kbd>N</kbd>下一交易日</span><span><kbd>?</kbd>打开玩法说明</span><span><kbd>Esc</kbd>关闭弹窗</span><span>进度自动保存在当前浏览器</span>
    </div>
    <div class="modal-actions">
      <button type="button" class="btn btn-outline" data-modal-action="ask-reset">重新开始</button>
      <button type="button" class="btn btn-primary" data-modal-action="close">知道了，继续交易</button>
    </div>`;
}

function openHelpModal() {
  openModal(helpHtml(), { type: 'help', dismissible: true });
}

function resetConfirmHtml() {
  return `${modalCloseButton()}
    <div class="modal-icon danger">重</div>
    <h2 id="modalTitle">确定重新开始？</h2>
    <p class="modal-lead">当前账户、持仓、借款、新闻和全部交易记录会被清空，并重新发放 ${fmtMoney(CFG.startCash, 0)} 启动资金。</p>
    <div class="confirm-points">
      <div><b>01</b><span>从第 1 交易日重新开始，行情重新生成。</span></div>
      <div><b>02</b><span>已经达成的千万成就不会保留到新账户。</span></div>
      <div><b>03</b><span>存档会立即被新一局覆盖，无法撤销。</span></div>
    </div>
    <div class="modal-actions">
      <button type="button" class="btn" data-modal-action="close">取消</button>
      <button type="button" class="btn btn-primary" data-modal-action="confirm-reset" autofocus>确认重新开始</button>
    </div>`;
}

function openResetConfirm() {
  openModal(resetConfirmHtml(), { type: 'reset-confirm', dismissible: true });
}

/* ---------- 还款弹窗 ---------- */
function openRepayModal(loanId) {
  const loan = state.loans.find(item => item.id === Number(loanId));
  if (!loan) { showToast('这笔借款已经结清或不存在。', 'info'); return; }
  const product = LOAN_MAP[loan.product];
  const total = loanTotal(loan);
  const initial = Math.max(0, round2(Math.min(state.cash, total)));
  const termLine = loan.overdue ? '已逾期 · 罚息 0.08% / 日' : loan.term ? `第 ${loan.dueDay} 交易日到期` : '无固定到期日，随借随还';
  const html = `${modalCloseButton()}
    <div class="modal-icon gold">还</div>
    <h2 id="modalTitle">归还借款</h2>
    <p class="modal-lead">可以先还利息，也可以部分归还本金。系统会按“先息后本”的顺序入账。</p>
    <div class="repay-head-info"><span class="loan-prod-icon" style="color:${product.accent};border-color:${product.accentLine};background:${product.accentSoft}">${product.icon}</span><div><b>${product.name}</b><small>日息 ${(loan.rate * 100).toFixed(3)}% · ${termLine}</small></div></div>
    <div class="repay-boxes">
      <div class="repay-box"><span>剩余本金</span><b>${fmtMoney(loan.principal)}</b></div>
      <div class="repay-box"><span>应计利息</span><b>${fmtMoney(loan.accrued)}</b></div>
      <div class="repay-box highlight"><span>应还合计</span><b>${fmtMoney(total)}</b></div>
    </div>
    <div class="repay-label"><span>本次还款金额</span><small>可用现金 ${fmtMoney(state.cash)}</small></div>
    <div class="repay-input-row"><div class="input-affix"><span>¥</span><input id="repayInput" type="number" inputmode="decimal" min="0" step="0.01" value="${escapeHtml(String(initial))}" aria-label="本次还款金额" autofocus></div></div>
    <div class="repay-quick">
      <button type="button" class="quick-btn" data-repay-fill="total">全部结清 ${fmtMoney(total)}</button>
      <button type="button" class="quick-btn" data-repay-fill="interest" ${loan.accrued <= 0.009 ? 'disabled' : ''}>仅还利息 ${fmtMoney(loan.accrued)}</button>
      <button type="button" class="quick-btn" data-repay-fill="cash">可用现金 ${fmtMoney(state.cash)}</button>
    </div>
    <div class="repay-preview" id="repayPreview"></div>
    <div class="modal-actions">
      <button type="button" class="btn" data-modal-action="close">取消</button>
      <button type="button" class="btn btn-primary" id="btnRepayConfirm" data-modal-action="repay-confirm">确认还款</button>
    </div>`;
  openModal(html, { type: 'repay', loanId: loan.id, dismissible: true });
  updateRepayPreview();
}

function updateRepayPreview() {
  if (!modalContext || modalContext.type !== 'repay') return;
  const loan = state.loans.find(item => item.id === modalContext.loanId);
  const input = $('#repayInput');
  const button = $('#btnRepayConfirm');
  const preview = $('#repayPreview');
  if (!input || !button || !preview) return;
  if (!loan) {
    preview.textContent = '这笔借款已经结清。';
    preview.classList.add('warn');
    button.disabled = true;
    return;
  }
  const raw = input.value.trim();
  const value = Number(raw);
  const total = loanTotal(loan);
  let invalid = null;
  if (raw === '' || !Number.isFinite(value) || value <= 0) invalid = '请输入大于 0 的还款金额。';
  else if (value > state.cash + 0.00001) invalid = `可用现金不足，当前可用 ${fmtMoney(state.cash)}。`;
  if (invalid) {
    preview.innerHTML = `<span style="color:#f0b27b">${escapeHtml(invalid)}</span>`;
    preview.classList.add('warn');
    button.disabled = true;
    return;
  }
  const applied = round2(Math.min(value, total));
  const interestPaid = round2(Math.min(loan.accrued, applied));
  const principalPaid = round2(Math.min(loan.principal, applied - interestPaid));
  const remaining = round2(total - applied);
  const closes = remaining <= 0.009;
  preview.classList.remove('warn');
  preview.innerHTML = closes
    ? `本次将<b>结清</b>这笔借款：归还利息 <b>${fmtMoney(interestPaid)}</b>，归还本金 <b>${fmtMoney(principalPaid)}</b>，合计 <b>${fmtMoney(applied)}</b>。`
    : `将归还利息 <b>${fmtMoney(interestPaid)}</b>、归还本金 <b>${fmtMoney(principalPaid)}</b>，剩余应还 <b>${fmtMoney(remaining)}</b>。`;
  button.disabled = false;
}

function handleRepayFill(mode) {
  if (!modalContext || modalContext.type !== 'repay') return;
  const loan = state.loans.find(item => item.id === modalContext.loanId);
  const input = $('#repayInput');
  if (!loan || !input) return;
  let value = 0;
  if (mode === 'total') value = loanTotal(loan);
  else if (mode === 'interest') value = loan.accrued;
  else if (mode === 'cash') value = Math.min(state.cash, loanTotal(loan));
  input.value = String(Math.max(0, round2(value)));
  updateRepayPreview();
}

function doRepayConfirm() {
  if (!modalContext || modalContext.type !== 'repay') return;
  const input = $('#repayInput');
  if (!input) return;
  const result = repayLoanById(modalContext.loanId, Number(input.value));
  if (!result.ok) { showToast(result.message, 'danger'); return; }
  closeModal();
  saveGame();
  renderAll();
  flashCash(result.cashDelta);
  showToast(result.message, 'gold');
}

/* ---------- 破产 / 胜利 ---------- */
function openBankruptModal() {
  const nw = netWorth();
  const html = `<div class="modal-icon danger">爆</div>
    <h2 id="modalTitle">资金链断裂</h2>
    <p class="modal-lead">第 ${state.day} 交易日收盘，净资产为 ${fmtMoney(nw, 2)}。当负债吞没资产，这场游戏就到此为止。</p>
    <div class="modal-stats">
      <div class="modal-stat"><span>存活交易日</span><b>${state.day} 天</b></div>
      <div class="modal-stat"><span>最终净资产</span><b class="up">${fmtMoney(nw, 2)}</b></div>
      <div class="modal-stat"><span>历史最高净资产</span><b>${fmtMoney(state.stats.maxNetWorth || state.startCash, 2)}</b></div>
    </div>
    <p class="end-quote">“杠杆放大的是结果，不只是收益。”<br>下一次，先给最坏情况留一条路。</p>
    <div class="modal-actions"><button type="button" class="btn btn-primary btn-lg" data-modal-action="restart-now" autofocus>再来一局</button></div>`;
  openModal(html, { type: 'bankrupt', dismissible: false, cardClass: 'end-card' });
}

function openVictoryModal() {
  const nw = netWorth();
  const pnl = nw - state.startCash;
  const html = `<div class="modal-icon gold">胜</div>
    <h2 id="modalTitle">千万达成</h2>
    <p class="modal-lead">你跨过了第一道潮汐。但市场还开着，下一轮波动不会因为你已经赢过就手下留情。</p>
    <div class="modal-stats">
      <div class="modal-stat"><span>用时</span><b>${state.day - 1} 个交易日</b></div>
      <div class="modal-stat"><span>当前净资产</span><b>${fmtMoney(nw, 2)}</b></div>
      <div class="modal-stat"><span>累计收益</span><b class="up">${fmtPct(pnl / state.startCash)}</b></div>
    </div>
    <p class="end-quote">“会赚钱的人很多，能带着利润离场的人很少。”<br>可以继续交易，追下一个目标；也可以锁定这一局，重新出发。</p>
    <div class="modal-actions">
      <button type="button" class="btn btn-gold-soft" data-modal-action="ask-reset">重新开始</button>
      <button type="button" class="btn btn-primary" data-modal-action="victory-continue" autofocus>继续交易</button>
    </div>`;
  openModal(html, { type: 'victory', dismissible: false, cardClass: 'end-card' });
}

/* ---------- 开始 / 重开 ---------- */
function startGameFromWelcome() {
  state.started = true;
  state.startedAt = Date.now();
  saveGame();
  closeModal();
  renderAll();
  showToast('账户已就绪。先看行情，再决定第一笔交易。', 'gold');
  window.scrollTo({ top: 0 });
}

function startNewGame() {
  resetToNewGame(true);
  priceHoverIndex = -1;
  priceHoverKey = '';
  equityHoverIndex = -1;
  const chartTip = $('#chartTip');
  const equityTip = $('#equityTip');
  if (chartTip) chartTip.classList.remove('show');
  if (equityTip) equityTip.classList.remove('show');
  closeModal();
  state.ui.view = 'market';
  saveGame();
  renderAll();
  showToast('新账户已开立，启动资金 ¥1,000,000 已到账。', 'gold');
  window.scrollTo({ top: 0 });
}

function handleModalAction(target) {
  const action = target.dataset.modalAction;
  if (!action) return;
  if (action === 'start') startGameFromWelcome();
  else if (action === 'close' || action === 'close-back') closeModal();
  else if (action === 'ask-reset') openResetConfirm();
  else if (action === 'confirm-reset' || action === 'restart-now') startNewGame();
  else if (action === 'repay-confirm') doRepayConfirm();
  else if (action === 'victory-continue') {
    state.victoryAcknowledged = true;
    saveGame();
    closeModal();
    renderAll();
    showToast('千万成就已收录，继续交易。', 'gold');
  }
}

/* ---------- 视图与交易动作 ---------- */
function applySimpleResult(result, cashDelta = null, tone = 'success') {
  if (!result || !result.ok) {
    showToast((result && result.message) || '操作未完成。', 'danger');
    return false;
  }
  saveGame();
  renderAll();
  if (typeof cashDelta === 'number') flashCash(cashDelta);
  showToast(result.message || '操作完成。', tone);
  return true;
}

function switchView(view) {
  if (!['market', 'portfolio', 'finance', 'news'].includes(view)) return;
  state.ui.view = view;
  saveGame();
  renderAll();
  window.scrollTo({ top: 0 });
}

function switchMarket(market) {
  if (!['stock', 'future'].includes(market) || state.ui.market === market) return;
  state.ui.market = market;
  state.ui.stockSide = 'buy';
  state.ui.stockQty = '100';
  state.ui.futureSide = 'long';
  state.ui.futureQty = '1';
  priceHoverIndex = -1;
  saveGame();
  renderAll();
}

function selectAssetByKey(key) {
  const [type, id] = String(key).split(':');
  if (!['stock', 'future'].includes(type) || !getAsset(type, id)) return;
  state.ui.view = 'market';
  state.ui.market = type;
  state.ui.selected[type] = id;
  if (type === 'stock') {
    state.ui.stockSide = 'buy';
    state.ui.stockQty = '100';
  } else {
    state.ui.futureSide = 'long';
    state.ui.futureQty = '1';
  }
  priceHoverIndex = -1;
  priceHoverKey = '';
  const tip = $('#chartTip');
  if (tip) tip.classList.remove('show');
  saveGame();
  renderAll();
  window.scrollTo({ top: 0 });
}

function switchStockSide(side) {
  if (!['buy', 'sell'].includes(side) || state.ui.stockSide === side) return;
  state.ui.stockSide = side;
  state.ui.stockQty = '100';
  saveGame();
  renderAll();
}

function switchFutureSide(side) {
  if (!['long', 'short'].includes(side) || state.ui.futureSide === side) return;
  state.ui.futureSide = side;
  state.ui.futureQty = '1';
  saveGame();
  renderAll();
}

function adjustQtyInput(input, uiKey, delta, minimum = 0) {
  const current = Number(input ? input.value : state.ui[uiKey]);
  let next = Number.isFinite(current) ? Math.round(current) + delta : minimum;
  next = Math.max(minimum, next);
  state.ui[uiKey] = String(next);
  if (input) input.value = state.ui[uiKey];
  updateTicketPreview();
  queueUiSave();
}

function setStockQtyByMode(mode) {
  const asset = selectedAsset();
  const side = state.ui.stockSide;
  const maxQty = side === 'buy' ? maxBuyStock(asset) : asset.qty;
  if (maxQty < 100) {
    showToast(side === 'buy' ? '可用资金不足以买入 100 股。' : '当前没有可卖持仓。', 'info');
    return;
  }
  let qty = maxQty;
  if (mode === 'quarter') qty = Math.floor((maxQty * 0.25) / 100) * 100;
  else if (mode === 'half') qty = Math.floor((maxQty * 0.5) / 100) * 100;
  qty = clamp(qty, 100, maxQty);
  state.ui.stockQty = String(qty);
  const input = $('#stockQtyInput');
  if (input) input.value = state.ui.stockQty;
  updateTicketPreview();
  queueUiSave();
}

function setFutureQtyByMode(mode) {
  const asset = selectedAsset();
  if (mode === 'max') {
    const maxQty = maxOpenContracts(asset);
    if (maxQty <= 0) {
      showToast('可用现金不足以开仓 1 手。', 'info');
      return;
    }
    state.ui.futureQty = String(maxQty);
  } else {
    state.ui.futureQty = String(Math.max(1, Number(mode) || 1));
  }
  const input = $('#futureQtyInput');
  if (input) input.value = state.ui.futureQty;
  updateTicketPreview();
  queueUiSave();
}

function queueUiSave() {
  clearTimeout(uiSaveTimer);
  uiSaveTimer = setTimeout(() => { saveGame(); }, 450);
}

function handleTicketSubmit() {
  if (state.ended || isModalOpen()) return;
  const asset = selectedAsset();
  let result;
  if (state.ui.market === 'stock') {
    const input = $('#stockQtyInput');
    const qty = Number(input ? input.value : state.ui.stockQty);
    const side = state.ui.stockSide;
    result = side === 'buy' ? executeBuyStock(asset.id, qty) : executeSellStock(asset.id, qty);
    if (!result.ok) { showToast(result.message, 'danger'); return; }
    state.ui.stockQty = '100';
    applySimpleResult(result, result.cashDelta, 'success');
  } else {
    const input = $('#futureQtyInput');
    const qty = Number(input ? input.value : state.ui.futureQty);
    const side = state.ui.futureSide;
    result = executeOpenFuture(asset.id, side, qty);
    if (!result.ok) { showToast(result.message, 'danger'); return; }
    state.ui.futureQty = '1';
    applySimpleResult(result, result.cashDelta, 'success');
  }
}

function handleCloseFuture(side, mode) {
  if (state.ended || isModalOpen()) return;
  const asset = selectedAsset();
  const position = asset.positions[side];
  if (!position) { showToast('当前没有这笔持仓。', 'info'); return; }
  let qty = position.qty;
  if (mode !== 'all') {
    const typed = Math.max(1, Math.floor(Number(state.ui.futureQty) || 1));
    qty = Math.min(position.qty, typed);
  }
  const result = executeCloseFuture(asset.id, side, qty);
  if (!result.ok) { showToast(result.message, 'danger'); return; }
  applySimpleResult(result, result.cashDelta, 'success');
}

function handleBankAction(action) {
  const input = $('#savingsAmount');
  const raw = input ? input.value : state.ui.savingsAmount;
  state.ui.savingsAmount = raw;
  const value = Number(raw);
  const result = action === 'deposit' ? executeBankDeposit(value) : executeBankWithdraw(value);
  if (!result.ok) { showToast(result.message, 'danger'); return; }
  applySimpleResult(result, action === 'deposit' ? -result.amount : result.amount, 'success');
}

function handleLoanFill(productId) {
  const product = LOAN_MAP[productId];
  if (!product) return;
  const maxBorrow = Math.floor((availableCredit() + 0.00001) / product.step) * product.step;
  if (maxBorrow < product.min) {
    showToast('当前可借额度不足以申请该产品。', 'info');
    return;
  }
  state.ui.loanInputs[productId] = String(maxBorrow);
  const input = $(`#loanInput-${productId}`);
  if (input) input.value = String(maxBorrow);
  updateLoanPreview(productId);
  queueUiSave();
  showToast(`已填入当前最多可借金额 ${fmtMoney(maxBorrow, 0)}。`, 'info');
}

function handleLoanApply(productId) {
  if (state.ended) { showToast('本局已结束，请重新开始。', 'info'); return; }
  const input = $(`#loanInput-${productId}`);
  if (input) state.ui.loanInputs[productId] = input.value;
  const result = executeBorrowLoan(productId, Number(input ? input.value : state.ui.loanInputs[productId]));
  if (!result.ok) { showToast(result.message, 'danger'); return; }
  applySimpleResult(result, result.amount, 'gold');
}

function handleRepayAll() {
  if (state.ended) return;
  const result = repayAllLoans();
  if (!result.ok) { showToast(result.message, 'info'); return; }
  saveGame();
  renderAll();
  flashCash(-result.totalPaid);
  showToast(result.message, 'gold');
}

/* ---------- 事件委托 ---------- */
const ACTION_SELECTOR = [
  '[data-view]', '[data-market]', '[data-select-asset]', '[data-range]',
  '[data-stock-side]', '[data-stock-step]', '[data-stock-qty]',
  '[data-future-side]', '[data-future-step]', '[data-future-qty]',
  '#ticketSubmit', '[data-close-future]', '[data-bank-action]',
  '[data-loan-fill]', '[data-loan-apply]', '[data-open-repay]', '#btnRepayAll',
  '[data-news-filter]', '[data-repay-fill]', '#btnNext', '#btnAuto', '#btnHelp', '#brandHome'
].join(', ');

function onDocumentClick(event) {
  const modalAction = event.target.closest('[data-modal-action]');
  if (modalAction) {
    handleModalAction(modalAction);
    return;
  }
  if (event.target.closest('[data-modal-backdrop]')) {
    if (modalContext && modalContext.dismissible) closeModal();
    return;
  }
  const repayFill = event.target.closest('[data-repay-fill]');
  if (repayFill) {
    if (modalContext && modalContext.type === 'repay') handleRepayFill(repayFill.dataset.repayFill);
    return;
  }
  if (isModalOpen()) return;
  const target = event.target.closest(ACTION_SELECTOR);
  if (!target) return;

  if (target.id === 'brandHome') { switchView('market'); return; }
  if (target.dataset.view) { switchView(target.dataset.view); return; }
  if (target.dataset.market) { switchMarket(target.dataset.market); return; }
  if (target.dataset.selectAsset) { selectAssetByKey(target.dataset.selectAsset); return; }
  if (target.dataset.range) {
    if (state.ui.range !== target.dataset.range) {
      state.ui.range = target.dataset.range;
      priceHoverIndex = -1;
      saveGame();
      renderMarket();
      requestAnimationFrame(drawPriceChart);
    }
    return;
  }
  if (target.dataset.stockSide) { switchStockSide(target.dataset.stockSide); return; }
  if (target.dataset.stockStep) { adjustQtyInput($('#stockQtyInput'), 'stockQty', Number(target.dataset.stockStep), 0); return; }
  if (target.dataset.stockQty) { setStockQtyByMode(target.dataset.stockQty); return; }
  if (target.dataset.futureSide) { switchFutureSide(target.dataset.futureSide); return; }
  if (target.dataset.futureStep) { adjustQtyInput($('#futureQtyInput'), 'futureQty', Number(target.dataset.futureStep), 0); return; }
  if (target.dataset.futureQty) { setFutureQtyByMode(target.dataset.futureQty); return; }
  if (target.id === 'ticketSubmit') { handleTicketSubmit(); return; }
  if (target.dataset.closeFuture) { handleCloseFuture(target.dataset.closeFuture, target.dataset.closeMode || 'all'); return; }
  if (target.dataset.bankAction) { handleBankAction(target.dataset.bankAction); return; }
  if (target.dataset.loanFill) { handleLoanFill(target.dataset.loanFill); return; }
  if (target.dataset.loanApply) { handleLoanApply(target.dataset.loanApply); return; }
  if (target.dataset.openRepay) { openRepayModal(Number(target.dataset.openRepay)); return; }
  if (target.id === 'btnRepayAll') { handleRepayAll(); return; }
  if (target.dataset.newsFilter) {
    if (state.ui.newsFilter !== target.dataset.newsFilter) {
      state.ui.newsFilter = target.dataset.newsFilter;
      saveGame();
      renderAll();
    }
    return;
  }
  if (target.dataset.repayFill) { handleRepayFill(target.dataset.repayFill); return; }
  if (target.id === 'btnNext') { handleNextDay(); return; }
  if (target.id === 'btnAuto') { toggleAuto(); return; }
  if (target.id === 'btnHelp') { openHelpModal(); return; }
}

function onDocumentInput(event) {
  const target = event.target;
  if (target.id === 'stockQtyInput') {
    state.ui.stockQty = target.value;
    updateTicketPreview();
    queueUiSave();
  } else if (target.id === 'futureQtyInput') {
    state.ui.futureQty = target.value;
    updateTicketPreview();
    queueUiSave();
  } else if (target.id === 'savingsAmount') {
    state.ui.savingsAmount = target.value;
    queueUiSave();
  } else if (target.dataset && target.dataset.loanInput) {
    state.ui.loanInputs[target.dataset.loanInput] = target.value;
    updateLoanPreview(target.dataset.loanInput);
    queueUiSave();
  } else if (target.id === 'repayInput') {
    updateRepayPreview();
  }
}

function onDocumentKeyDown(event) {
  if (isModalOpen()) {
    if (event.key === 'Escape') {
      if (modalContext.dismissible) { event.preventDefault(); closeModal(); }
      return;
    }
    if (event.key === 'Tab') { trapModalFocus(event); return; }
    if (event.key === 'Enter' && event.target && event.target.id === 'repayInput') {
      event.preventDefault();
      const button = $('#btnRepayConfirm');
      if (button && !button.disabled) doRepayConfirm();
      return;
    }
    return;
  }
  const roleButton = event.target.closest && event.target.closest('[role="button"][data-select-asset]');
  if (roleButton && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    roleButton.click();
    return;
  }
  const tag = (event.target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'n' || event.key === 'N') {
    event.preventDefault();
    handleNextDay();
  } else if (event.key === '?') {
    event.preventDefault();
    openHelpModal();
  }
}

function bindAppEvents() {
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('input', onDocumentInput);
  document.addEventListener('keydown', onDocumentKeyDown);
  window.addEventListener('resize', scheduleChartRedraw);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAuto(); });
  window.addEventListener('beforeunload', () => { if (state && state.started) saveGame(); });
}

/* ---------- 启动 ---------- */
function initApp() {
  bindAppEvents();
  bindPriceChartEventsOnce();
  bindEquityChartEventsOnce();
  const saved = loadGame();
  if (saved) {
    state = saved;
    ensureUi(state);
    renderAll();
    if (state.ended) openBankruptModal();
    else if (state.won && !state.victoryAcknowledged) openVictoryModal();
  } else {
    state = createInitialState();
    renderAll();
    openWelcomeModal();
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
else initApp();
