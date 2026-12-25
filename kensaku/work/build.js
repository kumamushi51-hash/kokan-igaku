// 漢方 統合検索：3冊のデータから検索用の索引を作り、アプリを組み立てる
//   node kensaku/work/build.js
// 出力：kensaku/index.html, kensaku/sw.js（GitHub Pages 用）, kensaku/work/kensaku.html（単体で開ける版）
//       kensaku/work/notes/未対応タグ.txt（所見辞書に当たらなかったタグ。辞書を足すときの手がかり）
const fs=require('fs'), path=require('path');
const W=__dirname, APP=path.resolve(W,'..');
const load=require('./load.js'), N=require('./names.js'), X=require('./extract.js');
const {CATS, FINDINGS, SHOKEN_MAP, fukuryoku}=require('./findings.js');

const {K,R,F}=load();
const M=X.makeMatcher(FINDINGS);
const BOOKS={R:{name:'類聚方広義',path:'../ruijuho/'},K:{name:'皇漢医学',path:'../'},F:{name:'腹証奇覧',path:'../fukusho/'},J:{name:'日本東洋医学雑誌（症例報告）',path:''},S:{name:'傷寒論・金匱要略（方剤選択フローチャート）',path:'../shokan/'}};
// 傷寒論・金匱要略 方剤選択フローチャート：shokan/index.html から shokan_extract.py で取り出したもの
const CHART=(()=>{ const p=path.join(W,'shokan','chart.json'); return fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):null; })();
// 症例報告（日本東洋医学雑誌）：kensaku/work/cases/*.js
const CASES=(()=>{ const window={}; for(const f of fs.readdirSync(path.join(W,'cases')).filter(f=>/\.js$/.test(f)).sort()) eval(fs.readFileSync(path.join(W,'cases',f),'utf8')); return window.CASE_DATA||[]; })();

// ---- 1. 方剤の対応表
const entries=[...R.map(x=>['R',x]),...K.filter(x=>x.kind==='方剤').map(x=>['K',x]),...F.filter(x=>x.kind==='方剤').map(x=>['F',x])];
const known=new Set();
for(const [b,x] of entries){ const p=N.parseTitle(x.title); p.main.forEach(m=>known.add(m)); p.alias.forEach(a=>known.add(a)); }
const FORM=new Map();
const get=(key)=>{ if(!FORM.has(key)) FORM.set(key,{key,name:key,yomi:'',alias:new Set(),books:{R:[],K:[],F:[],J:[],S:[]},fu:[],ev:{},contra:{},herbs:'',cases:[],sho:null,paths:[]}); return FORM.get(key); };

const addEv=(f,fid,rec)=>{ (f.ev[fid]=f.ev[fid]||[]).push(rec); };
const unmapped={};

function mapText(text){ // 文から所見を拾う（否定は除く）
  return X.extractSpans(text,M).filter(s=>s.state!=='neg'&&s.state!=='gone');
}

for(const [b,x] of entries){
  const p=N.parseTitle(x.title);
  const mains=p.main.length?p.main:[N.canon(x.title)];
  for(const key of mains){
    const f=get(key);
    p.alias.forEach(a=>{ if(a!==key) f.alias.add(a); });
    const ref={id:x.id,title:x.title};
    if(b==='F' && x.fig) ref.fig=x.fig.src;
    f.books[b].push(ref);
    if(!f.yomi && x.yomi && mains.length===1) f.yomi=x.yomi;
    if(b==='R' && x.houzai && x.houzai.herbs) f.herbs=x.houzai.herbs.map(h=>h.name).join('・');
    if(b==='K' && !f.herbs && x.houzai && x.houzai.comp) f.herbs=x.houzai.comp;
    if(b==='R' && x.shuchi) f.shuchi=x.shuchi.yaku;
    // タグ
    for(const tag of (x.tags||[])){
      const contra=/^禁忌[:：]/.test(tag);
      const sp=mapText(tag.replace(/^禁忌[:：]/,''));
      if(!sp.length){ unmapped[tag]=(unmapped[tag]||0)+1; continue; }
      for(const fid of new Set(sp.map(s=>s.fid))){
        const side=(sp.find(s=>s.fid===fid&&s.side)||{}).side||'';
        if(contra) (f.contra[fid]=f.contra[fid]||[]).push([b,x.id,tag]);
        else addEv(f,fid,[b,x.id,'タグ',tag,side]);
      }
    }
    // 類聚方広義：主治の文
    if(b==='R' && x.shuchi && x.shuchi.yaku){
      for(const s of mapText(x.shuchi.yaku)){ addEv(f,s.fid,[b,x.id,'主治',x.shuchi.yaku.slice(Math.max(0,s.s-12),s.e+12),s.side||'']); }
    }
    // 条文の書き下しから脈を拾う（両書）
    if((b==='R'||b==='K') && Array.isArray(x.joubun)){
      for(const j of x.joubun){ const t=j.kaki||''; for(const s of mapText(t)) if(s.fid.startsWith('pl_')) addEv(f,s.fid,[b,x.id,'条文',t.slice(Math.max(0,s.s-10),s.e+10),'']); }
    }
    // 皇漢医学：腹証の論（腹証の所見だけ採る）
    if(b==='K' && x.fukusho && x.fukusho.text){
      const t=x.fukusho.text;
      for(const s of mapText(t)) if(s.fid.startsWith('ab_')) addEv(f,s.fid,[b,x.id,'腹証',t.slice(Math.max(0,s.s-14),s.e+14).replace(/\n/g,' '),s.side||'']);
    }
    // 腹証奇覧：整理済みの腹証所見
    if(b==='F'){
      for(const s of (x.shoken||[])){
        let fid=SHOKEN_MAP[s.k];
        if(s.k==='腹力') fid=fukuryoku(s.w);
        if(!fid) continue;
        addEv(f,fid,[b,x.id,s.src==='図'?'腹証図':'腹証',s.w,s.side||'',s.sure===false?1:0]);
      }
    }
  }
  for(const raw of p.fu){
    const key=N.resolveRel(raw,mains[0]||'',known);
    get(key).fu.push([b,x.id,x.title]);
  }
}

// ---- 症例報告：有効だった方剤に、その症例の所見を根拠として付ける（無効の記録も表示用に残す）
let nCase=0;
for(const a of CASES){
  for(const c of a.cases){
    nCase++;
    const text=(c.dx||'')+'。'+(c.f||'');
    const sp=mapText(text);
    for(const r of c.rx){
      const key=N.canon(r.name); const f=get(key);
      f.cases.push({a:a.id,url:a.url,title:a.title,cite:`日東医誌 ${a.vol}(${a.no}):${a.page}, ${a.year}`,n:c.n,pt:c.pt,dx:c.dx,eff:r.eff,note:r.note||''});
      if(!f.books.J.some(x=>x.id===a.id)) f.books.J.push({id:a.id,title:a.title,url:a.url});
      if(r.eff==='無効') continue;
      for(const fid of new Set(sp.map(x=>x.fid))){
        const side=(sp.find(x=>x.fid===fid&&x.side)||{}).side||'';
        addEv(f,fid,['J',a.id,'症例'+(r.eff==='一部有効'?'（一部有効）':''),`${c.pt}・${c.dx}${r.note?'（'+r.note+'）':''}`,side]);
      }
    }
  }
}

// ---- 傷寒論・金匱要略（フローチャート）：主証・主治・原文（主条文）・フローの分岐を根拠にする
let nChart=0;
if(CHART){
  const resolve=(name)=>{ // 括弧内の別名も試し、既にある方剤名に合わせる
    const p=N.parseTitle(name); const cands=[...p.main,...p.alias];
    for(const c of cands) if(FORM.has(c)||known.has(c)) return c;
    return cands[0]||N.canon(name);
  };
  const keyOf={};
  for(const [dk,d] of Object.entries(CHART.db)){
    const key=resolve(d.name); keyOf[dk]=key; const f=get(key); nChart++;
    if(!f.books.S.some(x=>x.id===dk)) f.books.S.push({id:dk,title:d.name});
    if(!f.sho) f.sho={name:d.name,cond:d.cond,shuchi:d.shuchi,genmon:d.genmon,kaki:d.kaki||'',gsect:d.genmonSect||'',sect:d.sect,kanbetsu:d.kanbetsu,modern:d.modern,kono:d.kono,
      chapters:[...new Set([].concat(d.book||[]).map(b=>CHART.books[b]?(CHART.books[b].book==='傷寒論'?CHART.books[b].short:CHART.books[b].chapter):b))]};
    if(!f.herbs && d.herbs) f.herbs=d.herbs;
    const add=(text,kind,only)=>{ if(!text) return; for(const sp of mapText(text)){ if(only&&!only(sp.fid)) continue; addEv(f,sp.fid,['S',dk,kind,text.length>60?text.slice(Math.max(0,sp.s-16),sp.e+16):text,sp.side||'']); } };
    add(d.cond,'主証'); add(d.shuchi,'主治');
    add(d.genmon,'原文');
  }
  for(const fl of CHART.flows){
    const key=keyOf[fl.key]; if(!key) continue; const f=get(key);
    const bk=CHART.books[fl.book]||{}; const chap=bk.book==='傷寒論'?bk.short:(bk.chapter||fl.book);
    const step=[fl.rootCond?`${fl.root}（${fl.rootCond}）`:fl.root, fl.sec, fl.label].filter(Boolean);
    f.paths.push({dk:fl.key,chap,hdr:fl.hdr,steps:step,cond:fl.cond,sect:fl.sect,name:fl.name});
    const lab=[fl.label,fl.cond].filter(Boolean).join('・');
    if(lab) for(const sp of mapText(lab)) addEv(f,sp.fid,['S',fl.key,'フロー',`${chap}｜${fl.hdr}｜${lab}`,sp.side||'']);
    if(fl.rootCond) for(const sp of mapText(fl.rootCond)) addEv(f,sp.fid,['S',fl.key,'フロー（前提）',`${chap}｜${fl.root}（${fl.rootCond}）`,sp.side||'']);
  }
}

// 同じ所見に同じ本から重複した根拠は1つの本として数える（表示は全部）
for(const k of Object.keys(N.EXTRACT)) if(!FORM.has(k)) console.warn('エキス対応表の方剤が索引にない:',k);
const list=[...FORM.values()].map(f=>({
  ext: (f.key in N.EXTRACT) ? (N.EXTRACT[f.key]||f.key) : '',
  key:f.key, name:f.name, yomi:f.yomi, alias:[...f.alias], herbs:f.herbs||'', shuchi:f.shuchi||'',
  books:f.books, fu:f.fu, ev:f.ev, contra:f.contra, cases:f.cases, sho:f.sho, paths:f.paths.slice(0,8)
})).sort((a,b)=>(a.yomi||a.name).localeCompare(b.yomi||b.name,'ja'));

// 方剤名の照合用（症例文の中の処方名）
const rxNames=[];
for(const f of list){ for(const nm of [f.name,...f.alias]) rxNames.push([nm,f.key]); }
rxNames.sort((a,b)=>b[0].length-a[0].length);

// ---- 2. 未対応タグの一覧
fs.mkdirSync(path.join(W,'notes'),{recursive:true});
const um=Object.entries(unmapped).sort((a,b)=>b[1]-a[1]);
fs.writeFileSync(path.join(W,'notes/未対応タグ.txt'),
  '# 所見辞書（findings.js）に当たらなかったタグ（出現数順）。病名・治療状況などは当たらなくてよい\n'+um.map(([t,n])=>n+'\t'+t).join('\n')+'\n');
const totalTags=entries.reduce((a,[b,x])=>a+(x.tags||[]).length,0);
const umCount=um.reduce((a,[,n])=>a+n,0);

// ---- 3. アプリの組み立て
const DATA={ver:'', books:BOOKS, cats:CATS, findings:FINDINGS, formulas:list.filter(f=>Object.keys(f.ev).length||f.books.R.length||f.books.K.length||f.books.F.length||f.books.J.length||f.books.S.length), nCase, nChart, allFormulas:list.map(f=>f.key), rxNames};
if(process.argv.includes('--stats')){
  console.log('症例報告',CASES.length,'本',nCase,'症例','／フローチャート',nChart,'方剤');
  console.log('方剤',list.length,'根拠あり',list.filter(f=>Object.keys(f.ev).length).length,'タグ',totalTags,'未対応',umCount,(100*umCount/totalTags).toFixed(1)+'%','種類',um.length);
  process.exit(0);
}
const ver=new Date().toISOString().replace(/[-:T]/g,'').slice(0,12);
DATA.ver=ver;
const src=fs.readFileSync(path.join(W,'app.src.html'),'utf8');
const ext=fs.readFileSync(path.join(W,'extract.js'),'utf8');
const body=src.replace('/*__DATA__*/',()=> 'window.KS_DATA='+JSON.stringify(DATA)+';').replace('/*__EXTRACT__*/',()=>ext);
fs.writeFileSync(path.join(W,'kensaku.html'),body);
const head=`<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="theme-color" content="#2f4f5f">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="漢方検索">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
`;
const tail=`
<script>
const APP_VER="${ver}";
if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).catch(()=>{}))}
function kkCheck(){if(!navigator.onLine)return;fetch("index.html?v="+Date.now(),{cache:"no-store"}).then(r=>r.text()).then(t=>{const m=t.match(/<!-- version ([0-9]+) -->/);if(m&&m[1]!==APP_VER){if(navigator.serviceWorker&&navigator.serviceWorker.getRegistration)navigator.serviceWorker.getRegistration().then(g=>g&&g.update());if(!window.KS_DIRTY)location.reload();}}).catch(()=>{})}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")kkCheck()});
window.addEventListener("load",()=>setTimeout(kkCheck,1500));
</script>
<!-- version ${ver} -->
`;
const html=body.replace('<!--__PWA_HEAD__-->',head).replace('</body>',tail+'</body>');
fs.writeFileSync(path.join(APP,'index.html'),html);
fs.writeFileSync(path.join(APP,'sw.js'),fs.readFileSync(path.join(W,'sw.template.js'),'utf8').replace('__VER__',ver));
console.log('built',ver,'方剤',DATA.formulas.length,'未対応タグ',umCount+'/'+totalTags);
