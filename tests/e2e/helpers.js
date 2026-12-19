/*
 * ブラウザでの確認（Playwright）の共通の下準備
 *
 * ・Scryfall には接続しない（ネットがなくても、毎回同じ結果で速く動くように）。
 *   そのためカード名は英語で表示され、画像も出ない。
 * ・確認ダイアログ（confirm）は自動で OK を押す。
 */
const path = require('node:path');
const { chromium, devices } = require('playwright');

const INDEX = 'file://' + path.join(__dirname, '..', '..', 'index.html');

function launch() {
  // 日本語のファイル名を扱えるように UTF-8 で起動
  return chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
}

/** アプリを新しい（何も保存されていない）ブラウザで開く */
async function openApp(browser, { device, viewport = { width: 1366, height: 900 } } = {}) {
  const ctx = await browser.newContext(device ? { ...devices[device] } : { viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.route(/scryfall\.(com|io)/, (r) => r.abort());
  await page.goto(INDEX);
  return { ctx, page, errors };
}

/** デッキを選んで、サイドボーディングを通さずにゲームを始める */
async function startGame(page, deckId) {
  if (deckId) await page.selectOption('#deck-select', deckId);
  await page.click('#start-btn');
  await page.click('#sb-start-btn');
}

/** 各領域の枚数 */
function counts(page) {
  return page.evaluate(() => Object.fromEntries(['hand', 'battlefield', 'graveyard', 'exile', 'library']
    .map((z) => [z, Number(document.getElementById(z + '-count').textContent.replace(/\D/g, ''))])));
}

/** 要素のページ全体の中での位置（画面のスクロールに左右されない） */
function pagePos(page, selector) {
  return page.$eval(selector, (b) => {
    const r = b.getBoundingClientRect();
    return `${Math.round(r.left + scrollX)},${Math.round(r.top + scrollY)}`;
  });
}

/** 手札の並び（c = カード、_ = 空けてある場所、D = ドローボタン） */
function handLayout(page) {
  return page.evaluate(() => [...document.getElementById('hand').children]
    .map((n) => (n.id === 'draw-btn' ? 'D' : n.classList.contains('hand-gap') ? '_' : 'c')).join(''));
}

const iids = (page, selector) => page.$$eval(selector, (xs) => xs.map((x) => x.dataset.iid));

module.exports = { INDEX, launch, openApp, startGame, counts, pagePos, handLayout, iids };
