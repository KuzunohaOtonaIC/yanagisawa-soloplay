const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openApp, counts } = require('./helpers');

let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser.close(); });

const card = (page, zone, name) => page.click(`${zone === 'main' ? '#sb-main' : '#side-list'} .sb-card[data-name="${name}"]`);
const deckCounts = (page) => page.textContent('#deck-counts');
const allGameCards = (page) => page.evaluate(() => [
  ...[...document.querySelectorAll('#hand .card')].map((c) => c.querySelector('.card-name').textContent),
  ...[...document.querySelectorAll('#library .lib-card')].map((b) => b.querySelector('.name').textContent),
]);

test('サイドボーディング：入れ替え・枚数のルール・ゲーム開始・ゲーム中にサイドから手札へ', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await page.selectOption('#deck-select', 'preset:jujutsu-shosen');
  await page.click('#start-btn');
  assert.ok(await page.isVisible('#sb-panel'));
  assert.ok(!(await page.isVisible('#hand')));
  assert.equal(await deckCounts(page), 'メイン 60 枚 ／ サイド 15 枚');
  await card(page, 'side', 'Rest in Peace'); await card(page, 'side', 'Rest in Peace');
  await card(page, 'main', 'Force of Will'); await card(page, 'main', 'Force of Will');
  assert.equal(await deckCounts(page), 'メイン 60 枚 ／ サイド 15 枚');
  assert.match(await page.textContent('#sb-diff'), /IN（2枚）.*Rest in Peace ×2/);
  assert.match(await page.textContent('#sb-diff'), /OUT（2枚）.*Force of Will ×2/);
  await card(page, 'main', 'Island');
  assert.equal((await page.$$eval('#sb-problems li', (l) => l.length)), 2); // メイン59・サイド16
  assert.ok(await page.isDisabled('#sb-start-btn'));
  await card(page, 'side', 'Island');
  assert.ok(!(await page.isDisabled('#sb-start-btn')));
  await page.click('#sb-start-btn');
  const names = await allGameCards(page);
  assert.equal(names.length, 60);
  assert.equal(names.filter((n) => n === 'Rest in Peace').length, 2);
  assert.equal(names.filter((n) => n === 'Force of Will').length, 2);
  assert.ok(await page.isDisabled('#undo-btn')); // サイドボーディングには戻れない
  // ゲーム中：サイドのカードは手札に加わる（そのゲームの間だけ減る）
  const side0 = await page.textContent('#side-count');
  await page.click('#side-list .sb-card[data-name="Massacre"]');
  assert.equal((await counts(page)).hand, 8);
  assert.notEqual(await page.textContent('#side-count'), side0);
  assert.equal(await deckCounts(page), 'メイン 60 枚 ／ サイド 15 枚'); // デッキの構成は変わらない
  await page.click('#undo-btn');
  assert.equal(await page.textContent('#side-count'), side0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('次のゲーム：引き継いで即開始／サイドボード調整／メインに戻す', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await page.selectOption('#deck-select', 'preset:jujutsu-shosen');
  await page.click('#start-btn');
  await card(page, 'side', 'Rest in Peace'); await card(page, 'main', 'Island');
  await page.click('#sb-start-btn');
  await page.click('#next-game-btn');
  await page.click('#next-start-btn');
  assert.equal(await page.textContent('#game-number'), '第2ゲーム');
  assert.ok(!(await page.isVisible('#sb-panel')));
  assert.match(await page.textContent('#side-diff'), /Rest in Peace ×1/);
  await page.click('#next-game-btn');
  await page.click('#next-keep-btn');
  assert.ok(await page.isVisible('#sb-panel'));
  assert.match(await page.textContent('#sb-diff'), /Rest in Peace ×1/);
  await page.click('#sb-start-btn');
  await page.click('#next-game-btn');
  assert.ok(!(await page.textContent('#next-start-btn')).includes('メインのまま'));
  await page.click('#next-reset-btn');
  assert.equal(await page.textContent('#game-number'), '第4ゲーム');
  assert.match(await page.textContent('#sb-diff'), /入れ替えなし/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('サイドプラン：保存・選んで反映・手で変えるとカスタム・JSON 書き出し／読み込み・不正なファイル', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await page.selectOption('#deck-select', 'preset:jujutsu-shosen');
  await page.click('#start-btn');
  const sel = () => page.$eval('#sb-plan-select', (s) => s.options[s.selectedIndex].textContent);
  await card(page, 'side', 'Rest in Peace'); await card(page, 'side', 'Rest in Peace');
  await card(page, 'main', 'Force of Will'); await card(page, 'main', 'Force of Will');
  assert.match(await sel(), /カスタム/);
  await page.click('#sb-plan-save-btn');
  await page.fill('#sb-plan-name', 'vsテスト');
  await page.click('#sb-plan-form button[type=submit]');
  assert.equal(await sel(), 'vsテスト');
  await page.selectOption('#sb-plan-select', '');
  assert.match(await page.textContent('#sb-diff'), /入れ替えなし/);
  await page.selectOption('#sb-plan-select', { label: 'vsテスト' });
  assert.match(await page.textContent('#sb-diff'), /Rest in Peace ×2/);
  await card(page, 'main', 'Island');
  assert.match(await sel(), /カスタム/);
  await card(page, 'side', 'Island');
  assert.equal(await sel(), 'vsテスト');

  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sb-plan-export-btn')]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plans-'));
  const file = path.join(dir, 'plans.json');
  await dl.saveAs(file);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.format, 'yanagisawa-soloplay-sideplans');
  assert.deepEqual(data.plans[0].in, [{ count: 2, name: 'Rest in Peace' }]);

  await page.click('#sb-plan-delete-btn');
  assert.ok(!(await page.$$eval('#sb-plan-select option', (o) => o.some((x) => x.textContent === 'vsテスト'))));
  await page.setInputFiles('#sb-plan-import', file);
  await page.waitForFunction(() => document.getElementById('sb-plan-msg').textContent.includes('読み込みました'));
  assert.equal(await sel(), 'vsテスト');

  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, '{"plans": []}');
  await page.setInputFiles('#sb-plan-import', bad);
  await page.waitForFunction(() => document.getElementById('sb-plan-msg').textContent.includes('読み込めませんでした'));
  // 別のデッキにはこのプランは出ない
  await page.click('#back-btn');
  await page.selectOption('#deck-select', 'preset:lo');
  await page.click('#start-btn');
  assert.ok(!(await page.$$eval('#sb-plan-select option', (o) => o.some((x) => x.textContent === 'vsテスト'))));
  assert.deepEqual(errors, []);
  await ctx.close();
});
