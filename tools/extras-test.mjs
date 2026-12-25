import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchPage } from './cdp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(path.join(root, 'nima-exchange.html')).href;
const page = await launchPage({ width: 1440, height: 1000, url, port: 9356 });
const ev = expression => page.evaluate(expression);
const click = selector => ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
const sleep = ms => page.sleep(ms);
const setInput = async (selector, value) => {
  await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(String(value))}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(50);
};
const failures = [];
let passed = 0;
const check = (cond, label, extra = '') => {
  if (cond) { passed += 1; console.log(`  ok  ${label}`); }
  else { failures.push(label + (extra ? ` — ${extra}` : '')); console.log(`FAIL  ${label}${extra ? ` — ${extra}` : ''}`); }
};
const fresh = async () => {
  await ev('stopAuto(); state.started = false; localStorage.removeItem(CFG.saveKey)');
  await page.reload();
  await sleep(250);
  await click('[data-modal-action="start"]');
  await sleep(200);
};

try {
  await page.realClick('[data-modal-action="start"]');
  await sleep(200);
  console.log('\n[I] 额外交互：快捷仓位、范围切换、筛选与路由');
  await click('[data-stock-qty="quarter"]');
  check((await ev('Number(document.querySelector("#stockQtyInput").value)')) === 2600, '股票买入“1/4 仓”按整手向下取整');
  await click('[data-stock-qty="half"]');
  check((await ev('Number(document.querySelector("#stockQtyInput").value)')) === 5300, '股票买入“半仓”按整手向下取整');
  await setInput('#stockQtyInput', '300');
  await click('#ticketSubmit');
  await sleep(180);
  await click('[data-stock-side="sell"]');
  await sleep(100);
  await click('[data-stock-qty="quarter"]');
  check((await ev('Number(document.querySelector("#stockQtyInput").value)')) === 100, '持有 300 股时“1/4 持仓”至少为 1 手');
  await click('[data-stock-qty="half"]');
  check((await ev('Number(document.querySelector("#stockQtyInput").value)')) === 100, '持有 300 股时“半仓”按整手向下取整');
  await click('[data-stock-qty="holding"]');
  check((await ev('Number(document.querySelector("#stockQtyInput").value)')) === 300, '“全部持仓”填入全部可卖股票');
  await click('[data-range="1m"]');
  await sleep(160);
  check(await ev('state.ui.range === "1m" && document.querySelector("[data-range=\\"1m\\"]").classList.contains("active")'), '图表区间可切换到 1 月');
  await click('[data-range="all"]');
  await sleep(160);
  check((await ev('state.ui.range')) === 'all' && (await ev('priceHoverIndex')) === -1, '图表区间可切换到全部');
  await click('[data-range="3m"]');
  await sleep(100);

  await click('[data-market="future"]');
  await sleep(150);
  await click('[data-future-qty="max"]');
  let futureMax = await ev('({ input: Number(document.querySelector("#futureQtyInput").value), max: maxOpenContracts(selectedAsset()), disabled: document.querySelector("#ticketSubmit").disabled, warning: document.querySelector("#ticketWarning").textContent })');
  check(futureMax.input === futureMax.max && futureMax.input > 99 && !futureMax.disabled && futureMax.warning === '', '期货“最大可开”与提示的最多手数一致，可一次开超过 99 手', JSON.stringify(futureMax));
  await click('[data-future-qty="1"]');
  await ev('document.querySelector(".ticker-item[data-select-asset=\\"future:oil\\"]").click()');
  await sleep(180);
  check(await ev('state.ui.market === "future" && state.ui.selected.future === "oil" && document.getElementById("chartName").textContent === "原油主连"'), '点击滚动行情条可切换到对应标的');
  await ev('document.querySelector(".ticker-item[data-select-asset=\\"stock:jinsui\\"]").click()');
  await sleep(180);
  check(await ev('state.ui.market === "stock" && state.ui.selected.stock === "jinsui" && document.getElementById("chartName").textContent === "金穗黄金"'), '点击股票行情条也可切换标的');

  await ev('for (let i=0;i<6;i++) advanceDay(); saveGame(); renderAll(); switchView("news")');
  await sleep(250);
  const counts = await ev('({ all: state.news.length, macro: state.news.filter(n => n.kind === "macro").length, stock: state.news.filter(n => n.kind === "stock").length, future: state.news.filter(n => n.kind === "future").length })');
  await click('[data-news-filter="macro"]');
  await sleep(160);
  check((await ev('state.ui.newsFilter')) === 'macro' && (await ev('document.querySelectorAll("#newsFeed .news-item").length')) === counts.macro, '新闻筛选“宏观”只显示对应数量的情报');
  await click('[data-news-filter="stock"]');
  await sleep(160);
  check((await ev('document.querySelectorAll("#newsFeed .news-item").length')) === counts.stock, '新闻筛选“股票”结果数量正确');
  await click('[data-news-filter="all"]');
  await sleep(160);
  const clickable = await ev('(() => { const el = document.querySelector("#newsFeed .news-item[data-select-asset]"); if (!el) return null; const key = el.dataset.selectAsset; el.click(); return key; })()');
  await sleep(220);
  check(clickable && (await ev('state.ui.view === "market"')) && (await ev('`${state.ui.market}:${state.ui.selected[state.ui.market]}`')) === clickable, '点击带标的的情报会跳到对应行情页面');

  console.log('\n[J] 额外交互：储蓄取出、部分还款与弹窗关闭');
  await fresh();
  await ev('switchView("finance")');
  await sleep(150);
  await setInput('#savingsAmount', '30000');
  await click('[data-bank-action="deposit"]');
  await sleep(150);
  await setInput('#savingsAmount', '8000');
  await click('[data-bank-action="withdraw"]');
  await sleep(150);
  let bank = await ev('({ bank: state.bank, cash: state.cash, nw: netWorth() })');
  check(Math.abs(bank.bank - 22000) < 0.01 && Math.abs(bank.cash - 978000) < 0.01 && Math.abs(bank.nw - 1000000) < 0.01, '储蓄存入与取出都正确，且不影响净资产');
  await click('[data-loan-fill="flex"]');
  let filled = await ev('({ input: document.querySelector("#loanInput-flex").value, avail: availableCredit() })');
  check(Number(filled.input) === 1000000, '“借满”填入当前可借额度（按档位取整）');
  await setInput('#loanInput-flex', '600000');
  await click('[data-loan-apply="flex"]');
  await sleep(160);
  let borrowed = await ev('({ loans: state.loans.length, cash: state.cash, nw: netWorth(), avail: availableCredit() })');
  check(borrowed.loans === 1 && Math.abs(borrowed.cash - 1578000) < 0.01 && Math.abs(borrowed.avail - 400000) < 0.01 && Math.abs(borrowed.nw - 1000000) < 0.01, '按自定义金额借入 ¥600,000，剩余可借额度为 ¥400,000');
  await click('[data-open-repay]');
  await sleep(150);
  await setInput('#repayInput', '500');
  let preview = await ev('({ preview: document.getElementById("repayPreview").innerText, disabled: document.getElementById("btnRepayConfirm").disabled })');
  check(preview.preview.includes('归还本金') && preview.preview.includes('500.00') && !preview.disabled, '部分还款会实时预览本金与利息分配');
  await click('#btnRepayConfirm');
  await sleep(200);
  let partial = await ev('({ loans: state.loans.length, principal: state.loans[0]?.principal, accrued: state.loans[0]?.accrued, cash: state.cash, nw: netWorth(), modal: isModalOpen() })');
  check(partial.loans === 1 && Math.abs(partial.principal - 599500) < 0.01 && partial.accrued === 0 && !partial.modal, '部分还款 ¥500 全部冲抵本金，借款保留');
  check(Math.abs(partial.nw - 1000000) < 0.01, '部分还款不改变净资产');
  await click('[data-open-repay]');
  await sleep(160);
  // Click the real backdrop near the left edge to close a dismissible dialog.
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 8, y: 500, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 8, y: 500, button: 'left', clickCount: 1 });
  await sleep(150);
  check(!(await ev('isModalOpen()')), '点击遮罩可关闭可取消的还款弹窗');
  await click('#btnHelp');
  await sleep(130);
  const trap = await ev('(() => { const f = modalFocusables(); return { count: f.length, focusedInside: document.getElementById("modalCard").contains(document.activeElement) }; })()');
  check(trap.count >= 3 && trap.focusedInside, '弹窗打开后焦点位于弹窗内部');
  await page.key('Tab');
  await page.key('Tab');
  await page.key('Escape');
  await sleep(130);
  check(!(await ev('isModalOpen()')), 'Tab 键在弹窗内循环且 Esc 可关闭');

  // Extra check: opening help while auto is running pauses auto.
  await click('#btnAuto');
  await sleep(150);
  const beforeHelp = await ev('autoTimer !== null');
  await click('#btnHelp');
  await sleep(150);
  check(beforeHelp && !(await ev('autoTimer !== null')), '打开任何弹窗时自动推进会暂停');
  await page.key('Escape');

  check(page.errors.length === 0, '额外测试没有 JavaScript 异常或错误日志', page.errors.slice(0, 3).join(' | '));
} catch (error) {
  failures.push('脚本异常：' + error.message);
  console.error(error);
} finally {
  console.log(`SUMMARY passed=${passed} failed=${failures.length}`);
  if (failures.length) console.log(failures.map(x => ` - ${x}`).join('\n'));
  await page.close();
}
if (failures.length) process.exitCode = 1;
