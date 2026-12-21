const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, openApp, startGame, counts, pagePos, handLayout, iids } = require('./helpers');

let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser.close(); });

const sorted = (a) => [...a].sort();

test('マリガン：2回 → キープ → 2枚を選んだ順にライブラリーの下へ（3枚目は選べない）', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page, 'preset:jujutsu-shosen');
  assert.ok(await page.isVisible('#mulligan-bar'));
  await page.click('#mulligan-btn');
  await page.click('#mulligan-btn');
  assert.match(await page.textContent('#mulligan-text'), /マリガン 2 回目/);
  assert.ok(await page.isDisabled('#draw-btn')); // キープ前は引けない
  await page.click('#hand .card >> nth=0');
  assert.match(await page.textContent('#game-toast'), /キープ/);
  assert.equal((await counts(page)).battlefield, 0);
  await page.click('#keep-btn');
  const hand = await iids(page, '#hand .card');
  await page.click(`#hand .card[data-iid="${hand[4]}"]`);
  await page.click(`#hand .card[data-iid="${hand[1]}"]`);
  await page.click(`#hand .card[data-iid="${hand[2]}"]`);
  assert.match(await page.textContent('#game-toast'), /2 枚まで/);
  await page.click('#bottom-btn');
  const lib = await iids(page, '#library .lib-card');
  assert.deepEqual(lib.slice(-2), [hand[4], hand[1]]);
  assert.deepEqual(await counts(page), { hand: 5, battlefield: 0, graveyard: 0, exile: 0, library: 55 });
  assert.ok(!(await page.isVisible('#mulligan-bar')));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('場に出す・ドロー（Dキーも）・サーチしてシャッフル・ライブラリーの上／下へ', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page);
  await page.click('#hand .card >> nth=0');
  assert.deepEqual(await counts(page), { hand: 6, battlefield: 1, graveyard: 0, exile: 0, library: 53 });
  const top = (await iids(page, '#library .lib-card'))[0];
  await page.click('#draw-btn');
  assert.equal((await iids(page, '#hand .card')).pop(), top);
  await page.keyboard.press('d');
  assert.equal((await counts(page)).hand, 8);
  const before = await iids(page, '#library .lib-card');
  const target = before[20];
  await page.click(`#library .lib-card[data-iid="${target}"]`);
  const after = await iids(page, '#library .lib-card');
  assert.equal((await iids(page, '#hand .card')).pop(), target);
  assert.deepEqual(sorted(after), sorted(before.filter((x) => x !== target)));
  assert.notDeepEqual(after, before.filter((x) => x !== target)); // シャッフルされている
  const h = await iids(page, '#hand .card');
  await page.click(`#hand button[data-move="top"][data-iid="${h[0]}"]`);
  assert.equal((await iids(page, '#library .lib-card'))[0], h[0]);
  await page.click(`#hand button[data-move="bottom"][data-iid="${h[1]}"]`);
  assert.equal((await iids(page, '#library .lib-card')).pop(), h[1]);
  await page.click('#library li >> nth=0 >> button[data-move="bottom"]'); // 占術：一番上を一番下へ
  assert.equal((await iids(page, '#library .lib-card')).pop(), h[0]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('場：タップ・墓地／追放／手札・墓地から戻す・次のターンでアンタップ・ドラッグで並べ替え', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page);
  for (let i = 0; i < 4; i++) await page.click('#hand .card >> nth=0');
  const bf = await iids(page, '#battlefield .slot');
  await page.click(`#battlefield .card[data-iid="${bf[0]}"]`);
  assert.ok(await page.$eval(`#battlefield .card[data-iid="${bf[0]}"]`, (c) => c.classList.contains('tapped')));
  // ドラッグ：3枚目を先頭へ
  const box = await page.locator('#battlefield .slot').nth(0).boundingBox();
  await page.locator('#battlefield .slot').nth(2).dragTo(page.locator('#battlefield .slot').nth(0), { targetPosition: { x: 8, y: box.height / 3 } });
  assert.deepEqual(await iids(page, '#battlefield .slot'), [bf[2], bf[0], bf[1], bf[3]]);
  await page.click(`#battlefield button[data-move="graveyard"][data-iid="${bf[0]}"]`);
  await page.click(`#battlefield button[data-move="exile"][data-iid="${bf[1]}"]`);
  await page.click(`#battlefield button[data-move="hand"][data-iid="${bf[3]}"]`);
  assert.deepEqual(await counts(page), { hand: 4, battlefield: 1, graveyard: 1, exile: 1, library: 53 });
  await page.click(`#graveyard button[data-move="battlefield"][data-iid="${bf[0]}"]`);
  assert.ok(!(await page.$eval(`#battlefield .card[data-iid="${bf[0]}"]`, (c) => c.classList.contains('tapped')))); // 戻るとアンタップ
  await page.click(`#exile button[data-move="hand"][data-iid="${bf[1]}"]`);
  await page.click(`#battlefield .card[data-iid="${bf[2]}"]`);
  await page.click('#next-turn-btn');
  assert.equal(await page.textContent('#turn-count'), '2');
  assert.ok(!(await page.$$eval('#battlefield .card', (c) => c.some((x) => x.classList.contains('tapped')))));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('カウンター（右クリック：右半分＋1／左半分−1、0未満にならず、場を離れると消える）', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page);
  await page.click('#hand .card >> nth=0');
  const tile = page.locator('#battlefield .card').nth(0);
  const box = await tile.boundingBox();
  const badge = () => page.$eval('#battlefield .card', (c) => Number(c.querySelector('.counter-badge')?.textContent || 0));
  for (let i = 0; i < 3; i++) await tile.click({ button: 'right', position: { x: box.width * 0.8, y: 30 } });
  assert.equal(await badge(), 3);
  assert.ok(!(await page.$eval('#battlefield .card', (c) => c.classList.contains('tapped'))));
  await tile.click({ button: 'right', position: { x: box.width * 0.2, y: 30 } });
  assert.equal(await badge(), 2);
  await page.click('#undo-btn');
  assert.equal(await badge(), 3);
  for (let i = 0; i < 5; i++) await tile.click({ button: 'right', position: { x: box.width * 0.2, y: 30 } });
  assert.equal(await badge(), 0);
  await tile.click({ button: 'right', position: { x: box.width * 0.8, y: 30 } });
  await page.click('#battlefield button[data-move="graveyard"]');
  await page.click('#graveyard button[data-move="battlefield"]');
  assert.equal(await badge(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('ドローボタン：連続ドロー中も、ライブラリーの上／下へ移しても動かない。場に出すと一番右へ', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page, 'preset:jujutsu-shosen');
  await page.mouse.move(5, 5);
  const p0 = await pagePos(page, '#draw-btn');
  const settle = async () => { await page.mouse.move(5, 5); await page.waitForTimeout(250); }; // マウスを乗せたときの浮き上がりを除く
  for (let i = 0; i < 3; i++) await page.click('#draw-btn');
  await settle();
  assert.equal(await pagePos(page, '#draw-btn'), p0);
  assert.equal(await handLayout(page), 'cccccccDccc');
  let h = await iids(page, '#hand .card');
  await page.click(`#hand button[data-move="top"][data-iid="${h[0]}"]`); // ボタンより左のカード
  await settle();
  assert.equal(await pagePos(page, '#draw-btn'), p0);
  assert.equal(await handLayout(page), 'cccccc_Dccc');
  h = await iids(page, '#hand .card');
  await page.click(`#hand button[data-move="bottom"][data-iid="${h[h.length - 1]}"]`); // 引いたカード
  await page.click('#draw-btn');
  await settle();
  assert.equal(await pagePos(page, '#draw-btn'), p0);
  await page.click('#undo-btn'); await page.click('#undo-btn'); await page.click('#undo-btn');
  await settle();
  assert.equal(await pagePos(page, '#draw-btn'), p0); // 元に戻すとボタンの位置も元どおり
  assert.equal(await handLayout(page), 'cccccccDccc');
  await page.click('#hand .card >> nth=0');
  assert.match(await handLayout(page), /^c+D$/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('ドローボタン：「次のターンへ」を押すと、手札の一番右へ戻る（空けておいた場所も詰める）', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page, 'preset:jujutsu-shosen');
  for (let i = 0; i < 2; i++) await page.click('#draw-btn');
  const h = await iids(page, '#hand .card');
  await page.click(`#hand button[data-move="top"][data-iid="${h[0]}"]`);
  assert.equal(await handLayout(page), 'cccccc_Dcc');
  await page.click('#next-turn-btn');
  assert.equal(await handLayout(page), 'cccccccccD'); // 7＋2−1＋1＝9枚。次のターンで引いたカードも左に入る
  await page.click('#draw-btn'); await page.click('#draw-btn');
  assert.equal(await handLayout(page), 'cccccccccDcc'); // そこからまた連続で引くとボタンは動かない
  await page.click('#undo-btn'); await page.click('#undo-btn'); await page.click('#undo-btn');
  assert.equal(await handLayout(page), 'cccccc_Dcc'); // 元に戻すと次のターン前の並びに
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('動いたカードの演出は直後の1回だけ（場のカードをタップしても、引いたカードが跳ねない）', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page);
  await page.click('#hand .card >> nth=0');
  await page.click('#draw-btn');
  const drawn = await page.$eval('#hand .card.is-new', (c) => c.dataset.iid);
  assert.ok(await page.$eval('#hand .card.is-new', (c) => c.getAnimations().length > 0)); // 引いた直後は演出あり
  await page.waitForTimeout(800);
  await page.hover('#hand .card >> nth=2');
  await page.click('#battlefield .card >> nth=0');
  assert.equal(await page.$eval('#hand .card.is-new', (c) => c.dataset.iid), drawn); // 金色の枠は残る
  assert.equal(await page.$eval('#hand .card.is-new', (c) => c.getAnimations().length), 0); // 跳ねない
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('元に戻す：いろいろな操作のあと、初手まで全部さかのぼれる', async () => {
  const { ctx, page, errors } = await openApp(browser);
  await startGame(page);
  const start = await counts(page);
  await page.click('#mulligan-btn'); await page.click('#keep-btn');
  await page.click('#hand .card >> nth=0'); await page.click('#bottom-btn');
  await page.click('#hand .card >> nth=0'); await page.click('#hand .card >> nth=0');
  await page.click('#battlefield .card >> nth=0');
  await page.click('#battlefield .slot >> nth=1 >> button[data-move="graveyard"]');
  await page.click('#next-turn-btn');
  await page.click('#side-list .sb-card >> nth=0');
  let n = 0;
  while (!(await page.isDisabled('#undo-btn')) && n < 30) { await page.click('#undo-btn'); n++; }
  assert.deepEqual(await counts(page), start);
  assert.equal(await page.textContent('#turn-count'), '1');
  assert.match(await page.textContent('#mulligan-text'), /初手/);
  assert.deepEqual(errors, []);
  await ctx.close();
});
