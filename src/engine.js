/* ============================================================
   逆马交易所 · 账户、交易与市场引擎
   ============================================================ */
'use strict';

/* ---------- 资产与账户 ---------- */
function getAsset(type, id) {
  const list = type === 'stock' ? state.stocks : state.futures;
  return list.find(asset => asset.id === id) || null;
}

function selectedAsset() {
  const market = state.ui.market;
  return getAsset(market, state.ui.selected[market]) || getAsset(market, market === 'stock' ? state.stocks[0].id : state.futures[0].id);
}

function latestCandle(asset) {
  return asset.candles[asset.candles.length - 1];
}

function previousCandle(asset) {
  return asset.candles[asset.candles.length - 2] || latestCandle(asset);
}

function latestMove(asset) {
  const prev = previousCandle(asset);
  return prev.close ? latestCandle(asset).close / prev.close - 1 : 0;
}

function priceDigits(type, asset) {
  return type === 'future' ? asset.digits : 2;
}

function stockMarketValue(asset) {
  return round2(asset.qty * asset.price);
}

function futurePnl(future, side, position = future.positions[side], price = future.price) {
  if (!position) return 0;
  const direction = side === 'long' ? 1 : -1;
  return round2(direction * (price - position.avgPrice) * future.multiplier * position.qty);
}

function futureEquity(future, side, position = future.positions[side], price = future.price) {
  if (!position) return 0;
  return round2(Math.max(0, position.margin + futurePnl(future, side, position, price)));
}

function futurePositionCount() {
  let count = 0;
  for (const future of state.futures) {
    if (future.positions.long) count += 1;
    if (future.positions.short) count += 1;
  }
  return count;
}

function stocksMarketValue() {
  return round2(state.stocks.reduce((sum, stock) => sum + stock.qty * stock.price, 0));
}

function futuresMarginTotal() {
  let sum = 0;
  for (const future of state.futures) {
    for (const side of ['long', 'short']) {
      const position = future.positions[side];
      if (position) sum += position.margin;
    }
  }
  return round2(sum);
}

function futuresUnrealizedTotal() {
  let sum = 0;
  for (const future of state.futures) {
    for (const side of ['long', 'short']) {
      if (future.positions[side]) sum += futurePnl(future, side);
    }
  }
  return round2(sum);
}

function futuresEquityTotal() {
  return round2(futuresMarginTotal() + futuresUnrealizedTotal());
}

function totalDebt() {
  return round2(state.loans.reduce((sum, loan) => sum + loan.principal + loan.accrued, 0));
}

function totalAssets() {
  return round2(state.cash + state.bank + stocksMarketValue() + futuresEquityTotal());
}

function netWorth() {
  return round2(totalAssets() - totalDebt());
}

function creditLimit() {
  return round2(Math.max(0, netWorth()));
}

function availableCredit() {
  return round2(Math.max(0, creditLimit() - totalDebt()));
}

function dailyLoanInterest() {
  return round2(state.loans.reduce((sum, loan) => sum + loan.principal * (loan.overdue ? CFG.overdueRate : loan.rate), 0));
}

function loanTotal(loan) {
  return round2(loan.principal + loan.accrued);
}

function debtRatio() {
  const assets = totalAssets();
  if (assets <= 0) return totalDebt() > 0 ? 1 : 0;
  return totalDebt() / assets;
}

function creditStatus() {
  if (state.ended) return { key: 'danger', label: '已冻结', tone: 'status-danger', note: '本局已结束，信用账户停止服务。' };
  const overdue = state.loans.some(loan => loan.overdue);
  const nw = netWorth();
  const limit = creditLimit();
  const used = totalDebt();
  const ratio = debtRatio();
  if (overdue || nw <= 0) {
    return { key: 'danger', label: '危险', tone: 'status-danger', note: '有借款逾期或净资产为负，新增授信已冻结。请优先降低负债。' };
  }
  if (limit <= 0) {
    return { key: 'danger', label: '危险', tone: 'status-danger', note: '当前没有可用的信用额度，先恢复净资产。' };
  }
  if (used > limit * 0.85 || ratio >= 0.72) {
    return { key: 'tight', label: '偏紧', tone: 'status-warn', note: '额度使用率偏高或负债率偏紧，行情波动时很容易被迫卖出。' };
  }
  if (ratio >= 0.45) {
    return { key: 'healthy', label: '健康', tone: 'status-warn', note: '杠杆处于可控区间，但仍需为利息和回撤留出缓冲。' };
  }
  return { key: 'healthy', label: '健康', tone: 'status-good', note: '负债率不高，信用额度充裕。保持节奏，不要因为额度高就借满。' };
}

/* ---------- 股票费用与交易 ---------- */
function stockFeeParts(stock, side, amount) {
  const commission = round2(Math.max(CFG.commissionMin, amount * CFG.commissionRate));
  const stamp = side === 'sell' && stock.stamp ? round2(amount * CFG.stampRate) : 0;
  return { commission, stamp, total: round2(commission + stamp) };
}

function maxBuyStock(stock) {
  if (!stock || stock.price <= 0 || state.cash <= 0) return 0;
  let qty = Math.floor(state.cash / stock.price / 100) * 100;
  while (qty > 0) {
    const amount = round2(stock.price * qty);
    const fee = stockFeeParts(stock, 'buy', amount).total;
    if (amount + fee <= state.cash + 0.00001) return qty;
    qty -= 100;
  }
  return 0;
}

function executeBuyStock(stockId, qty, options = {}) {
  const stock = getAsset('stock', stockId);
  if (!stock) return { ok: false, message: '找不到这只股票。' };
  if (!Number.isInteger(qty) || qty <= 0 || qty % 100 !== 0) return { ok: false, message: '股票数量必须是 100 股的整数倍。' };
  const amount = round2(stock.price * qty);
  const fees = stockFeeParts(stock, 'buy', amount);
  const total = round2(amount + fees.total);
  if (total > state.cash + 0.00001) return { ok: false, message: `可用资金不足，本次买入需要 ${fmtMoney(total)}。` };
  state.cash = round2(state.cash - total);
  stock.qty += qty;
  stock.cost = round2(stock.cost + total);
  state.stats.trades += 1;
  if (!options.silent) {
    addLedger('stock', '买', `买入 · ${stock.name}`, `${fmtNum(qty, 0)} 股 @ ${fmtNum(stock.price, 2)} · 费用 ${fmtMoney(fees.total)}`, -total);
  }
  return {
    ok: true, message: `买入 ${stock.name} ${fmtNum(qty, 0)} 股，共支出 ${fmtMoney(total)}。`,
    amount, fee: fees.total, total, cashDelta: -total, qty
  };
}

function executeSellStock(stockId, qty, options = {}) {
  const stock = getAsset('stock', stockId);
  if (!stock) return { ok: false, message: '找不到这只股票。' };
  if (!Number.isInteger(qty) || qty <= 0 || qty % 100 !== 0) return { ok: false, message: '股票数量必须是 100 股的整数倍。' };
  if (qty > stock.qty) return { ok: false, message: `可卖持仓不足，当前持有 ${fmtNum(stock.qty, 0)} 股。` };
  const amount = round2(stock.price * qty);
  const fees = stockFeeParts(stock, 'sell', amount);
  const net = round2(amount - fees.total);
  const avgCost = stock.cost / stock.qty;
  const costOut = round2(avgCost * qty);
  const pnl = round2(net - costOut);
  stock.qty -= qty;
  stock.cost = stock.qty > 0 ? round2(Math.max(0, stock.cost - costOut)) : 0;
  stock.realized = round2((stock.realized || 0) + pnl);
  state.cash = round2(state.cash + net);
  state.stats.trades += 1;
  if (!options.silent) {
    addLedger('stock', '卖', `卖出 · ${stock.name}`, `${fmtNum(qty, 0)} 股 @ ${fmtNum(stock.price, 2)} · 费用 ${fmtMoney(fees.total)} · 实现盈亏 ${fmtSignedMoney(pnl)}`, net, pnl >= 0 ? 'good' : 'neutral');
  }
  return {
    ok: true, message: `卖出 ${stock.name} ${fmtNum(qty, 0)} 股，到账 ${fmtMoney(net)}，实现盈亏 ${fmtSignedMoney(pnl)}。`,
    amount, fee: fees.total, net, pnl, cashDelta: net, qty
  };
}

/* ---------- 期货保证金与交易 ---------- */
function marginPerLot(future, price = future.price) {
  return round2(price * future.multiplier * future.marginRate);
}

function openFeeTotal(future, qty) {
  return round2(future.fee * qty);
}

function maxOpenContracts(future) {
  if (!future || future.price <= 0 || state.cash <= 0) return 0;
  const perLot = marginPerLot(future) + future.fee;
  if (perLot <= 0) return 0;
  return Math.max(0, Math.floor((state.cash + 0.00001) / perLot));
}

function liquidationPrice(future, side, avgPrice) {
  const buffer = future.marginRate * (1 - CFG.maintenanceRate);
  const raw = avgPrice * (side === 'long' ? 1 - buffer : 1 + buffer);
  return roundAssetPrice(future, raw);
}

function executeOpenFuture(futureId, side, qty, options = {}) {
  const future = getAsset('future', futureId);
  if (!future) return { ok: false, message: '找不到这个期货合约。' };
  if (!['long', 'short'].includes(side)) return { ok: false, message: '请选择做多或做空。' };
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, message: '手数必须是正整数。' };
  const margin = marginPerLot(future);
  const marginTotal = round2(margin * qty);
  const fee = openFeeTotal(future, qty);
  const total = round2(marginTotal + fee);
  if (total > state.cash + 0.00001) return { ok: false, message: `可用现金不足，开仓 ${qty} 手需要保证金和手续费共 ${fmtMoney(total)}。` };

  state.cash = round2(state.cash - total);
  future.realized = round2((future.realized || 0) - fee);
  const existing = future.positions[side];
  if (existing) {
    const newQty = existing.qty + qty;
    existing.avgPrice = (existing.avgPrice * existing.qty + future.price * qty) / newQty;
    existing.margin = round2(existing.margin + marginTotal);
    existing.qty = newQty;
    existing.openedDay = existing.openedDay || state.day;
  } else {
    future.positions[side] = { qty, avgPrice: future.price, margin: marginTotal, openedDay: state.day };
  }
  state.stats.trades += 1;
  if (!options.silent) {
    addLedger('future', side === 'long' ? '多' : '空', `${side === 'long' ? '开多' : '开空'} · ${future.name}`,
      `${qty} 手 @ ${fmtNum(future.price, future.digits)} · 保证金 ${fmtMoney(marginTotal)} · 手续费 ${fmtMoney(fee)}`,
      -total, side === 'long' ? 'neutral' : 'good');
  }
  return {
    ok: true,
    message: `${side === 'long' ? '开多' : '开空'} ${future.name} ${qty} 手，占用保证金 ${fmtMoney(marginTotal)}。`,
    marginPerLot: margin, marginTotal, fee, total, cashDelta: -total, qty
  };
}

function executeCloseFuture(futureId, side, qty, options = {}) {
  const future = getAsset('future', futureId);
  if (!future) return { ok: false, message: '找不到这个期货合约。' };
  const position = future.positions[side];
  if (!position) return { ok: false, message: `当前没有${side === 'long' ? '多' : '空'}头持仓。` };
  if (!Number.isInteger(qty) || qty <= 0 || qty > position.qty) return { ok: false, message: `平仓手数不正确，当前持有 ${position.qty} 手。` };
  const exitPrice = options.price ?? future.price;
  const direction = side === 'long' ? 1 : -1;
  const pnl = round2(direction * (exitPrice - position.avgPrice) * future.multiplier * qty);
  const marginPart = round2(position.margin * qty / position.qty);
  const feeTotal = round2(future.fee * qty);
  const released = round2(Math.max(0, marginPart + pnl - feeTotal));
  state.cash = round2(state.cash + released);
  future.realized = round2((future.realized || 0) + released - marginPart);
  if (qty === position.qty) future.positions[side] = null;
  else {
    position.qty -= qty;
    position.margin = round2(position.margin - marginPart);
  }
  state.stats.trades += 1;
  const economicPnl = round2(pnl - feeTotal);
  if (!options.silent) {
    addLedger('future', '平', `${side === 'long' ? '平多' : '平空'} · ${future.name}`,
      `${qty} 手 @ ${fmtNum(exitPrice, future.digits)} · 实现盈亏 ${fmtSignedMoney(economicPnl)} · 手续费 ${fmtMoney(feeTotal)}`,
      released, economicPnl >= 0 ? 'good' : 'danger');
  }
  return {
    ok: true,
    message: `平${side === 'long' ? '多' : '空'} ${future.name} ${qty} 手，实现盈亏 ${fmtSignedMoney(economicPnl)}，释放资金 ${fmtMoney(released)}。`,
    exitPrice, pnl: economicPnl, grossPnl: pnl, fee: feeTotal, marginPart, released, cashDelta: released, qty, side
  };
}

/* ---------- 储蓄与借款 ---------- */
function executeBankDeposit(amount) {
  const value = round2(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, message: '请输入有效的存入金额。' };
  if (value > state.cash + 0.00001) return { ok: false, message: '可用现金不足，无法存入。' };
  state.cash = round2(state.cash - value);
  state.bank = round2(state.bank + value);
  addLedger('bank', '存', '存入储蓄账户', `日利率 ${(CFG.bankRate * 100).toFixed(3)}%，随存随取。`, -value, 'good');
  return { ok: true, message: `已将 ${fmtMoney(value)} 转入储蓄账户。`, amount: value };
}

function executeBankWithdraw(amount) {
  const value = round2(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, message: '请输入有效的取出金额。' };
  if (value > state.bank + 0.00001) return { ok: false, message: '储蓄余额不足。' };
  state.bank = round2(state.bank - value);
  state.cash = round2(state.cash + value);
  addLedger('bank', '取', '从储蓄账户取出', '资金已回到可用现金。', value, 'neutral');
  return { ok: true, message: `已从储蓄账户取出 ${fmtMoney(value)}。`, amount: value };
}

function executeBorrowLoan(productId, amount) {
  const product = LOAN_MAP[productId];
  if (!product) return { ok: false, message: '找不到这个借款产品。' };
  if (state.loans.some(loan => loan.overdue)) return { ok: false, message: '有借款逾期未还，新增借款已冻结。请先归还逾期借款。' };
  const value = round2(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, message: '请输入有效的借款金额。' };
  if (value < product.min) return { ok: false, message: `「${product.name}」最低起借 ${fmtMoney(product.min, 0)}。` };
  if (Math.abs(value / product.step - Math.round(value / product.step)) > 1e-7) {
    return { ok: false, message: `借款金额需为 ${fmtMoney(product.step, 0)} 的整数倍。` };
  }
  const available = availableCredit();
  if (value > available + 0.00001) return { ok: false, message: `可借额度不足，当前最多可借 ${fmtMoney(available)}。` };
  const loan = {
    id: ++state.loanSeq,
    product: product.id,
    principal: value,
    accrued: 0,
    rate: product.rate,
    term: product.term,
    startDay: state.day,
    dueDay: product.term ? state.day + product.term : null,
    overdue: false
  };
  state.loans.push(loan);
  state.cash = round2(state.cash + value);
  addLedger('loan', '借', `借入 · ${product.name}`,
    `日息 ${(product.rate * 100).toFixed(3)}% · ${product.term ? `${product.term} 天后到期` : '无固定到期日，随借随还'}`,
    value, 'gold');
  return { ok: true, message: `${fmtMoney(value)} 已到账，${product.term ? `将在第 ${loan.dueDay} 交易日到期。` : '可以随时归还。'}`, loan, amount: value };
}

function applyLoanPayment(loan, amount) {
  const total = loanTotal(loan);
  const pay = round2(Math.min(amount, total));
  const interestPaid = round2(Math.min(loan.accrued, pay));
  loan.accrued = round2(Math.max(0, loan.accrued - interestPaid));
  const principalPaid = round2(Math.min(loan.principal, pay - interestPaid));
  loan.principal = round2(Math.max(0, loan.principal - principalPaid));
  let closed = false;
  if (loan.principal <= 0.009 && loan.accrued <= 0.009) {
    loan.principal = 0;
    loan.accrued = 0;
    state.loans = state.loans.filter(item => item.id !== loan.id);
    closed = true;
  }
  return { interestPaid, principalPaid, paid: round2(interestPaid + principalPaid), closed, remaining: closed ? 0 : loanTotal(loan) };
}

function repayLoanById(loanId, amount, options = {}) {
  const loan = state.loans.find(item => item.id === Number(loanId));
  if (!loan) return { ok: false, message: '这笔借款已经结清或不存在。' };
  const total = loanTotal(loan);
  let value = round2(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, message: '请输入有效的还款金额。' };
  if (value > state.cash + 0.00001) return { ok: false, message: `可用现金不足，当前可用 ${fmtMoney(state.cash)}。` };
  value = round2(Math.min(value, total));
  const product = LOAN_MAP[loan.product];
  state.cash = round2(state.cash - value);
  const result = applyLoanPayment(loan, value);
  if (!options.silent) {
    const detail = result.closed
      ? `本金 ${fmtMoney(result.principalPaid)} + 利息 ${fmtMoney(result.interestPaid)} · 已结清`
      : `归还本金 ${fmtMoney(result.principalPaid)} + 利息 ${fmtMoney(result.interestPaid)} · 剩余本金 ${fmtMoney(loan.principal)}`;
    addLedger('loan', '还', `还款 · ${product.name}`, detail, -result.paid, 'good');
  }
  return {
    ok: true,
    message: result.closed
      ? `已结清「${product.name}」，本次支付 ${fmtMoney(result.paid)}。`
      : `已还款 ${fmtMoney(result.paid)}，剩余应还 ${fmtMoney(result.remaining)}。`,
    paid: result.paid, closed: result.closed, principalPaid: result.principalPaid, interestPaid: result.interestPaid, remaining: result.remaining, cashDelta: -result.paid
  };
}

function repayAllLoans() {
  if (!state.loans.length) return { ok: false, count: 0, message: '当前没有需要归还的借款。' };
  const sorted = [...state.loans].sort((a, b) => {
    const aDue = a.dueDay ?? Number.MAX_SAFE_INTEGER;
    const bDue = b.dueDay ?? Number.MAX_SAFE_INTEGER;
    return aDue - bDue || loanTotal(a) - loanTotal(b);
  });
  let count = 0;
  let totalPaid = 0;
  for (const loan of sorted) {
    if (!state.loans.some(item => item.id === loan.id)) continue;
    const total = loanTotal(loan);
    if (state.cash + 0.00001 < total) continue;
    const result = repayLoanById(loan.id, total, { silent: true });
    if (result.ok) {
      count += 1;
      totalPaid = round2(totalPaid + result.paid);
    }
  }
  if (!count) return { ok: false, count: 0, message: '可用现金不足以结清任何一笔借款。' };
  addLedger('loan', '还', `批量结清 ${count} 笔借款`, '按到期日优先，用可用现金结清。', -totalPaid, 'good');
  return { ok: true, count, totalPaid, message: `已结清 ${count} 笔借款，共支付 ${fmtMoney(totalPaid)}。` };
}

/* ---------- 自动补足现金 ---------- */
function raiseCash(needAmount, alerts) {
  let need = round2(needAmount);
  let raised = 0;
  const note = (text) => { if (alerts) alerts.push(text); };

  if (need > 0 && state.bank > 0.009) {
    const take = round2(Math.min(state.bank, need));
    state.bank = round2(state.bank - take);
    state.cash = round2(state.cash + take);
    raised = round2(raised + take);
    need = round2(need - take);
    addLedger('bank', '取', '自动取用储蓄', '借款到期，优先从储蓄账户补足还款现金。', take, 'neutral');
  }

  if (need > 0) {
    const stocks = state.stocks.filter(stock => stock.qty > 0).sort((a, b) => b.qty * b.price - a.qty * a.price);
    for (const stock of stocks) {
      if (need <= 0) break;
      const lots = Math.ceil(need / (stock.price * 100));
      const qty = Math.min(stock.qty, Math.max(100, lots * 100));
      const result = executeSellStock(stock.id, qty, { silent: true });
      if (result.ok) {
        raised = round2(raised + result.net);
        need = round2(need - result.net);
        addLedger('danger', '卖', `到期变现 · ${stock.name}`, `自动卖出 ${fmtNum(qty, 0)} 股，净到账 ${fmtMoney(result.net)}。`, result.net, 'neutral');
        note(`自动卖出 ${stock.name} ${fmtNum(qty, 0)} 股`);
      }
    }
  }

  if (need > 0) {
    for (const future of state.futures) {
      for (const side of ['long', 'short']) {
        if (need <= 0) break;
        const position = future.positions[side];
        if (!position) continue;
        const perContract = position.margin / position.qty + (side === 'long' ? 1 : -1) * (future.price - position.avgPrice) * future.multiplier - future.fee;
        let qty = position.qty;
        if (perContract > 0) qty = Math.min(position.qty, Math.max(1, Math.ceil(need / perContract)));
        const result = executeCloseFuture(future.id, side, qty, { silent: true });
        if (result.ok) {
          raised = round2(raised + result.released);
          need = round2(need - result.released);
          addLedger('danger', '平', `到期变现 · 平${side === 'long' ? '多' : '空'} ${future.name}`, `${qty} 手，释放资金 ${fmtMoney(result.released)}。`, result.released, 'neutral');
          note(`自动平${side === 'long' ? '多' : '空'} ${future.name} ${qty} 手`);
        }
      }
    }
  }

  return { raised: round2(raised), shortfall: round2(Math.max(0, need)) };
}

/* ---------- 每日利息与到期处理 ---------- */
function accrueLoanInterest() {
  let total = 0;
  for (const loan of state.loans) {
    const rate = loan.overdue ? CFG.overdueRate : loan.rate;
    const interest = round2(loan.principal * rate);
    loan.accrued = round2(loan.accrued + interest);
    total = round2(total + interest);
  }
  return total;
}

function settleDueLoans(alerts) {
  const due = state.loans
    .filter(loan => loan.dueDay !== null && loan.dueDay <= state.day && !loan.overdue)
    .sort((a, b) => a.dueDay - b.dueDay || a.id - b.id);
  for (const loan of due) {
    const product = LOAN_MAP[loan.product];
    if (state.cash + 0.00001 < loanTotal(loan)) raiseCash(loanTotal(loan) - state.cash, alerts);
    if (state.cash + 0.00001 >= loanTotal(loan)) {
      const total = loanTotal(loan);
      state.cash = round2(state.cash - total);
      applyLoanPayment(loan, total);
      addLedger('loan', '扣', `到期自动扣款 · ${product.name}`, `借款期限届满，已自动偿还本息 ${fmtMoney(total)}。`, -total, 'gold');
      alerts.push(`「${product.name}」到期，已自动扣还 ${fmtMoney(total)}`);
    } else {
      const paid = round2(Math.max(0, state.cash));
      if (paid > 0) {
        state.cash = 0;
        applyLoanPayment(loan, paid);
      }
      if (state.loans.some(item => item.id === loan.id)) {
        loan.overdue = true;
        addLedger('danger', '逾', `借款逾期 · ${product.name}`, `到期未能足额偿还，剩余应还 ${fmtMoney(loanTotal(loan))}。逾期利率按 0.08%/日计。`, 0, 'danger');
        alerts.push(`「${product.name}」到期未能足额偿还，已进入逾期状态`);
      }
    }
  }
}

/* ---------- 市场模拟 ---------- */
function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function chooseNextRegime() {
  const current = state.macro.id;
  let candidates = Object.values(REGIMES).filter(regime => regime.id !== current);
  if (state.day < 6) candidates = candidates.filter(regime => regime.id !== 'crisis');
  if (current === 'crisis') candidates = candidates.filter(regime => !['mania', 'riskoff'].includes(regime.id));
  const weights = candidates.map(regime => {
    let weight = regime.weight;
    if (current === 'crisis' && regime.id === 'recovery') weight += 14;
    if (current === 'mania' && regime.id === 'riskoff') weight += 6;
    return weight;
  });
  const total = weights.reduce((sum, value) => sum + value, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

function rollMacroRegime() {
  const regime = chooseNextRegime();
  state.macro = {
    id: regime.id, name: regime.name, label: regime.label, glyph: regime.glyph,
    drift: regime.drift, vol: regime.vol, tone: regime.tone,
    daysLeft: randInt(regime.minDays, regime.maxDays), age: 1, sinceDay: state.day
  };
  addNews({
    kind: 'macro', tag: '阶段', title: `市场阶段切换：${regime.name}｜${regime.label}`,
    detail: `${regime.newsDetail} 新的阶段环境已经开始，旧地图未必还能用。`,
    impact: 0, tone: regime.tone
  });
  return regime;
}

function drawMacroShock(switched) {
  if (switched || Math.random() >= 0.22) return 0;
  const dir = Math.random() < 0.5 ? 'up' : 'down';
  const definition = pick(MACRO_EVENTS[dir]);
  const shock = rand(definition.min, definition.max);
  addNews({ kind: 'macro', tag: '宏观', title: definition.title, detail: definition.detail, impact: shock });
  return shock;
}

function resolveRumors(rumorDeltas, unavailableKeys) {
  const currentRumors = state.rumors || [];
  const stillPending = [];
  for (const rumor of currentRumors) {
    if (rumor.resolveDay > state.day) {
      stillPending.push(rumor);
      continue;
    }
    const delta = rumor.confirmed ? rumor.applied * 0.55 : -rumor.applied * 0.85;
    if (!rumorDeltas[rumor.type]) rumorDeltas[rumor.type] = {};
    rumorDeltas[rumor.type][rumor.id] = (rumorDeltas[rumor.type][rumor.id] || 0) + delta;
    addNews({
      kind: rumor.type,
      tag: rumor.confirmed ? '已证实' : '已辟谣',
      assetType: rumor.type, assetId: rumor.id,
      title: rumor.title,
      detail: rumor.confirmed
        ? '此前流传的消息得到进一步确认，资金继续沿着这个方向定价。'
        : '相关方否认了此前传闻，价格回吐了大部分脉冲。传闻交易的风险就在这里。',
      impact: delta, rumor: true, resolved: true
    });
  }
  state.rumors = stillPending.slice(-20);
}

function drawAssetEvents(type, maxCount, probability, evDeltas, unavailableKeys) {
  const assets = type === 'stock' ? state.stocks : state.futures;
  const pool = shuffled(assets.filter(asset => !unavailableKeys.has(`${type}:${asset.id}`)));
  let count = Math.random() < probability ? (Math.random() < 0.22 ? 2 : 1) : 0;
  count = Math.min(count, maxCount, pool.length);
  for (let i = 0; i < count; i++) {
    const asset = pool[i];
    const direction = Math.random() < 0.55 ? 'up' : 'down';
    const definition = pick(asset.events[direction]);
    const isRumor = Math.random() < 0.26;
    let applied = rand(definition.min, definition.max);
    if (isRumor) applied *= 0.72;
    const title = fillTemplate(definition.title, asset);
    const detail = fillTemplate(definition.detail, asset);
    evDeltas[asset.id] = (evDeltas[asset.id] || 0) + applied;
    unavailableKeys.add(`${type}:${asset.id}`);
    if (isRumor) {
      state.rumors.push({
        type, id: asset.id, applied, title, tone: toneOf(applied),
        resolveDay: state.day + 1, confirmed: Math.random() < 0.56
      });
      addNews({
        kind: type, tag: '传闻', assetType: type, assetId: asset.id,
        title,
        detail: `市场流传但尚未证实：${detail} 明天见分晓，别把传闻当事实。`,
        impact: applied, rumor: true
      });
    } else {
      addNews({
        kind: type, tag: asset.sector, assetType: type, assetId: asset.id,
        title, detail, impact: applied
      });
    }
  }
}

function makeNextCandle(asset, type, move, marketReturn) {
  const prev = asset.price;
  const close = roundAssetPrice(asset, prev * (1 + move));
  const openGap = clamp(randn() * asset.vol * 0.20 + marketReturn * 0.14, -0.024, 0.024);
  const open = roundAssetPrice(asset, prev * (1 + openGap));
  const wick = (Math.abs(randn()) * 0.55 + 0.30) * asset.vol;
  let high = roundAssetPrice(asset, Math.max(open, close) * (1 + wick * rand(0.22, 0.86)));
  let low = roundAssetPrice(asset, Math.min(open, close) * (1 - wick * rand(0.22, 0.86)));
  high = Math.max(high, open, close);
  low = Math.max(asset.tick || 0.01, Math.min(low, open, close));
  const volume = Math.max(1, Math.round(asset.baseVolume * rand(0.68, 1.42) * (1 + Math.abs(move) * 7)));
  return { day: state.day, open, high, low, close, volume };
}

function liquidatePositions(future, candle, alerts) {
  for (const side of ['long', 'short']) {
    const position = future.positions[side];
    if (!position) continue;
    const trigger = liquidationPrice(future, side, position.avgPrice);
    const hit = side === 'long' ? candle.low <= trigger : candle.high >= trigger;
    if (!hit) continue;
    const marginBefore = position.margin;
    const qty = position.qty;
    const result = executeCloseFuture(future.id, side, qty, { price: trigger, silent: true, liquidation: true });
    if (!result.ok) continue;
    const loss = round2(Math.max(0, marginBefore - result.released));
    addLedger('danger', '爆', `强制平仓 · ${future.name}${side === 'long' ? '多' : '空'}单`,
      `${qty} 手 @ 强平价 ${fmtNum(trigger, future.digits)}，保证金损失 ${fmtMoney(loss)}。`,
      -loss, 'danger');
    if (alerts) alerts.push(`${future.name}${side === 'long' ? '多单' : '空单'}触发强平，保证金损失 ${fmtMoney(loss)}`);
  }
}

function marketBreadth() {
  let up = 0, down = 0, flat = 0, totalMove = 0;
  for (const stock of state.stocks) {
    const move = latestMove(stock);
    totalMove += move;
    if (move > 0.00005) up += 1;
    else if (move < -0.00005) down += 1;
    else flat += 1;
  }
  return { up, down, flat, avg: totalMove / state.stocks.length };
}

/* ---------- 推进交易日 ---------- */
function advanceDay() {
  if (!state || state.ended) return { ok: false, bankrupt: false, victory: false, alerts: [], message: '本局已结束，请重新开始。' };
  const alerts = [];
  const outcome = { ok: true, alerts, bankrupt: false, victory: false, day: state.day };

  state.day += 1;
  outcome.day = state.day;

  /* 1. 宏观阶段与冲击 */
  let switched = false;
  if (state.macro.daysLeft <= 0) {
    rollMacroRegime();
    switched = true;
  } else {
    state.macro.daysLeft -= 1;
    state.macro.age += 1;
  }
  const macroShock = drawMacroShock(switched);
  const marketReturn = state.macro.drift + randn() * 0.0082 * state.macro.vol + macroShock;

  /* 2. 谣言兑现与新的个体事件 */
  const rumorDeltas = { stock: {}, future: {} };
  const evDeltas = { stock: {}, future: {} };
  const unavailableKeys = new Set((state.rumors || []).map(rumor => `${rumor.type}:${rumor.id}`));
  resolveRumors(rumorDeltas, unavailableKeys);
  drawAssetEvents('stock', 2, 0.55, evDeltas.stock, unavailableKeys);
  drawAssetEvents('future', 2, 0.48, evDeltas.future, unavailableKeys);

  /* 3. 股票定价 */
  const previousCloses = new Map();
  for (const stock of state.stocks) {
    previousCloses.set(stock.id, stock.price);
    const move = clamp(
      stock.beta * marketReturn + randn() * stock.vol + (evDeltas.stock[stock.id] || 0) + (rumorDeltas.stock[stock.id] || 0),
      -0.10, 0.10
    );
    const candle = makeNextCandle(stock, 'stock', move, marketReturn);
    stock.price = candle.close;
    stock.candles.push(candle);
    if (stock.candles.length > CFG.maxHistory) stock.candles.shift();
  }

  /* 4. 期货定价与盘中强平 */
  for (const future of state.futures) {
    const move = clamp(
      future.beta * marketReturn * 0.95 + randn() * future.vol + (evDeltas.future[future.id] || 0) + (rumorDeltas.future[future.id] || 0),
      -future.limit, future.limit
    );
    const candle = makeNextCandle(future, 'future', move, marketReturn);
    future.price = candle.close;
    future.candles.push(candle);
    if (future.candles.length > CFG.maxHistory) future.candles.shift();
    liquidatePositions(future, candle, alerts);
  }

  /* 5. 指数 */
  let averageMove = 0;
  for (const stock of state.stocks) {
    averageMove += stock.price / previousCloses.get(stock.id) - 1;
  }
  averageMove /= state.stocks.length;
  state.index = round2(state.index * (1 + averageMove));
  state.indexHistory.push(state.index);
  if (state.indexHistory.length > CFG.maxIndexHistory) state.indexHistory.shift();

  /* 6. 储蓄利息、借款利息、到期扣款 */
  if (state.bank > 0) state.bank = round2(state.bank + state.bank * CFG.bankRate);
  accrueLoanInterest();
  settleDueLoans(alerts);

  /* 7. 净值记录与结局判定 */
  const nw = netWorth();
  state.equity.push({ day: state.day, value: nw });
  if (state.equity.length > 2000) state.equity.splice(0, state.equity.length - 2000);
  state.stats.maxNetWorth = Math.max(state.stats.maxNetWorth || state.startCash, nw);
  let peak = state.startCash;
  for (const point of state.equity) {
    if (point.value > peak) peak = point.value;
  }
  if (peak > 0) state.stats.maxDrawdown = Math.max(state.stats.maxDrawdown || 0, (peak - nw) / peak);

  if (nw < 0) {
    state.ended = true;
    state.endReason = 'bankrupt';
    outcome.bankrupt = true;
    return outcome;
  }
  if (!state.won && nw >= state.target) {
    state.won = true;
    outcome.victory = true;
  }
  return outcome;
}
