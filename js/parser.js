/*
 * デッキリスト（MTGO形式）のパーサー
 *
 *   4 Ancient Tomb
 *   4 City of Traitors
 *   SIDEBOARD:
 *   2 Chalice of the Void
 *
 * - "4x Name" 表記も可
 * - Arena 形式の末尾 "(SET) 123" は取り除く
 * - 空行、"//" "#" で始まる行は無視
 * - 同じカードが複数行にある場合は枚数を合算
 */
(function (root) {
  'use strict';

  const CARD_LINE_RE = /^(\d+)\s*[xX]?\s+(.+?)\s*$/;
  const SET_SUFFIX_RE = /\s+\([A-Za-z0-9]{2,6}\)(?:\s+[A-Za-z0-9★-]+)?$/;
  const SIDEBOARD_RE = /^side\s?board\s*:?$/i;
  const MAIN_RE = /^(deck|main\s?deck)\s*:?$/i;

  function normalizeName(name) {
    return name.replace(/\s+/g, ' ').trim();
  }

  /** カード名の比較用キー（大文字小文字を区別しない） */
  function nameKey(name) {
    return normalizeName(name).toLowerCase();
  }

  function addCard(map, name, count) {
    const key = nameKey(name);
    const entry = map.get(key);
    if (entry) {
      entry.count += count;
    } else {
      map.set(key, { count, name });
    }
  }

  /**
   * @param {string} text
   * @returns {{main: {count:number,name:string}[], side: {count:number,name:string}[], errors: {line:number,text:string}[]}}
   */
  /**
   * サイドボードの見分け方
   * ・「SIDEBOARD:」などの行があれば、その行より後がサイドボード（空行は無視）
   * ・その行がなく、カードのかたまりが空行で区切られてちょうど2つなら、2つ目がサイドボード（MTGO の書き出しの形）
   * ・かたまりが3つ以上なら全部メイン（種類ごとに空行で分けたリストを、サイドボードと読み違えないように）
   */
  function parseDeckList(text) {
    const main = new Map();
    const side = new Map();
    const errors = [];
    const lines = String(text || '').split(/\r?\n/);
    const isSkipped = (line) => !line || line.startsWith('//') || line.startsWith('#');

    // 「SIDEBOARD:」の行がないとき、空行で区切られたカードのかたまりを数える
    const hasHeader = lines.some((raw) => SIDEBOARD_RE.test(raw.trim()));
    const blockOf = new Map(); // 行番号 -> かたまりの番号
    let blocks = 0;
    if (!hasHeader) {
      let inBlock = false;
      lines.forEach((raw, index) => {
        const line = raw.trim();
        if (!line) { inBlock = false; return; }
        if (isSkipped(line) || MAIN_RE.test(line)) return;
        if (!inBlock) { blocks += 1; inBlock = true; }
        blockOf.set(index, blocks);
      });
    }
    const sideByBlankLine = !hasHeader && blocks === 2;

    let target = main;
    lines.forEach((raw, index) => {
      const line = raw.trim();
      if (isSkipped(line)) return;
      if (SIDEBOARD_RE.test(line)) { target = side; return; }
      if (MAIN_RE.test(line)) { target = main; return; }

      const m = CARD_LINE_RE.exec(line);
      if (!m) {
        errors.push({ line: index + 1, text: raw });
        return;
      }
      const count = parseInt(m[1], 10);
      const name = normalizeName(m[2].replace(SET_SUFFIX_RE, ''));
      if (count <= 0 || !name) {
        errors.push({ line: index + 1, text: raw });
        return;
      }
      addCard(sideByBlankLine && blockOf.get(index) === 2 ? side : target, name, count);
    });

    return { main: [...main.values()], side: [...side.values()], errors, sideByBlankLine };
  }

  function countCards(list) {
    return list.reduce((sum, e) => sum + e.count, 0);
  }

  /** 保存済みデッキを MTGO 形式のテキストに戻す */
  function deckToText(deck) {
    const lines = deck.main.map((e) => `${e.count} ${e.name}`);
    if (deck.side && deck.side.length) {
      lines.push('', 'SIDEBOARD:');
      deck.side.forEach((e) => lines.push(`${e.count} ${e.name}`));
    }
    return lines.join('\n');
  }

  const api = { parseDeckList, countCards, deckToText, nameKey, normalizeName };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MTG = Object.assign(root.MTG || {}, api);
  }
})(typeof window !== 'undefined' ? window : globalThis);
