const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, openApp, startGame, iids } = require('./helpers');

let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser.close(); });

test('スマホ：長押しして動かすと場のカードを並べ替え、すぐ動かしたときはスクロール扱い', async () => {
  const { ctx, page, errors } = await openApp(browser, { device: 'Pixel 7' });
  await startGame(page);
  for (let i = 0; i < 3; i++) await page.tap('#hand .card >> nth=0');
  // 場を画面の中央に（スマホでは場が画面の下にあり、そのままでは指が届かない）
  await page.evaluate(() => document.getElementById('battlefield').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300); // 場に出たときの演出が終わるのを待つ
  const before = await iids(page, '#battlefield .slot');
  const cdp = await ctx.newCDPSession(page);
  const at = async (n, fx = 0.5) => {
    const b = await page.locator('#battlefield .slot .card').nth(n).boundingBox();
    return { x: b.x + b.width * fx, y: b.y + b.height / 2 };
  };
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });

  const from = await at(2);
  const to = await at(0, 0.15);
  await touch('touchStart', from);
  await page.waitForTimeout(450); // 長押し
  for (let i = 1; i <= 6; i++) await touch('touchMove', { x: from.x + (to.x - from.x) * i / 6, y: from.y + (to.y - from.y) * i / 6 });
  await touch('touchEnd');
  await page.waitForTimeout(300);
  const after = await iids(page, '#battlefield .slot');
  assert.deepEqual(after, [before[2], before[0], before[1]]);
  assert.ok(!(await page.$$eval('#battlefield .card', (c) => c.some((x) => x.classList.contains('tapped'))))); // 指を離してもタップしない

  const f = await at(1);
  await touch('touchStart', f);
  for (let i = 1; i <= 6; i++) await touch('touchMove', { x: f.x - 20 * i, y: f.y });
  await touch('touchEnd');
  await page.waitForTimeout(400);
  assert.deepEqual(await iids(page, '#battlefield .slot'), after);

  await page.tap('#battlefield .card >> nth=0');
  assert.ok(await page.$eval('#battlefield .card', (c) => c.classList.contains('tapped')));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); // 横にはみ出さない
  assert.deepEqual(errors, []);
  await ctx.close();
});
