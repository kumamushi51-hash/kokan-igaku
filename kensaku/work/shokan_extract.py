#!/usr/bin/env python3
"""傷寒論・金匱要略 方剤選択フローチャート（shokan/index.html）から、統合検索で使うデータを取り出す。
  python3 kensaku/work/shokan_extract.py   → kensaku/work/shokan/chart.json

チャートをブラウザ（playwright）で開き、チャート自身の起動処理（同名方剤の統合・条文との同期）が終わった後の
DB と、フローチャート各パネルの方剤ノード（分岐の見出し・前提・条件）を取り出す。
チャートを差し替えたら、これを実行してから node kensaku/work/build.js を実行する。
"""
import json, asyncio
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "shokan" / "index.html"
OUT = Path(__file__).resolve().parent / "shokan" / "chart.json"

JS = r"""
() => {
  const T = el => el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '';
  // 方剤
  const books = {}; (window.BOOKS || BOOKS).forEach(b => books[b.id] = {book: b.book, chapter: b.chapter, short: b.short, tabs: b.tabs});
  // 主条文の書き下し文（チャートの全訳解説 COMMENTARY。傷寒論は §番号、金匱要略は「篇-条」→ LAB2N で通し番号）
  const kakiOf = sect => {
    if (!sect || typeof COMMENTARY === 'undefined') return '';
    const m = String(sect).match(/§(\d+)/); let n = m ? m[1] : null;
    if (!n && typeof LAB2N !== 'undefined') { const lab = String(sect).trim().split(/[\s／・]/)[0]; if (LAB2N[lab]) n = String(LAB2N[lab]); }
    const c = n && COMMENTARY[n]; if (!c || !c.kaki) return '';
    const div = document.createElement('div'); div.innerHTML = c.kaki; return (div.textContent || '').replace(/\s+/g, ' ').trim();
  };
  const db = {};
  for (const k of Object.keys(DB)) {
    const d = DB[k];
    db[k] = {name: d.name, alias: d.alias || '', book: d.book || [], sect: d.sect || '', tabname: d.tabname || '',
      shuchi: d.shuchi || '', cond: d.cond || '', kono: d.kono || '', genmon: d.genmon || '', genmonSect: d.genmonSect || '',
      extra: (d.extraGenmons || []).map(x => ({sect: x.sect, text: x.text})), kanbetsu: d.kanbetsu || '', modern: d.modern || '',
      caution: d.caution || '', herbs: d.herbs || '', kaki: kakiOf(d.genmonSect)};
  }
  // フローチャート：パネルごとの方剤ノードと、その手前の分岐の見出し
  const flows = [];
  document.querySelectorAll('.panel[id^="panel-"]').forEach(p => {
    const m = p.id.match(/^panel-(.+)-(\d+)$/); if (!m) return;
    const book = m[1], tab = +m[2];
    const hdr = T(p.querySelector(':scope > .col-hdr'));
    const root = p.querySelector('.node.c-root');
    const rootName = root ? T(root.querySelector('.node-name')) : '';
    const rootCond = root ? T(root.querySelector('.node-cond')) : '';
    p.querySelectorAll('.node[data-key]').forEach(n => {
      const key = n.getAttribute('data-key');
      if (n.classList.contains('c-root') && !DB[key]) return;
      if (!DB[key]) return;
      // 同じ列（.col）の見出し、なければ直前の兄弟の見出し
      // ノードの手前にある直近の見出し（.blabel / .col-hdr）。列（.col）の中だけを、ノードから上へさかのぼって探す
      let label = '';
      const col = n.closest('.col');
      let cur = n;
      outer: while (cur && cur !== p) {
        for (let e = cur.previousElementSibling; e; e = e.previousElementSibling) {
          if (e.classList.contains('node')) break outer;          // 別のノードより前の見出しは、そのノードのもの
          if (e.classList.contains('blabel') || e.classList.contains('col-hdr')) { label = T(e); break outer; }
          if (e.classList.contains('sec-div') || e.classList.contains('branch2')) break outer;
        }
        if (cur === col) break;
        cur = cur.parentElement;
      }
      // 直前の区切り見出し（sec-div）
      let sec = ''; let e = (col ? col.closest('.branch2, .branch3, .branch4') || col : n).previousElementSibling;
      for (let i = 0; e && i < 8; i++, e = e.previousElementSibling) { if (e.classList.contains('sec-div')) { sec = T(e); break; } }
      flows.push({key, book, tab, hdr, root: rootName, rootCond, sec, label, name: T(n.querySelector('.node-name')),
        sect: T(n.querySelector('.node-sect')), cond: T(n.querySelector('.node-cond'))});
    });
  });
  return {title: document.title, books, db, flows};
}
"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page()
        await pg.goto(SRC.as_uri())
        await pg.wait_for_timeout(1500)
        data = await pg.evaluate(JS)
        await b.close()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"方剤 {len(data['db'])}・フローのノード {len(data['flows'])} → {OUT}")

asyncio.run(main())
