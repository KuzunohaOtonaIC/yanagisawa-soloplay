const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDeckList, countCards, deckToText } = require('../js/parser.js');

test('MTGO形式のメインとサイドを読み込む', () => {
  const r = parseDeckList(`4 Ancient Tomb
4 City of Traitors
1 Fire // Ice

SIDEBOARD:
2 Leyline of the Void
`);
  assert.deepEqual(r.main, [
    { count: 4, name: 'Ancient Tomb' },
    { count: 4, name: 'City of Traitors' },
    { count: 1, name: 'Fire // Ice' },
  ]);
  assert.deepEqual(r.side, [{ count: 2, name: 'Leyline of the Void' }]);
  assert.deepEqual(r.errors, []);
});

test('Windows改行・4x表記・Arena形式の末尾・コメントに対応', () => {
  const r = parseDeckList('// comment\r\n4x Ancient Tomb\r\n2 Lightning Bolt (2XM) 129\r\nDeck\r\n1 Xenagos, the Reveler\r\nSideboard\r\n1 Pyroblast');
  assert.deepEqual(r.main, [
    { count: 4, name: 'Ancient Tomb' },
    { count: 2, name: 'Lightning Bolt' },
    { count: 1, name: 'Xenagos, the Reveler' },
  ]);
  assert.deepEqual(r.side, [{ count: 1, name: 'Pyroblast' }]);
});

test('同じカードは合算し、読めない行はエラーとして返す', () => {
  const r = parseDeckList('2 Ancient Tomb\nhello world\n2 ancient  tomb\n0 Island');
  assert.deepEqual(r.main, [{ count: 4, name: 'Ancient Tomb' }]);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 4]);
});

test('deckToText で元の形式に戻せる', () => {
  const r = parseDeckList('4 Ancient Tomb\nSIDEBOARD:\n2 Leyline of the Void');
  const text = deckToText(r);
  assert.equal(text, '4 Ancient Tomb\n\nSIDEBOARD:\n2 Leyline of the Void');
  assert.deepEqual(parseDeckList(text).main, r.main);
  assert.equal(countCards(r.main), 4);
});

test('「SIDEBOARD:」の行がなく、空行で2つに分かれていたら、2つ目をサイドボードにする（MTGO の書き出しの形）', () => {
  const r = parseDeckList('4 Brainstorm\n56 Island\n\n3 Pyroblast\n2 Hydroblast\n');
  assert.deepEqual(r.main, [{ count: 4, name: 'Brainstorm' }, { count: 56, name: 'Island' }]);
  assert.deepEqual(r.side, [{ count: 3, name: 'Pyroblast' }, { count: 2, name: 'Hydroblast' }]);
  assert.equal(r.sideByBlankLine, true);
  // 前後や途中の余分な空行・Windows の改行・コメントは数えない
  const r2 = parseDeckList('\r\n// my deck\r\n4 Brainstorm\r\n56 Island\r\n\r\n\r\n3 Pyroblast\r\n\r\n');
  assert.deepEqual(r2.side, [{ count: 3, name: 'Pyroblast' }]);
  assert.equal(r2.sideByBlankLine, true);
});

test('空行のかたまりが3つ以上なら全部メイン（種類ごとに分けたリストを読み違えない）', () => {
  const r = parseDeckList('4 Goblin Guide\n\n4 Lightning Bolt\n\n20 Mountain\n');
  assert.equal(r.main.length, 3);
  assert.deepEqual(r.side, []);
  assert.equal(r.sideByBlankLine, false);
});

test('「SIDEBOARD:」の行があれば、空行があっても今までどおり', () => {
  const r = parseDeckList('4 Brainstorm\n\n56 Island\n\nSIDEBOARD:\n3 Pyroblast');
  assert.equal(r.main.length, 2);
  assert.deepEqual(r.side, [{ count: 3, name: 'Pyroblast' }]);
  assert.equal(r.sideByBlankLine, false);
  // 空行がなければ全部メイン
  const r2 = parseDeckList('4 Brainstorm\n56 Island');
  assert.deepEqual(r2.side, []);
  assert.equal(r2.sideByBlankLine, false);
});
