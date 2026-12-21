const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openApp } = require('./helpers');

let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser.close(); });

const options = (page) => page.$$eval('#deck-select optgroup', (g) => g.map((x) => [x.label, [...x.querySelectorAll('option')].map((o) => o.textContent)]));
const selected = (page) => page.$eval('#deck-select', (s) => s.options[s.selectedIndex].textContent);

test('組み込みデッキが最初から入っていて、初めて開くとホガークが表示される', async () => {
  const { ctx, page, errors } = await openApp(browser);
  const [presets, saved] = await options(page);
  assert.equal(presets[0], '組み込みデッキ');
  assert.equal(presets[1].length, 3);
  assert.match(await selected(page), /柳澤流ホガーク/);
  assert.deepEqual(saved[1], ['（まだありません）']);
  assert.ok(await page.isDisabled('#delete-btn')); // 組み込みデッキは削除できない
  assert.ok(await page.isVisible('.disclaimer'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('貼り付けたデッキを保存・選択・削除できる（読めない行は知らせる）', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await page.fill('#deck-name', 'テスト赤');
  await page.fill('#deck-text', '4 Lightning Bolt\n56 Mountain\nこれは読めない行\n\nSIDEBOARD:\n3 Pyroblast');
  await page.click('#save-btn');
  assert.match(await page.textContent('#parse-message'), /メイン 60枚 \/ サイド 3枚/);
  assert.match(await page.textContent('#parse-message'), /3行目/);
  assert.match(await selected(page), /テスト赤（60枚）/);
  await page.reload();
  assert.match(await selected(page), /テスト赤/); // 最後に読み込んだデッキを覚えている
  assert.ok(!(await page.isDisabled('#delete-btn')));
  await page.click('#delete-btn');
  assert.match(await selected(page), /柳澤流ホガーク/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('「SIDEBOARD:」の行がなく空行で区切ったリストは、空行のあとをサイドボードとして読み込み、そのことを知らせる', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await page.fill('#deck-name', 'MTGO形式');
  await page.fill('#deck-text', '4 Brainstorm\n56 Island\n\n3 Pyroblast\n2 Hydroblast');
  await page.click('#save-btn');
  const msg = await page.textContent('#parse-message');
  assert.match(msg, /メイン 60枚 \/ サイド 5枚/);
  assert.match(msg, /空行のあとをサイドボード/);
  assert.match(await page.textContent('#deck-detail'), /Pyroblast/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('txt ファイルから読み込むと、ファイル名がデッキ名になる', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-'));
  const file = path.join(dir, '青単テスト.txt');
  fs.writeFileSync(file, '\uFEFF4 Brainstorm\r\n56 Island\r\n\r\nSIDEBOARD:\r\n2 Hydroblast\r\n');
  const { ctx, page, errors } = await openApp(browser);
  await page.setInputFiles('#file-input', file);
  // ファイルの読み込みは少し後で終わるので待つ
  await page.waitForFunction(() => document.getElementById('deck-name').value !== '', null, { timeout: 5000 });
  assert.equal(await page.inputValue('#deck-name'), '青単テスト');
  assert.match(await selected(page), /青単テスト（60枚）/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('デッキリストの入力欄は「広げる／たたむ」で高さが変わり、開始ボタンはスクロールなしで見える', async () => {
  const { ctx, page } = await openApp(browser, { viewport: { width: 1366, height: 768 } });
  const h = () => page.$eval('#deck-text', (t) => t.getBoundingClientRect().height);
  const small = await h();
  await page.click('#expand-btn');
  assert.ok((await h()) > small * 2);
  await page.click('#expand-btn');
  assert.equal(await h(), small);
  const r = await page.$eval('#start-btn', (b) => b.getBoundingClientRect().bottom);
  assert.ok(r < 768);
  await ctx.close();
});
