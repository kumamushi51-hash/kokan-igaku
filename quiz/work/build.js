// 漢方古典クイズ：5つの古典のデータから問題を自動で作り、アプリを組み立てる
//   node quiz/work/build.js
// 出力：quiz/index.html, quiz/sw.js（GitHub Pages 用）, quiz/work/notes/問題数.txt
// 問題の id は「種類-出典の id」で決まるので、データが増えて組み立て直しても、端末に残した成績は引き継がれる
const fs = require('fs'), path = require('path');
const W = __dirname, APP = path.resolve(W, '..'), ROOT = path.resolve(APP, '..');
const load = require(path.join(ROOT, 'kensaku/work/load.js'));
const N = require(path.join(ROOT, 'kensaku/work/names.js'));
const { K, R, F } = load();
const CHART = JSON.parse(fs.readFileSync(path.join(ROOT, 'kensaku/work/shokan/chart.json'), 'utf8'));

// ---- 乱数（毎回同じ問題・選択肢になるよう、種つき）
let seed = 20261225;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const cut = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n) + '…' : s; };
// 表示名：括弧と「 附 …」（前後に空白のある附）を除く。附子の「附」は残す。「A 并 B」「A・B」は主の方剤を並べる
const dispName = t => { const s = N.kyu2shin(String(t)).replace(/[（(].*?[)）]/g, '').replace(/\s附\s.*$/, '').trim(); const p = N.parseTitle(String(t)); return p.main.length > 1 ? p.main.join('・') : (s.replace(/\s*并\s*/g, '・') || N.canon(t)); };
const keyOf = t => { const p = N.parseTitle(t); return p.main[0] || N.canon(t); };
const ext = k => k in N.EXTRACT;

// 方剤名を伏せる（本人の名前・別名・正式名）
function mask(text, names) {
  let s = N.kyu2shin(String(text || ''));
  const list = [...new Set(names.filter(Boolean).map(n => N.kyu2shin(n)))].sort((a, b) => b.length - a.length);
  for (const n of list) if (n.length >= 2) s = s.split(n).join('○○');
  return s.replace(/○○\s*[（(][ぁ-んァ-ンー・\s]+[)）]/g, '○○');   // 方剤名のよみがなも伏せる
}
const leaks = (text, names) => names.some(n => n && n.length >= 2 && N.kyu2shin(text).includes(N.kyu2shin(n)));

// 易しい誤答：答えと名前の頭2字が同じもの・同じ方剤（正式名が同じ）・手がかりが同じものは除く
function distractors(pool, ans, n, { sameClue } = {}) {
  const ak = N.canon(ans.name);
  const head = ans.name.slice(0, 2);
  const cand = shuffle(pool.filter(p => p.name !== ans.name && N.canon(p.name) !== ak && p.key !== ans.key && p.name.slice(0, 2) !== head && (!sameClue || !sameClue(p))));
  const out = []; const seen = new Set([ans.name]);
  for (const c of cand) { if (seen.has(c.name)) continue; seen.add(c.name); out.push(c.name); if (out.length >= n) break; }
  return out;
}

const Q = [];
function add(q) {
  if (!q.choices || q.choices.length < 4) return;
  const choices = shuffle(q.choices);
  Q.push({ ...q, choices, ans: choices.indexOf(q.choices[0]) });
}

// ================= 傷寒論・金匱要略（フローチャート） =================
const sBook = b => (CHART.books[b] || {}).book || '';
const sEntries = Object.entries(CHART.db).map(([dk, d]) => {
  const books = [].concat(d.book || []);
  const kin = books.some(b => sBook(b) === '金匱要略'), sho = books.some(b => sBook(b) === '傷寒論');
  const src = sho ? 'shokan' : (kin ? 'kinki' : 'shokan');
  const p = N.parseTitle(d.name);
  return { dk, d, name: dispName(d.name), names: [d.name, dispName(d.name), ...p.main, ...p.alias], key: keyOf(d.name), src,
    chap: books.map(b => { const x = CHART.books[b]; return x ? (x.book === '傷寒論' ? x.short : x.chapter) : ''; }).filter(Boolean) };
}).filter(e => /[湯散丸煎飲方酒]$/.test(e.name) && !/中毒|治之方|^救|^治/.test(e.name));
const sPool = src => sEntries.filter(e => e.src === src);
const sLink = e => ({ app: '傷寒論・金匱要略フローチャート', url: '../shokan/#f=' + encodeURIComponent(e.dk) });
const SRCNAME = { shokan: '傷寒論', kinki: '金匱要略', ruiju: '類聚方広義', fukusho: '腹証奇覧', kokan: '皇漢医学' };

for (const e of sEntries) {
  const d = e.d, pool = sPool(e.src), base = { src: e.src, form: e.name, ext: ext(e.key), link: sLink(e) };
  // 主証 → 方剤（臨床）
  if (clean(d.cond).length >= 6 && !leaks(d.cond, e.names)) {
    const ds = distractors(pool, e, 3, { sameClue: p => clean(p.d.cond) === clean(d.cond) });
    add({ ...base, id: 'S-cond-' + e.dk, cat: 'clin', type: '主証から方剤', q: `次の主証（適応条件）に最も合う方剤は？`, clue: clean(d.cond), choices: [e.name, ...ds],
      expl: `${e.name}の主証：${clean(d.cond)}${d.shuchi ? '。主治：' + clean(d.shuchi) : ''}` });
  }
  // 現代の応用 → 方剤（臨床）
  if (clean(d.modern).length >= 4 && !leaks(d.modern, e.names)) {
    const ds = distractors(pool, e, 3, { sameClue: p => clean(p.d.modern) === clean(d.modern) });
    add({ ...base, id: 'S-modern-' + e.dk, cat: 'clin', type: '現代の応用', q: `現代で次の病態に応用される方剤は？`, clue: cut(d.modern, 80), choices: [e.name, ...ds],
      expl: `${e.name}の現代の応用：${clean(d.modern)}${d.cond ? '。主証：' + clean(d.cond) : ''}` });
  }
  // 鑑別（臨床）：「X（特徴）」の X を当てる
  if (d.kanbetsu) {
    const segs = d.kanbetsu.split('｜').map(s => s.match(/^\s*([^（(※]+?)\s*[（(](.+)[)）]\s*$/)).filter(Boolean);
    const inList = new Set(segs.map(m => N.canon(dispName(m[1]))));
    segs.slice(0, 2).forEach((m, i) => {
      const xn = dispName(m[1]); const feat = clean(m[2]).replace(/^[^\s]+-\d+\s*/, '').replace(/§\d+(・§?\d+)*\s*/g, '').trim();
      const x = sEntries.find(p => p.name === xn || N.canon(p.name) === N.canon(xn));
      if (!x || feat.length < 2 || leaks(feat, x.names)) return;
      const pool2 = sEntries.filter(p => !inList.has(N.canon(p.name)) && p.name !== e.name);
      const ds = distractors(pool2, x, 3);
      add({ ...base, id: `S-kb-${e.dk}-${i}`, cat: 'clin', type: '鑑別', q: `${e.name}と鑑別する方剤のうち、「${feat}」が特徴なのは？`, choices: [x.name, ...ds],
        expl: `${e.name}の鑑別：${clean(d.kanbetsu)}` });
    });
  }
  // 主条文（書き下し文）→ 方剤（知識）。利用者の指定で、古典の文は書き下し文で出す
  if (clean(d.kaki).replace(/[^\u3400-\u9fffぁ-ん]/g, '').length >= 20) {
    const m = mask(d.kaki, e.names);
    if (m.includes('○○') && !leaks(m, e.names) && m.replace(/[^\u3400-\u9fffぁ-ん]/g, '').replace(/之を主る|これを主る|宜しく|に宜し/g, '').length >= 18) {
      const ds = distractors(pool, e, 3);
      add({ ...base, id: 'S-gen-' + e.dk, cat: 'know', type: '条文から方剤', q: `次の条文（○○が方剤名）の方剤は？`, clue: cut(m, 150), choices: [e.name, ...ds], expl: `${d.genmonSect ? d.genmonSect + '：' : ''}${clean(d.kaki)}` });
    }
  }
  // 方意（知識）
  if (clean(d.kono).length >= 4) {
    const others = shuffle(sEntries.filter(p => p.name !== e.name && clean(p.d.kono).length >= 4 && clean(p.d.kono) !== clean(d.kono) && p.name.slice(0, 2) !== e.name.slice(0, 2)));
    const ds = [...new Set(others.map(p => clean(p.d.kono)))].slice(0, 3);
    add({ ...base, id: 'S-kono-' + e.dk, cat: 'know', type: '方意', q: `${e.name}の方意（はたらき）は？`, choices: [N.kyu2shin(clean(d.kono)), ...ds.map(x => N.kyu2shin(x))], expl: `${e.name}の方意：${clean(d.kono)}${d.cond ? '。主証：' + clean(d.cond) : ''}` });
  }
  // 構成生薬（知識）
  if (d.herbs) addHerbQ(e.name, e.key, d.herbs.replace(/[（(][^）)]*[）)]/g, '').split(/[・、]/).map(h => h.replace(/[〇一二三四五六七八九十百半两兩斤升合枚個箇枚分銖g（(].*$/, '').trim()), base, 'S-herb-' + e.dk);
}

// ================= 類聚方広義 =================
const rEntries = R.map(x => ({ x, name: dispName(x.title), key: keyOf(x.title), names: [x.title, dispName(x.title), ...N.parseTitle(x.title).main, ...N.parseTitle(x.title).alias] }));
for (const e of rEntries) {
  const x = e.x, base = { src: 'ruiju', form: e.name, ext: ext(e.key), link: { app: '類聚方広義', url: '../ruijuho/#' + encodeURIComponent(x.id) } };
  const sy = x.shuchi && x.shuchi.yaku;
  if (sy && clean(sy).length >= 8) {
    const m = mask(sy, e.names);
    if (!leaks(m, e.names)) {
      const ds = distractors(rEntries, e, 3, { sameClue: p => p.x.shuchi && clean(p.x.shuchi.yaku) === clean(sy) });
      add({ ...base, id: 'R-shuchi-' + x.id, cat: 'clin', type: '主治から方剤', q: `類聚方広義で、次の主治をもつ方剤は？`, clue: cut(m, 110), choices: [e.name, ...ds], expl: `${e.name}の主治：${clean(sy)}` });
    }
  }
  if (x.houzai && x.houzai.herbs) addHerbQ(e.name, e.key, x.houzai.herbs.map(h => N.kyu2shin(h.name)), base, 'R-herb-' + x.id);
}

// ================= 腹証奇覧 =================
const fEntries = F.filter(x => x.kind === '方剤').map(x => ({ x, name: dispName(x.title), key: keyOf(x.title), names: [x.title, dispName(x.title), ...N.parseTitle(x.title).main] }));
for (const e of fEntries) {
  const x = e.x, base = { src: 'fukusho', form: e.name, ext: ext(e.key), link: { app: '腹証奇覧', url: '../fukusho/#' + encodeURIComponent(x.id) } };
  // 腹証図 → 方剤（臨床）
  if (x.fig && x.fig.src) {
    const ds = distractors(fEntries, e, 3);
    add({ ...base, id: 'F-fig-' + x.id, cat: 'clin', type: '腹証図', q: `腹証奇覧のこの図は、どの方剤の腹証？`, img: '../fukusho/' + x.fig.src, choices: [e.name, ...ds],
      expl: `${e.name}の腹証図。${x.fig.desc ? clean(x.fig.desc) : ''}` });
  }
  // 腹証所見 → 方剤（臨床）
  const sh = (x.shoken || []).filter(s => s.k && s.k !== 'その他' && s.k !== '腹力');
  const items = [...new Set(sh.map(s => s.k + (s.side && s.side !== '中央' && s.side !== '' ? `（${s.side}）` : '')))];
  if (items.length >= 2) {
    const sig = [...new Set(sh.map(s => s.k))].sort().join('・');
    const ds = distractors(fEntries, e, 3, { sameClue: p => [...new Set((p.x.shoken || []).filter(s => s.k && s.k !== 'その他' && s.k !== '腹力').map(s => s.k))].sort().join('・') === sig });
    const rk = (x.shoken || []).find(s => s.k === '腹力');
    add({ ...base, id: 'F-shoken-' + x.id, cat: 'clin', type: '腹証所見', q: `腹証奇覧で、次の腹証をとる方剤は？`, clue: items.join('・'), choices: [e.name, ...ds],
      expl: `${e.name}の腹証：${items.join('・')}${rk ? '。腹力：' + clean(rk.w) : ''}` });
  }
}

// ================= 皇漢医学 =================
const kForms = K.filter(x => x.kind === '方剤');
const kEntries = kForms.map(x => ({ x, name: dispName(x.title), key: keyOf(x.title), names: [x.title, dispName(x.title), ...N.parseTitle(x.title).main, ...N.parseTitle(x.title).alias] }));
const tagDf = {}; kForms.forEach(x => new Set(x.tags || []).forEach(t => tagDf[t] = (tagDf[t] || 0) + 1));
for (const e of kEntries) {
  const x = e.x, base = { src: 'kokan', form: e.name, ext: ext(e.key), link: { app: '皇漢医学', url: '../#' + encodeURIComponent(x.id) } };
  // 症状 → 方剤（臨床）：その方剤に特徴的な（ほかの方剤にあまり出てこない）症状を4つ
  const tags = (x.tags || []).filter(t => !/^禁忌/.test(t) && t.length <= 18 && !leaks(t, e.names)).sort((a, b) => (tagDf[a] || 0) - (tagDf[b] || 0)).slice(0, 4);
  if (tags.length >= 3) {
    const ds = distractors(kEntries, e, 3);
    add({ ...base, id: 'K-tags-' + x.id, cat: 'clin', type: '症状から方剤', q: `皇漢医学で、次の症状・病態に用いるとされる方剤は？`, clue: tags.join('／'), choices: [e.name, ...ds], expl: `${e.name}の主な適応（皇漢医学のタグより）：${(x.tags || []).slice(0, 12).join('、')}` });
  }
  // 腹証の論 → 方剤（臨床）
  const ft = x.fukusho && x.fukusho.text;
  if (ft && clean(ft).length >= 20) {
    const m = mask(ft, e.names);
    if (!leaks(m, e.names)) {
      const ds = distractors(kEntries, e, 3);
      add({ ...base, id: 'K-fuku-' + x.id, cat: 'clin', type: '腹証から方剤', q: `皇漢医学で、次の腹証の記載がある方剤は？`, clue: cut(m, 120), choices: [e.name, ...ds], expl: `${e.name}の腹証（湯本求真）：${cut(ft, 300)}` });
    }
  }
  // 構成（知識）
  if (x.houzai && x.houzai.comp) addHerbQ(e.name, e.key, x.houzai.comp.replace(/[（(][^）)]*[）)]/g, ' ').split(/[・、\s]+/).map(h => h.replace(/[0-9０-９.].*$/, '').replace(/^各|各$/g, '').trim()).filter(h => /^[\u3400-\u9fff]{1,5}$/.test(h) && !/成人|小児|一日|日量/.test(h)), base, 'K-herb-' + x.id);
}

// ---- 構成生薬の問題（知識）：含まれる生薬を1つ選ぶ。誤答はよく使われる生薬のうち含まれないもの
function addHerbQ(name, key, herbsRaw, base, id) {
  const herbs = [...new Set(herbsRaw.map(h => N.kyu2shin(String(h)).replace(/[^\u3400-\u9fff]/g, '').replace(/(各等分|各等|各分|等分|各|等|大者|少許|焼|屑)$/, '').replace(/亂/g, '乱'))
    .filter(h => h && h.length <= 5 && !/(湯|散|丸|飲)$/.test(h) && !/^[一二三四五六七八九十百半]+[両兩分銖斤升合枚]?$/.test(h) && !/^(等分|成人|太)$/.test(h) && !/[勺]$/.test(h)))];
  if (herbs.length < 2) return;
  const COMMON = ['桂枝', '芍薬', '甘草', '生姜', '大棗', '麻黄', '杏仁', '石膏', '柴胡', '黄芩', '半夏', '人参', '茯苓', '白朮', '朮', '沢瀉', '猪苓', '大黄', '芒硝', '厚朴', '枳実', '附子', '乾姜', '細辛', '五味子', '当帰', '川芎', '地黄', '牡丹皮', '桃仁', '黄連', '黄柏', '山梔子', '梔子', '葛根', '知母', '粳米', '阿膠', '麦門冬', '竜骨', '牡蛎', '呉茱萸', '山茱萸', '薯蕷', '茵蔯蒿', '防已', '黄耆', '栝楼根', '栝楼実', '薤白', '蜀椒', '膠飴', '香豉'];
  const has = h => herbs.some(x => x === h || x.includes(h) || h.includes(x));
  const pool = shuffle(COMMON.filter(h => !has(h)));
  if (pool.length < 3) return;
  const right = herbs[Math.floor(rnd() * herbs.length)];
  add({ ...base, id, cat: 'know', type: '構成生薬', q: `${name}に含まれる生薬は？`, choices: [right, ...pool.slice(0, 3)], expl: `${name}の構成：${herbs.join('・')}` });
}

// ---- 重複を除いて出力
const seen = new Set(); const QS = [];
for (const q of Q) { const k = q.id; if (seen.has(k)) continue; seen.add(k); QS.push(q); }
const stat = {};
for (const q of QS) { const k = SRCNAME[q.src] + '／' + (q.cat === 'clin' ? '臨床' : '知識') + '／' + q.type; stat[k] = (stat[k] || 0) + 1; }
fs.mkdirSync(path.join(W, 'notes'), { recursive: true });
fs.writeFileSync(path.join(W, 'notes/問題数.txt'), `合計 ${QS.length} 問\n` + Object.entries(stat).sort().map(([k, v]) => `${v}\t${k}`).join('\n') + '\n');

const ver = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const DATA = { ver, src: SRCNAME, q: QS };
const src = fs.readFileSync(path.join(W, 'app.src.html'), 'utf8');
const html = src.replace('/*__DATA__*/', () => 'window.QZ=' + JSON.stringify(DATA) + ';').replace(/__VER__/g, ver);
fs.writeFileSync(path.join(APP, 'index.html'), html);
fs.writeFileSync(path.join(APP, 'sw.js'), fs.readFileSync(path.join(W, 'sw.template.js'), 'utf8').replace('__VER__', ver));
console.log('built', ver, '問題', QS.length);
console.log(Object.entries(stat).sort().map(([k, v]) => `  ${v}\t${k}`).join('\n'));
