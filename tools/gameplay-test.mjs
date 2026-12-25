import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchPage } from './cdp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(path.join(root, 'nima-exchange.html')).href;
const page = await launchPage({ width: 1440, height: 1000, url, port: 9352 });
const failures = [];
let passed = 0;
const check = (condition, label, extra = '') => {
  if (condition) { passed += 1; console.log(`  ok  ${label}`); }
  else { failures.push(`${label}${extra ? ` — ${extra}` : ''}`); console.log(`FAIL  ${label}${extra ? ` — ${extra}` : ''}`); }
};
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
const r2 = value => Math.round((value + Number.EPSILON) * 100) / 100;
const ev = expression => page.evaluate(expression);
const click = selector => ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
const reloadFresh = async () => {
  await ev('stopAuto(); state.started = false; localStorage.removeItem(CFG.saveKey)');
  await page.reload();
  await page.sleep(250);
  await click('[data-modal-action="start"]');
  await page.sleep(250);
};
const setInput = async (selector, value) => {
  await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(String(value))}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.sleep(60);
};

try {
  console.log('\n[A] 首次进入');
  check(await ev('isModalOpen() && modalContext.type === "welcome"'), '首次打开显示欢迎页');
  const initial = await ev('({ started: state.started, nw: netWorth(), assets: totalAssets(), debt: totalDebt(), limit: creditLimit(), cash: state.cash, stocks: state.stocks.length, futures: state.futures.length, modal: document.getElementById("modalRoot").classList.contains("open") })');
  check(initial.started === false && initial.modal, '欢迎页未关闭前尚未开始');
  check(initial.nw === 1000000 && initial.assets === 1000000 && initial.debt === 0 && initial.limit === 1000000, '初始资产负债表正确');
  check(initial.stocks === 6 && initial.futures === 5, '资产数量为 6 只股票 + 5 个期货合约');
  await page.realClick('[data-modal-action="start"]');
  await page.sleep(250);
  check(await ev('state.started === true && !isModalOpen()'), '点击“进入交易大厅”后关闭欢迎页');
  check((await ev('document.getElementById("hNet").textContent')).includes('1,000,000.00'), '顶栏净资产更新');
  check((await ev('document.getElementById("chartName").textContent')) === '星河科技', '行情页默认选中星河科技');
  check((await ev('document.querySelectorAll("#priceChart").length')) === 1, '价格图表画布存在');

  console.log('\n[B] 股票买入、卖出与费用');
  const stockSetup = await ev('(() => { const a = state.stocks[0]; return { cash: state.cash, price: a.price, name: a.name }; })()');
  await click('#ticketSubmit');
  await page.sleep(200);
  let afterBuy = await ev('(() => { const a = state.stocks[0]; return { cash: state.cash, qty: a.qty, cost: a.cost, price: a.price, nw: netWorth(), max: maxBuyStock(a), trades: state.stats.trades, card: !!document.querySelector(".ticket-positions .position-card"), ledger: state.ledger[0].title }; })()');
  check(afterBuy.qty === 100, '默认数量 100 股买入成功');
  check(near(afterBuy.cash, stockSetup.cash - stockSetup.price * 100 - 5), '买入现金扣除成交额和 ¥5 佣金', `${afterBuy.cash}`);
  check(near(afterBuy.cost, stockSetup.price * 100 + 5), '持仓成本包含买入费用');
  check(near(afterBuy.nw, 999995), '买入后净资产仅减少交易费用');
  check(afterBuy.card && afterBuy.trades === 1 && afterBuy.ledger.includes('买入'), '交易后出现持仓卡与流水');

  await click('[data-stock-qty="max"]');
  let maxPreview = await ev('({ value: document.querySelector("#stockQtyInput").value, disabled: document.querySelector("#ticketSubmit").disabled, warning: document.querySelector("#ticketWarning").textContent })');
  check(Number(maxPreview.value) === afterBuy.max, '“最大可买”按 100 股取整', `${maxPreview.value} vs ${afterBuy.max}`);
  check(!maxPreview.disabled && maxPreview.warning === '', '最大可买数量通过校验');
  await setInput('#stockQtyInput', '150');
  let invalidPreview = await ev('({ disabled: document.querySelector("#ticketSubmit").disabled, warning: document.querySelector("#ticketWarning").textContent })');
  check(invalidPreview.disabled && invalidPreview.warning.includes('100 股'), '非整手数量被拦截并给出提示');
  await setInput('#stockQtyInput', '100');

  await click('[data-stock-side="sell"]');
  await page.sleep(120);
  check((await ev('document.querySelector("#stockQtyInput").value')) === '100', '切换到卖出时数量重置为 1 手');
  await click('#ticketSubmit');
  await page.sleep(200);
  let afterSell = await ev('(() => { const a = state.stocks[0]; const toasts = document.querySelectorAll(".toast"); return { cash: state.cash, qty: a.qty, cost: a.cost, nw: netWorth(), trades: state.stats.trades, ledger: state.ledger[0].title, sellDetail: state.ledger[0].detail, toast: toasts[toasts.length - 1]?.innerText || "" }; })()');
  check(afterSell.qty === 0 && afterSell.cost === 0, '当日买入的股票可以当日卖出（T+0）');
  check(near(afterSell.cash, 999985.36), '卖出到账 = 成交额 − 佣金 − 印花税', `${afterSell.cash}`);
  check(near(afterSell.nw, 999985.36), '一次完整买卖后的净资产正确');
  check(afterSell.trades === 2 && afterSell.ledger.includes('卖出') && afterSell.toast.includes('实现盈亏'), '卖出流水与成交通知正确');
  check((await ev('state.stocks[0].realized')) < -14, '已实现盈亏扣除了双边费用');

  console.log('\n[C] 期货开仓、平仓、保证金与强平');
  await reloadFresh();
  await click('[data-market="future"]');
  await page.sleep(200);
  const futureBefore = await ev('(() => { const f = state.futures.find(x => x.id === "gold"); return { price: f.price, cash: state.cash, margin: marginPerLot(f), nw: netWorth(), code: document.getElementById("chartCode").textContent, ticketMode: document.getElementById("ticketMode").textContent }; })()');
  check(futureBefore.code === 'AU2612' && futureBefore.ticketMode.includes('期货'), '切换到期货市场并加载黄金主连');
  await click('#ticketSubmit');
  await page.sleep(200);
  let fOpen = await ev('(() => { const f = state.futures.find(x => x.id === "gold"); const p = f.positions.long; return { qty: p?.qty, avg: p?.avgPrice, margin: p?.margin, price: f.price, cash: state.cash, nw: netWorth(), realized: f.realized, card: !!document.querySelector(".position-card"), cardCount: document.querySelectorAll(".ticket-positions .position-card").length }; })()');
  check(fOpen.qty === 1 && fOpen.margin === futureBefore.margin && fOpen.avg === fOpen.price, '做多 1 手黄金，占用保证金正确');
  check(near(fOpen.cash, futureBefore.cash - futureBefore.margin - 5), '开仓扣除保证金和 ¥5 手续费');
  check(near(fOpen.nw, futureBefore.nw - 5), '开仓后净资产只减少手续费（保证金仍是资产）');
  check(fOpen.card && fOpen.cardCount === 1, '交易台显示多单持仓卡');

  await click('[data-future-qty="3"]');
  await click('#ticketSubmit');
  await page.sleep(200);
  let fAdd = await ev('(() => { const f = state.futures.find(x => x.id === "gold"); const p = f.positions.long; return { qty: p.qty, margin: p.margin, cash: state.cash, nw: netWorth() }; })()');
  check(fAdd.qty === 4 && fAdd.margin === r2(futureBefore.margin * 4), '加仓 3 手后合并为 4 手，保证金按手数累加');
  check(near(fAdd.cash, futureBefore.cash - futureBefore.margin * 4 - 20), '加仓的现金扣减正确');
  check(near(fAdd.nw, futureBefore.nw - 20), '加仓后累计手续费 ¥20');

  await click('[data-future-side="short"]');
  await page.sleep(120);
  await click('#ticketSubmit');
  await page.sleep(200);
  let fHedge = await ev('(() => { const f = state.futures.find(x => x.id === "gold"); return { longQty: f.positions.long?.qty, shortQty: f.positions.short?.qty, cards: document.querySelectorAll(".ticket-positions .position-card").length, nw: netWorth() }; })()');
  check(fHedge.longQty === 4 && fHedge.shortQty === 1 && fHedge.cards === 2, '可以做空，并与多单分开显示');
  check(near(fHedge.nw, 999975), '多空同时持有后总费用为 ¥25');

  await setInput('#futureQtyInput', '2');
  await click('[data-close-future="long"][data-close-mode="ticket"]');
  await page.sleep(200);
  let fPartial = await ev('(() => { const f = state.futures.find(x => x.id === "gold"); return { longQty: f.positions.long?.qty, margin: f.positions.long?.margin, nw: netWorth(), cash: state.cash, shortQty: f.positions.short?.qty }; })()');
  check(fPartial.longQty === 2 && near(fPartial.margin, r2(futureBefore.margin * 2)), '按手数平仓 2 手多单，剩余保证金减半');
  check(fPartial.shortQty === 1 && near(fPartial.nw, 999965), '部分平仓后多单手续费总计 ¥10');
  await click('[data-close-future="short"][data-close-mode="all"]');
  await page.sleep(150);
  await click('[data-close-future="long"][data-close-mode="all"]');
  await page.sleep(200);
  let fClosed = await ev('(() => { const f = state.futures.find(x => x.id === "gold"); return { long: f.positions.long, short: f.positions.short, nw: netWorth(), cash: state.cash, empty: !!document.querySelector(".ticket-positions .empty-mini") }; })()');
  check(fClosed.long === null && fClosed.short === null && fClosed.empty, '全部平仓后持仓清空');
  check(near(fClosed.nw, 999950) && near(fClosed.cash, 999950), '价格未变时，来回 6 手共损耗手续费 ¥50', `${fClosed.nw}`);

  const liqTest = await ev(`(() => {
    const f = getAsset('future', 'oil');
    const before = netWorth(); const beforeCash = state.cash;
    const open = executeOpenFuture('oil', 'long', 1);
    const pos = f.positions.long; const margin = pos.margin; const avg = pos.avgPrice;
    const trigger = liquidationPrice(f, 'long', avg); const alerts = [];
    liquidatePositions(f, { low: trigger - 1, high: avg * 1.02 }, alerts);
    return { open: open.ok, margin, trigger, posAfter: f.positions.long, alerts, cashChange: state.cash - beforeCash, nwChange: netWorth() - before, lastLedger: state.ledger[0].title, ledgerIcon: state.ledger[0].icon };
  })()`);
  check(liqTest.open && liqTest.posAfter === null, '盘中最低价触及强平价时多头被强平');
  check(liqTest.alerts.length === 1 && liqTest.alerts[0].includes('强平'), '强平产生明确告警');
  check(liqTest.nwChange < 0 && liqTest.nwChange >= -liqTest.margin - 20, '强平亏损不超过该笔保证金加手续费');
  check(liqTest.lastLedger.includes('强制平仓') && liqTest.ledgerIcon === '爆', '强平写入流水');

  const noLiq = await ev(`(() => {
    const f = getAsset('future', 'copper'); executeOpenFuture('copper', 'short', 1);
    const avg = f.positions.short.avgPrice; const alerts = [];
    liquidatePositions(f, { high: avg * 1.01, low: avg * 0.99 }, alerts);
    return { stillOpen: !!f.positions.short, alerts: alerts.length };
  })()`);
  check(noLiq.stillOpen && noLiq.alerts === 0, '未触及强平价时不会被误强平');

  console.log('\n[D] 借款、利息、还款与到期');
  await reloadFresh();
  await ev('switchView("finance")');
  await page.sleep(200);
  const borrowUi = await ev('(() => ({ cash: state.cash, nw: netWorth(), limit: creditLimit(), available: availableCredit(), status: creditStatus().label }))()');
  await click('[data-loan-apply="flex"]');
  await page.sleep(200);
  let flex = await ev('(() => ({ loans: state.loans.length, principal: state.loans[0]?.principal, rate: state.loans[0]?.rate, cash: state.cash, nw: netWorth(), available: availableCredit(), limit: creditLimit(), row: !!document.querySelector(".loan-row"), count: document.getElementById("loanCount").textContent }))()');
  check(flex.loans === 1 && flex.principal === 100000 && flex.rate === 0.00045, '随借随还借入 ¥100,000');
  check(near(flex.cash, borrowUi.cash + 100000) && near(flex.nw, borrowUi.nw), '借款到账但净资产不变');
  check(near(flex.available, 900000) && near(flex.limit, 1000000), '可借额度随负债下降');
  check(flex.row && flex.count === '1', '融资页显示借款记录');

  await page.key('n');
  await page.sleep(250);
  let day2 = await ev('({ day: state.day, accrued: state.loans[0].accrued, nw: netWorth(), header: document.getElementById("hNet").textContent, ledger: state.ledger[0].title })');
  check(day2.day === 2 && near(day2.accrued, 45), '按 N 进入下一日后，随借随还计提 1 日利息 ¥45');
  check(near(day2.nw, 999955) && day2.header.includes('999,955.00'), '利息计入负债并降低净资产');

  await setInput('#savingsAmount', '50000');
  await click('[data-bank-action="deposit"]');
  await page.sleep(180);
  let bank = await ev('({ cash: state.cash, bank: state.bank, nw: netWorth() })');
  check(near(bank.cash, 1050000) && near(bank.bank, 50000) && near(bank.nw, 999955), '存入储蓄只改变资产结构，不改变净资产');
  await page.key('n');
  await page.sleep(250);
  let day3 = await ev('({ day: state.day, bank: state.bank, accrued: state.loans[0].accrued, nw: netWorth() })');
  check(day3.day === 3 && near(day3.bank, 50005) && near(day3.accrued, 90), '储蓄每日计息 ¥5，借款每日计息 ¥45');
  check(near(day3.nw, 999915), '第三日净资产 = 100 万 − 累计利息 $90 + 储蓄利息 $5');

  await click('[data-open-repay="1"]');
  await page.sleep(180);
  check(await ev('isModalOpen() && modalContext.type === "repay" && modalContext.loanId === 1'), '点击还款打开对应借款的弹窗');
  await click('[data-repay-fill="interest"]');
  await page.sleep(80);
  check((await ev('document.querySelector("#repayInput").value')) === '90', '“仅还利息”填入应计利息');
  await click('[data-modal-action="repay-confirm"]');
  await page.sleep(220);
  let paidInterest = await ev('({ loans: state.loans.length, accrued: state.loans[0]?.accrued, principal: state.loans[0]?.principal, cash: state.cash, nw: netWorth(), modal: isModalOpen() })');
  check(paidInterest.loans === 1 && near(paidInterest.accrued, 0) && near(paidInterest.principal, 100000), '还款先冲抵应计利息，本金不变');
  check(near(paidInterest.cash, 1049910) && near(paidInterest.nw, 999915) && !paidInterest.modal, '还息减少现金但不改变净资产');

  await click('[data-open-repay="1"]');
  await page.sleep(150);
  await click('[data-repay-fill="total"]');
  await click('[data-modal-action="repay-confirm"]');
  await page.sleep(220);
  let paidAll = await ev('({ loans: state.loans.length, cash: state.cash, bank: state.bank, nw: netWorth(), empty: !!document.querySelector(".loan-empty"), repayDisabled: document.getElementById("btnRepayAll").disabled })');
  check(paidAll.loans === 0 && near(paidAll.cash, 949910), '“全部结清”归还剩余本金并关闭借款');
  check(near(paidAll.nw, paidAll.cash + paidAll.bank), '结清后负债为零，净资产不变');
  check(paidAll.empty && paidAll.repayDisabled, '无借款时显示空态并禁用全部结清');

  await reloadFresh();
  const directLimit = await ev('(() => { const first = executeBorrowLoan("flex", 1000000); const available = availableCredit(); const second = executeBorrowLoan("flex", 1000); return { first: first.ok, available, debt: totalDebt(), nw: netWorth(), second: second.ok, message: second.message }; })()');
  check(directLimit.first && near(directLimit.debt, 1000000) && near(directLimit.available, 0) && !directLimit.second, '总授信以净资产为上限，额度用尽后拒绝新增借款');

  await reloadFresh();
  await ev('switchView("finance")');
  await click('[data-loan-apply="flex"]');
  await page.sleep(160);
  await click('[data-loan-apply="turn"]');
  await page.sleep(160);
  let twoLoans = await ev('({ count: state.loans.length, due: state.loans.find(l => l.product === "turn")?.dueDay, cash: state.cash, day: state.day })');
  check(twoLoans.count === 2 && twoLoans.due === 31, '同时借入灵活贷与 30 日周转，起息日和到期日正确');
  const dueResult = await ev('(() => { const alerts=[]; for (let i=0; i<30; i++) { const o=advanceDay(); if(!o.ok) return { error:"advance failed", day:state.day }; alerts.push(...o.alerts); } return { day:state.day, loans: state.loans.map(l => ({ product:l.product, principal:l.principal, accrued:l.accrued, overdue:l.overdue })), cash: state.cash, nw: netWorth(), autoCharged: state.ledger.some(x => x.title.includes("到期自动扣款") && x.title.includes("30日周转")), alerts: alerts.filter(x => x.includes("到期")).length }; })()');
  check(dueResult.day === 31 && dueResult.loans.length === 1 && dueResult.loans[0].product === 'flex', '第 31 日 30 日周转自动结清，只留灵活贷');
  check(near(dueResult.loans[0].accrued, 1350) && near(dueResult.cash, 1099040), '到期自动扣本息 ¥100,960，其余借款继续按日计息');
  check(near(dueResult.nw, 997690) && dueResult.autoCharged && dueResult.alerts === 1, '到期扣款写入流水，净资产 = 100 万 − 两笔利息');

  const autoCash = await ev(`(() => {
    state.cash = 0; state.bank = 0;
    const a = getAsset('stock', 'xinghe'); a.qty = 2000; a.cost = round2(2000 * a.price);
    state.loans = [{ id: 77, product: 'turn', principal: 100000, accrued: 0, rate: 0.00032, term: 30, startDay: 1, dueDay: state.day + 1, overdue: false }];
    const out = advanceDay();
    return { loans: state.loans.length, qty: a.qty, cash: state.cash, alerts: out.alerts.join(' | '), autoSold: state.ledger.some(x => x.title.includes('到期变现')) && state.ledger.some(x => x.icon === '卖'), autoPaid: state.ledger.some(x => x.title.includes('到期自动扣款')), nw: netWorth(), ended: state.ended };
  })()`);
  check(autoCash.loans === 0 && autoCash.qty < 2000 && autoCash.autoSold && autoCash.autoPaid, '到期现金不足时自动卖出股票补足还款');
  check(autoCash.alerts.includes('自动卖出') && !autoCash.ended && autoCash.nw > 0, '自动变现流程正常且账户继续存活');

  console.log('\n[E] 220 日市场压力测试');
  await reloadFresh();
  const sim = await ev(`(() => {
    const anomalies = []; let maxStockMove = 0, maxFutureMove = 0; const phaseTitles = new Set();
    const beforeNews = state.news.length;
    for (let d = 0; d < 220; d++) {
      const prevS = new Map(state.stocks.map(a => [a.id, a.price]));
      const prevF = new Map(state.futures.map(a => [a.id, a.price]));
      const out = advanceDay();
      if (!out.ok) { anomalies.push('advance failed at ' + state.day); break; }
      if (state.ended) { anomalies.push('ended at ' + state.day); break; }
      for (const a of state.stocks) { const m = Math.abs(a.price / prevS.get(a.id) - 1); maxStockMove = Math.max(maxStockMove, m); if (m > 0.1007) anomalies.push('stock jump ' + a.id + ' ' + m.toFixed(4)); }
      for (const a of state.futures) { const m = Math.abs(a.price / prevF.get(a.id) - 1); maxFutureMove = Math.max(maxFutureMove, m); if (m > a.limit + 0.0011) anomalies.push('future jump ' + a.id + ' ' + m.toFixed(4)); }
      for (const n of state.news) if (n.day === state.day && n.title.startsWith('市场阶段切换')) phaseTitles.add(n.title);
    }
    saveGame(); renderAll();
    const badCandles = [], badNumbers = [];
    for (const a of [...state.stocks, ...state.futures]) {
      if (a.candles.length > CFG.maxHistory) badCandles.push(a.id + ' too long');
      for (const c of a.candles) {
        if (!Number.isFinite(c.open + c.high + c.low + c.close) || c.low <= 0 || c.low > Math.min(c.open, c.close) + 1e-7 || c.high < Math.max(c.open, c.close) - 1e-7) { badCandles.push(a.id + ' ' + JSON.stringify(c)); break; }
      }
      if (!Number.isFinite(a.price) || a.price <= 0 || a.candles[a.candles.length - 1].close !== a.price) badNumbers.push(a.id + ' price mismatch');
    }
    return {
      day: state.day, nw: netWorth(), cash: state.cash, ended: state.ended, anomalies, badCandles, badNumbers,
      maxStockMove, maxFutureMove, phases: [...phaseTitles], news: state.news.length, kinds: [...new Set(state.news.map(n => n.kind))],
      rumorCount: state.news.filter(n => n.rumor).length, resolvedNews: state.news.filter(n => n.resolved).length,
      macro: state.macro.id, macroAge: state.macro.age, daysLeft: state.macro.daysLeft,
      equityLength: state.equity.length, indexHistory: state.indexHistory.length, indexFinite: state.indexHistory.every(Number.isFinite),
      ledger: state.ledger.length, newsAtLeastBefore: state.news.length >= Math.min(beforeNews, CFG.maxNews)
    };
  })()`);
  check(sim.day === 221 && !sim.ended, '连续推进 220 个交易日未中止');
  check(sim.anomalies.length === 0, '所有股票涨跌幅不超过 ±10%，期货不超过自身涨跌停', sim.anomalies.slice(0, 3).join('; '));
  check(sim.badCandles.length === 0 && sim.badNumbers.length === 0, 'K 线 OHLC 关系、价格与历史长度均有效', [...sim.badCandles, ...sim.badNumbers].slice(0, 2).join('; '));
  check(sim.phases.length >= 2, '宏观阶段在 220 日内发生多次切换', `${sim.phases.length} 次`);
  check(sim.rumorCount >= 3 && sim.resolvedNews >= 2, '传闻与证实 / 辟谣事件正常产生', `传闻 ${sim.rumorCount}，已解决 ${sim.resolvedNews}`);
  check(sim.kinds.includes('macro') && sim.kinds.includes('stock') && sim.kinds.includes('future'), '新闻覆盖宏观、股票、期货三类');
  check(sim.news <= 90 && sim.equityLength === 221 && sim.indexFinite, '新闻与历史记录有上限，净值与指数记录连续');
  check(Number.isFinite(sim.nw) && Math.abs(sim.nw) > 0, '模拟后净资产为有限数值');

  console.log('\n[F] 快捷键、自动推进、弹窗与重新开始');
  await reloadFresh();
  await page.key('n');
  await page.sleep(220);
  check((await ev('state.day')) === 2, '按 N 进入下一交易日');
  await page.key('?');
  await page.sleep(180);
  check(await ev('isModalOpen() && modalContext.type === "help"'), '按 ? 打开玩法说明');
  await page.key('Escape');
  await page.sleep(150);
  check(await ev('!isModalOpen()'), 'Esc 关闭玩法说明');
  await click('#btnHelp');
  await page.sleep(160);
  await click('[data-modal-action="ask-reset"]');
  await page.sleep(160);
  check(await ev('modalContext?.type === "reset-confirm"'), '帮助中的“重新开始”先进入确认弹窗');
  await click('[data-modal-action="close"]');
  await page.sleep(150);
  check((await ev('state.day')) === 2 && !(await ev('isModalOpen()')), '取消重新开始不会影响当前账户');
  await click('#btnHelp');
  await page.sleep(140);
  await click('[data-modal-action="ask-reset"]');
  await page.sleep(140);
  await click('[data-modal-action="confirm-reset"]');
  await page.sleep(300);
  let restarted = await ev('({ day: state.day, cash: state.cash, nw: netWorth(), started: state.started, modal: isModalOpen(), qty: state.stocks[0].qty, trades: state.stats.trades })');
  check(restarted.day === 1 && restarted.cash === 1000000 && restarted.nw === 1000000 && restarted.qty === 0 && restarted.trades === 0, '确认重新开始后回到全新账户');
  check(restarted.started && !restarted.modal, '重开后直接留在游戏内，不再弹欢迎页');
  await ev('document.querySelector("#stockQtyInput").focus()');
  const dayBeforeInput = await ev('state.day');
  await page.key('n');
  await page.sleep(200);
  check((await ev('state.day')) === dayBeforeInput, '输入框聚焦时 N 不会误触发下一日');
  await ev('document.querySelector("#stockQtyInput").blur()');

  const autoStart = await ev('state.day');
  await click('#btnAuto');
  await page.sleep(4300);
  let autoDay = await ev('state.day');
  check(autoDay >= autoStart + 2, '自动推进按约 1.9 秒 / 日运行', `${autoStart} → ${autoDay}`);
  await click('#btnAuto');
  await page.sleep(150);
  const autoStopDay = await ev('state.day');
  await page.sleep(2200);
  check((await ev('state.day')) === autoStopDay && !(await ev('autoTimer !== null')), '再次点击自动按钮可暂停');

  console.log('\n[G] 图表悬浮、存档刷新、结局');
  const chartRect = await ev('(() => { const r = document.getElementById("priceChart").getBoundingClientRect(); return { x: r.left + r.width * 0.55, y: r.top + r.height * 0.4 }; })()');
  await page.mouseMove(chartRect.x, chartRect.y);
  await page.sleep(120);
  let tipShown = await ev('({ shown: document.getElementById("chartTip").classList.contains("show"), text: document.getElementById("chartTip").innerText })');
  check(tipShown.shown && tipShown.text.includes('开盘') && tipShown.text.includes('收盘'), '价格图悬浮显示 OHLC 十字光标提示');
  await page.mouseMove(12, 300);
  await page.sleep(120);
  check(!(await ev('document.getElementById("chartTip").classList.contains("show")')), '鼠标离开图表后提示隐藏');

  await ev('switchView("portfolio")');
  await page.sleep(400);
  const eqRect = await ev('(() => { const r = document.getElementById("equityChart").getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; })()');
  await page.mouseMove(eqRect.x, eqRect.y);
  await page.sleep(150);
  let eqTip = await ev('({ shown: document.getElementById("equityTip").classList.contains("show"), text: document.getElementById("equityTip").innerText })');
  check(eqTip.shown && eqTip.text.includes('净资产'), '净值曲线悬浮显示日期与净资产');
  await page.mouseMove(12, 300);

  await ev('switchView("market")');
  await page.sleep(200);
  const savedBefore = await ev('({ day: state.day, nw: netWorth(), cash: state.cash, view: state.ui.view, seq: state.newsSeq, name: state.stocks[0].name })');
  await page.reload();
  await page.sleep(500);
  const loaded = await ev('({ day: state.day, nw: netWorth(), cash: state.cash, view: state.ui.view, seq: state.newsSeq, started: state.started, modal: isModalOpen(), name: state.stocks[0].name })');
  check(loaded.day === savedBefore.day && loaded.nw === savedBefore.nw && loaded.cash === savedBefore.cash && loaded.started && !loaded.modal, '刷新页面后从本机存档恢复账户');
  check(loaded.seq === savedBefore.seq && loaded.view === savedBefore.view, '新闻序号和当前视图也被保留');
  check((await ev('getComputedStyle(document.getElementById("view-market")).display')) !== 'none', '刷新后仍停留在已保存的行情视图');

  const victory = await ev(`(() => {
    state.cash = round2(state.cash + 9001000); state.equity[state.equity.length - 1].value = netWorth(); handleNextDay();
    return { won: state.won, day: state.day, modal: modalContext?.type, title: document.getElementById("modalTitle")?.textContent, nw: netWorth() };
  })()`);
  check(victory.won && victory.modal === 'victory' && victory.title === '千万达成', '净资产达到 ¥10,000,000 时弹出千万达成结局');
  await click('[data-modal-action="victory-continue"]');
  await page.sleep(180);
  const continued = await ev('({ modal: isModalOpen(), ack: state.victoryAcknowledged, won: state.won })');
  check(!continued.modal && continued.ack && continued.won, '胜利后可选择继续交易');
  await ev('handleNextDay()');
  await page.sleep(120);
  check(!(await ev('isModalOpen()')), '继续交易后不会重复弹出胜利结局');
  await ev('switchView("portfolio")');
  await page.sleep(120);
  check((await ev('document.querySelectorAll(".milestone-card.done").length')) >= 1, '千万成就写入里程碑');

  await reloadFresh();
  const bankrupt = await ev(`(() => {
    state.cash = 0; state.bank = 0; state.stocks.forEach(a => { a.qty = 0; a.cost = 0; }); state.futures.forEach(f => { f.positions.long = null; f.positions.short = null; });
    state.loans = [{ id: 501, product: 'flex', principal: 50000, accrued: 0, rate: 0.00045, term: null, startDay: 1, dueDay: null, overdue: false }];
    handleNextDay();
    return { ended: state.ended, reason: state.endReason, modal: modalContext?.type, title: document.getElementById("modalTitle")?.textContent, auto: autoTimer !== null, nw: netWorth() };
  })()`);
  check(bankrupt.ended && bankrupt.reason === 'bankrupt' && bankrupt.modal === 'bankrupt' && bankrupt.title === '资金链断裂', '收盘净资产为负时进入破产结局');
  await click('[data-modal-action="restart-now"]');
  await page.sleep(260);
  const afterBankrupt = await ev('({ day: state.day, cash: state.cash, ended: state.ended, loans: state.loans.length, modal: isModalOpen(), started: state.started })');
  check(afterBankrupt.day === 1 && afterBankrupt.cash === 1000000 && !afterBankrupt.ended && afterBankrupt.loans === 0 && !afterBankrupt.modal, '“再来一局”重置为全新账户');

  console.log('\n[H] 存档内容、离线资源与响应式布局');
  check(page.errors.length === 0, '整个流程中没有 JavaScript 异常或错误日志', page.errors.slice(0, 3).join(' | '));
  const resources = await ev('performance.getEntriesByType("resource").map(r => r.name)');
  check(resources.length === 0, '单文件版本没有外部资源请求，可离线运行', JSON.stringify(resources));

  await ev('switchView("market"); document.querySelectorAll(".toast").forEach(t => t.remove())');
  await page.sleep(250);
  for (const [w, h] of [[1100, 900], [820, 900], [390, 844]]) {
    await page.setViewport(w, h);
    await page.sleep(300);
    const overflow = await ev('({ doc: document.documentElement.scrollWidth, win: window.innerWidth, body: document.body.scrollWidth })');
    check(overflow.doc <= overflow.win + 1, `宽度 ${w}px 时页面没有横向溢出`, `document ${overflow.doc} / viewport ${overflow.win}`);
    if (w === 1100) {
      const ticketLayout = await ev('(() => { const r = document.getElementById("tradeTicket").getBoundingClientRect(); const cards = document.querySelectorAll(".ticket-form, .ticket-positions"); return { formW: cards[0]?.getBoundingClientRect().width || 0, positionsW: cards[1]?.getBoundingClientRect().width || 0, top: cards[0]?.getBoundingClientRect().top || 0, top2: cards[1]?.getBoundingClientRect().top || 0 }; })()');
      check(Math.abs(ticketLayout.top - ticketLayout.top2) < 4 && ticketLayout.positionsW > 150, '中等宽度下交易台自动切换为双栏');
    }
    if (w === 820) {
      await ev('switchView("finance")'); await page.sleep(250);
      const o2 = await ev('document.documentElement.scrollWidth - window.innerWidth');
      check(o2 <= 1, '820px 宽度下融资页无横向溢出', String(o2));
    }
    if (w === 390) {
      for (const view of ['market', 'portfolio', 'finance', 'news']) {
        await ev(`switchView(${JSON.stringify(view)})`);
        await page.sleep(250);
        const o = await ev('({ doc: document.documentElement.scrollWidth, win: window.innerWidth })');
        check(o.doc <= o.win + 1, `390px 手机宽度下 ${view} 视图没有横向溢出`, `${o.doc} / ${o.win}`);
        if (view === 'market' || view === 'finance') await page.screenshot(path.join(root, `preview-mobile-${view}.png`));
      }
      const nav = await ev('(() => { const r = document.querySelector(".rail").getBoundingClientRect(); return { pos: getComputedStyle(document.querySelector(".rail")).position, bottom: Math.round(window.innerHeight - r.bottom), h: Math.round(r.height), visible: r.width > 300 }; })()');
      check(nav.pos === 'fixed' && nav.bottom >= 6 && nav.bottom <= 16 && nav.h >= 55 && nav.visible, '手机宽度下导航固定在底部并完整可见', JSON.stringify(nav));
    }
  }
  await page.setViewport(1440, 1000);

} catch (error) {
  failures.push(`测试脚本异常：${error.message}`);
  console.error('TEST ERROR', error);
} finally {
  console.log(`\nSUMMARY passed=${passed} failed=${failures.length}`);
  if (failures.length) console.log(failures.map(item => ` - ${item}`).join('\n'));
  await page.close();
}
if (failures.length) process.exitCode = 1;
