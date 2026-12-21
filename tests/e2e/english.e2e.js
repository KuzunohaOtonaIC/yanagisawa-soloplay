const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, openApp } = require('./helpers');

let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser.close(); });

const JP = /[\u3040-\u30ff\u4e00-\u9fff\uff01-\uff60]/;

/** 見えている文字・ツールチップ・入力欄の案内文から日本語を探す */
function japaneseLeft(page) {
  return page.evaluate((src) => {
    const re = new RegExp(src);
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) {
        const v = n.textContent.trim();
        if (v && re.test(v) && n.parentElement.offsetParent !== null) out.push(v.slice(0, 60));
        return;
      }
      if (n.nodeType !== 1 || n.hidden || getComputedStyle(n).display === 'none') return;
      ['title', 'placeholder', 'aria-label'].forEach((a) => {
        const v = n.getAttribute(a);
        if (v && re.test(v)) out.push(`[${a}] ${v.slice(0, 60)}`);
      });
      n.childNodes.forEach(walk);
    };
    walk(document.body);
    if (re.test(document.title)) out.push(`[title] ${document.title}`);
    return [...new Set(out)];
  }, JP.source);
}

test('英語のみ（業務用）：どの画面にも日本語が残らず、開き直しても英語のまま、日本語に戻せる', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await page.selectOption('#deck-select', 'preset:jujutsu-shosen');
  await page.selectOption('#image-mode', 'work');
  assert.equal(await page.title(), 'Yanagisawa Solo Play Tool');
  assert.deepEqual(await japaneseLeft(page), []);
  await page.click('#start-btn');
  await page.click('#side-list .sb-card[data-name="Rest in Peace"]');
  await page.click('#sb-main .sb-card[data-name="Flooded Strand"]');
  await page.click('#sb-main .sb-card[data-name="Flooded Strand"]'); // 枚数のルール違反の表示も（メイン59・サイド17）
  assert.deepEqual(await japaneseLeft(page), []);
  await page.click('#side-list .sb-card[data-name="Flooded Strand"]');
  await page.click('#sb-start-btn');
  await page.click('#mulligan-btn');
  assert.deepEqual(await japaneseLeft(page), []);
  await page.click('#keep-btn');
  await page.click('#hand .card >> nth=0');
  assert.deepEqual(await japaneseLeft(page), []);
  await page.click('#bottom-btn');
  for (let i = 0; i < 2; i++) await page.click('#hand .card >> nth=0');
  await page.click('#draw-btn');
  await page.click('#next-game-btn');
  assert.deepEqual(await japaneseLeft(page), []);
  await page.click('#back-btn');

  const page2 = await ctx.newPage();
  await page2.route(/scryfall\.(com|io)/, (r) => r.abort());
  await page2.goto(page.url());
  assert.equal(await page2.textContent('.panel-head h2'), 'Decks');
  assert.match(await page2.evaluate(() => document.documentElement.className), /i18n-ready/);
  await page2.selectOption('#image-mode', 'ja');
  assert.equal(await page2.textContent('.panel-head h2'), 'デッキ一覧');
  assert.deepEqual(errors, []);
  await ctx.close();
});
