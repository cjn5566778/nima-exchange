import path from 'node:path';
import { copyFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchPage } from './cdp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(path.join(root, 'nima-exchange.html')).href;
const page = await launchPage({ width: 1440, height: 1000, url, port: 9353 });
const ev = expression => page.evaluate(expression);
const click = selector => ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
try {
  await page.realClick('[data-modal-action="start"]');
  await page.sleep(250);
  // Build a believable multi-asset portfolio.
  await ev(`(() => {
    switchMarket('stock');
    executeBuyStock('xinghe', 1800);
    executeBuyStock('qinghe', 1200);
    executeBuyStock('jinsui', 2500);
    switchMarket('future');
    state.ui.selected.future = 'oil'; executeOpenFuture('oil', 'long', 3);
    state.ui.selected.future = 'gold'; executeOpenFuture('gold', 'short', 2);
    executeBorrowLoan('flex', 220000);
    executeBorrowLoan('turn', 300000);
    executeBankDeposit(120000);
    for (let i = 0; i < 9; i++) { if (state.ended) break; advanceDay(); }
    saveGame(); state.ui.view = 'market'; state.ui.market = 'stock';
    // Prefer a held stock so the ticket shows a real position as well as the chart.
    const held = state.stocks.filter(s => s.qty > 0);
    const pool = held.length ? held : state.stocks;
    let best = pool[0]; for (const s of pool) { if (latestMove(s) > latestMove(best)) best = s; }
    state.ui.selected.stock = best.id;
    renderAll();
  })()`);
  await page.sleep(3600); // let the starter toasts disappear
  await page.screenshot(path.join(root, 'preview-market-rich.png'), { fullPage: true });
  await copyFile(path.join(root, 'preview-market-rich.png'), path.join(root, 'preview.png'));
  await ev('state.ui.market = "future"; state.ui.selected.future = "oil"; state.ui.futureSide = "long"; renderAll()');
  await page.sleep(350);
  await page.screenshot(path.join(root, 'preview-market-futures.png'), { fullPage: true });
  await ev('switchView("portfolio")');
  await page.sleep(450);
  await page.screenshot(path.join(root, 'preview-portfolio-rich.png'), { fullPage: true });
  await ev('switchView("finance")');
  await page.sleep(350);
  await page.screenshot(path.join(root, 'preview-finance-rich.png'), { fullPage: true });
  await ev('switchView("news")');
  await page.sleep(350);
  await page.screenshot(path.join(root, 'preview-news-rich.png'), { fullPage: true });
  console.log(await ev('JSON.stringify({ day: state.day, nw: netWorth(), cash: state.cash, debt: totalDebt(), loans: state.loans.length, news: state.news.length, stocks: state.stocks.filter(x => x.qty > 0).map(x => x.name), positions: futurePositionCount() })'));
  console.log('errors:', page.errors.length ? page.errors.join('\n') : '(none)');
} finally {
  await page.close();
}
