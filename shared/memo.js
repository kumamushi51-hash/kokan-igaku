/* 3冊アプリ共通のメモ機能（皇漢医学・類聚方広義・腹証奇覧）
 * 各アプリの build.py が「__MEMO__」の目印（コメント）の位置にこのファイルを埋め込む。
 * - 本文・註・頭注などの段をタップするとメモ欄が開く（自動保存）
 * - 保存：この端末（localStorage）＋ 共有先
 *     claude.ai の画面：その画面の保存領域（db の memos コレクション）→ Claude にログインした全端末
 *     GitHub Pages 版：非公開リポジトリの memos/<app>.json（GitHub API、端末ごとに1回トークンを入力）
 *   claude.ai 側と GitHub 側は、定期実行の作業（scheduled task）が両方を突き合わせてつなぐ
 * - 同じ場所に2つの版があれば、新しいほう（t が大きいほう）を残す。削除は text:"" と時刻で記録
 */
window.KKMemo=(function(){
"use strict";
let C=null, M={}, PAGE=null;
const SY={db:null,dbState:"none",gh:null,ghState:"none",ghSha:null,ghTimer:null,ghBusy:false,ch:{}};
const GHKEY="kkm-gh";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const q=s=>document.querySelector(s);
const SAFE=k=>k.replace(/\|/g,":").replace(/[^A-Za-z0-9_\-.~:@+]/g,"_");
const now=()=>Date.now();
const fmtT=t=>{ const d=new Date(t); return isNaN(d)?"":`${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2,"0")}` };
const inClaude=()=>{ try{ return !!(window.claude&&window.claude.use) }catch(e){ return false } };

function load(){ try{ M=JSON.parse(localStorage.getItem(C.lsKey)||"{}")||{} }catch(e){ M={} } }
function save(){ try{ localStorage.setItem(C.lsKey,JSON.stringify(M)); return true }catch(e){ return false } }
function list(){ return Object.entries(M).filter(([k,v])=>v&&v.text&&String(v.text).trim()) }
function count(){ return list().length }
function changed(keys){ // 外から届いた変更を画面に反映
  keys.forEach(k=>{ const b=boxOf(k); if(b&&!b.querySelector("textarea")) b.outerHTML=boxHTML(k) });
  badge(); if(C.onChange) try{ C.onChange(keys) }catch(e){}
  const L=q("#kkm-list"); if(L) fillList(L);
}
// 届いた1件を取り込む（新しいほうを残す）。取り込んだら true
function take(k,v){ if(!v||typeof k!=="string") return false; const lt=M[k]?(M[k].t||0):0;
  if((+v.t||0)>lt){ M[k]={text:String(v.text||""),t:+v.t,id:String(v.id||""),a:String(v.a||""),label:String(v.label||"")}; return true } return false }
function setMemo(k,text,info){ const o=M[k]||{}; M[k]={...o,...(info||{}),text:String(text).trim()?String(text):"",t:now()}; save(); pushDb(k); ghSoon(); badge(); if(C.onChange) try{ C.onChange([k]) }catch(e){} }

/* ---------- 画面：段の印付けとメモ欄 ---------- */
function attrs(k,id,a,label){ return ` data-mk="${esc(k)}" data-mid="${esc(id)}" data-ma="${esc(a)}" data-ml="${esc(label)}"` }
function boxHTML(k){ const v=M[k]; return `<div class="memo kkm-box" data-mbox="${esc(k)}">${v&&v.text?`<div class="mv" data-medit="${esc(k)}">${esc(v.text)}<small>メモ・${fmtT(v.t)}（タップで編集）</small></div>`:""}</div>` }
function boxOf(k){ return [...document.querySelectorAll(".kkm-box")].find(b=>b.dataset.mbox===k) }
function decorate(){
  const page=q(C.page); if(!page) return;
  const info=C.pageInfo&&C.pageInfo(); if(!info) return;
  (C.blocks||[]).forEach(b=>{
    page.querySelectorAll(b.sel).forEach((el,i)=>{
      if(el.dataset.mk||el.closest(".kkm-box")) return;
      const k=`${info.id}|${b.name}${i+1}`;
      const idEl=el.id?el:el.closest("[id]"); const a=idEl&&page.contains(idEl)&&idEl!==page?idEl.id:"";
      el.dataset.mk=k; el.dataset.mid=info.id; el.dataset.ma=a; el.dataset.ml=`${info.title}・${b.label?b.label(el,i):b.name+(i+1)}`;
    });
  });
  page.querySelectorAll("[data-mk]").forEach(el=>{ const k=el.dataset.mk; if(!boxOf(k)) el.insertAdjacentHTML("afterend",boxHTML(k)) });
}
function openEd(k,src){
  const b=boxOf(k); if(!b) return;
  const old=b.querySelector("textarea"); if(old){ old.focus(); return }
  const v=M[k]||{};
  const info=src?{id:src.dataset.mid,a:src.dataset.ma,label:src.dataset.ml}:{id:v.id,a:v.a,label:v.label};
  b.innerHTML=`<div class="ed"><textarea placeholder="メモを入力（自動で保存されます）">${esc(v.text||"")}</textarea><div class="bt"><button type="button" data-mclose>閉じる</button><button type="button" data-mdel>削除</button><span class="st"></span></div></div>`;
  const ta=b.querySelector("textarea"), st=b.querySelector(".st"); let tm;
  ta.addEventListener("input",()=>{ clearTimeout(tm); tm=setTimeout(()=>{ setMemo(k,ta.value,info); st.textContent="保存しました"+(shared()?"（共有）":"") },500) });
  ta.focus();
}
function closeEd(k){ const b=boxOf(k); if(!b) return; const ta=b.querySelector("textarea");
  if(ta){ const t=ta.value, cur=M[k]?M[k].text||"":""; if((t.trim()?t:"")!==cur) setMemo(k,t) }
  b.outerHTML=boxHTML(k) }
function shared(){ return SY.dbState==="ok"||SY.ghState==="ok" }

/* ---------- 一覧・設定 ---------- */
function syncLine(){
  const a=[];
  if(inClaude()) a.push({none:"共有：準備中…",wait:"共有：準備中…",ok:"共有：claude.ai に保存（Claude にログインした全端末で自動共有）",off:"共有：claude.ai に接続できません（この端末には保存されています）",na:"共有：この画面では使えません（この端末にだけ保存）"}[SY.dbState]);
  else a.push({none:"共有：GitHub 未設定（この端末にだけ保存）",wait:"共有：GitHub と同期中…",ok:"共有：GitHub に保存（設定した全端末で自動共有）",off:"共有：GitHub に接続できません（この端末には保存され、つながったときに送ります）",bad:"共有：GitHub の鍵（トークン）かリポジトリ名が違います"}[SY.ghState]);
  if(inClaude()) a.push("GitHub 版（ホーム画面のアプリ）とは、定期の同期作業でつながります（数時間おき）。");
  return a.join("　");
}
function ghCfg(){ try{ return JSON.parse(localStorage.getItem(GHKEY)||"null") }catch(e){ return null } }
function listHTML(){
  const gh=ghCfg()||{};
  return `<p class="mnote">本文・註・頭注などをタップ（クリック）すると、その下にメモを書けます。</p><p class="mnote" id="kkm-sync">${esc(syncLine())}</p>
  ${inClaude()?"":`<details class="kkm-gh"${gh.token?"":" open"}><summary>GitHub で共有する設定（端末ごとに1回）</summary>
   <p class="mnote">非公開リポジトリにメモを保存し、この設定をした端末どうしで自動共有します。同じ端末の3冊のアプリ（皇漢医学・類聚方広義・腹証奇覧）で共通の設定です。鍵はこの端末のブラウザにだけ保存されます。</p>
   <label>リポジトリ <input id="kkm-repo" value="${esc(gh.repo||"kumamushi51-hash/kokan-memos")}" autocapitalize="off" spellcheck="false"></label>
   <label>鍵（トークン） <input id="kkm-token" type="password" value="${esc(gh.token||"")}" placeholder="github_pat_…" autocapitalize="off" spellcheck="false"></label>
   <div class="mtool"><button type="button" data-kkm="ghsave">保存して同期</button>${gh.token?`<button type="button" data-kkm="ghoff">この端末の設定を消す</button>`:""}</div></details>`}
  <div class="mtool"><button type="button" data-kkm="export">書き出し（ファイル保存）</button><label>読み込み<input type="file" accept=".json,application/json" data-kkm-import hidden></label><button type="button" data-kkm="copy">テキストでコピー</button><span class="small" id="kkm-msg"></span></div>
  <div id="kkm-list"></div>`;
}
function fillList(el){
  const L=list(); const ord=new Map((C.order?C.order():[]).map((x,i)=>[x,i]));
  L.sort((a,b)=>((ord.get(a[1].id)??1e6)-(ord.get(b[1].id)??1e6))||String(a[0]).localeCompare(String(b[0]),"ja",{numeric:true}));
  el.innerHTML=`<p class="small">${L.length}件</p>`+(L.length?L.map(([k,v])=>`<div class="mitem"><a href="#${esc(v.id)}" data-kkm-go="${esc(v.id)}" data-kkm-a="${esc(v.a||"")}">${esc(v.label||k)}</a> <span class="small">${fmtT(v.t)}</span><div class="mv">${esc(v.text)}</div></div>`).join(""):`<p class="small">まだメモはありません。</p>`);
  const s=q("#kkm-sync"); if(s) s.textContent=syncLine();
}
function renderList(container,title){
  container.innerHTML=`<div class="page"><h2>${esc(title||"メモ一覧")}</h2>${listHTML()}</div>`; fillList(q("#kkm-list"));
}
function openPanel(){
  let p=q("#kkm-panel");
  if(!p){ p=document.createElement("div"); p.id="kkm-panel"; p.setAttribute("role","dialog"); p.setAttribute("aria-label","メモ一覧"); document.body.appendChild(p) }
  p.innerHTML=`<div class="kkm-in"><div class="kkm-hd"><b>メモ一覧</b><button type="button" data-kkm="close">閉じる</button></div>${listHTML()}</div>`;
  p.hidden=false; fillList(q("#kkm-list")); document.body.classList.add("kkm-open");
}
function closePanel(){ const p=q("#kkm-panel"); if(p){ p.hidden=true; p.innerHTML="" } document.body.classList.remove("kkm-open") }
function badge(){ const n=count(); if(C.onCount) try{ C.onCount(n) }catch(e){} const f=q("#kkm-fab"); if(f) f.textContent=n?`メモ（${n}）`:"メモ"; }
function search(test){ return list().filter(([k,v])=>test(v.text)).map(([k,v])=>({id:v.id,label:v.label||k,text:v.text,a:v.a||""})) }

function exportFile(){
  const data=JSON.stringify({app:C.app,version:1,exported:new Date().toISOString(),memos:M},null,1);
  const d=new Date(); const filename=`${C.title}メモ_${d.getFullYear()}${String(d.getMonth()+1).padStart(2,"0")}${String(d.getDate()).padStart(2,"0")}.json`;
  const msg=t=>{ const m=q("#kkm-msg"); if(m) m.textContent=t };
  (async()=>{
    let dl=null; if(inClaude()) try{ dl=await window.claude.use("downloads") }catch(e){}
    if(dl){ try{ await dl.save({filename,data}); msg("書き出しました") }catch(e){ msg("書き出しを取りやめました") } return }
    const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([data],{type:"application/json"})); a.download=filename;
    document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove() },1000);
  })();
}
function importFile(file){
  const r=new FileReader(); r.onload=()=>{ const m=q("#kkm-msg"); try{ const j=JSON.parse(r.result); const src=j.memos||j; const ks=[];
    for(const [k,v] of Object.entries(src)){ if(take(k,v)) ks.push(k) }
    save(); ks.forEach(pushDb); ghSoon(); changed(ks); if(m) m.textContent=`${ks.length}件を読み込みました` }catch(e){ if(m) m.textContent="読み込めませんでした（形式が違います）" } };
  r.readAsText(file);
}

/* ---------- claude.ai の保存領域（db） ---------- */
function pushDb(k){ if(!SY.db||!M[k]) return; const v=M[k];
  const body={key:k,text:v.text||"",t:v.t||now(),id:v.id||"",a:v.a||"",label:v.label||""};
  SY.ch[k]=(SY.ch[k]||Promise.resolve()).then(()=>SY.db.doc(SAFE(k)).set(body)).catch(()=>{ SY.dbState="off"; syncShow() }); }
function syncShow(){ const s=q("#kkm-sync"); if(s) s.textContent=syncLine() }
async function initDb(){
  SY.dbState="wait"; syncShow();
  let db=null; try{ db=await window.claude.use("db") }catch(e){}
  if(!db){ SY.dbState="na"; syncShow(); return }
  let col; try{ col=db.collection("memos") }catch(e){ SY.dbState="na"; syncShow(); return }
  // 以前の版（data/users/<id>）に入れたメモがあれば取り込む（類聚方広義の初版）
  if(C.legacyUserCol) try{ const u=await window.claude.use("user"); const uid=u&&await u.id();
    if(uid){ const s=await db.collection("data/users/"+uid).get(); const ks=[]; s.docs.forEach(d=>{ const v=d.data(); if(v&&take(v.key,v)) ks.push(v.key) }); if(ks.length){ save(); changed(ks) } } }catch(e){}
  let first=true; const timer=setTimeout(()=>{ if(SY.dbState==="wait"){ SY.dbState="off"; syncShow() } },10000);
  col.onSnapshot(snap=>{
    const ks=[], remote=new Map();
    snap.docs.forEach(d=>{ const v=d.data(); if(!v||typeof v.key!=="string") return; remote.set(v.key,v); if(take(v.key,v)) ks.push(v.key) });
    if(ks.length){ save(); changed(ks) }
    if(!snap.metadata.fromCache){ clearTimeout(timer); SY.db=col; SY.dbState="ok"; syncShow();
      if(first){ first=false; Object.entries(M).forEach(([k,v])=>{ const r=remote.get(k); if(r?(+r.t||0)<(v.t||0):!!(v.text&&String(v.text).trim())) pushDb(k) }) } }
  },()=>{ clearTimeout(timer); SY.dbState="off"; syncShow() });
}

/* ---------- GitHub（非公開リポジトリの memos/<app>.json） ---------- */
const b64e=s=>{ const u=new TextEncoder().encode(s); let b=""; for(let i=0;i<u.length;i+=0x8000) b+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000)); return btoa(b) };
const b64d=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,"")),c=>c.charCodeAt(0)));
function ghSoon(){ if(!SY.gh) return; clearTimeout(SY.ghTimer); SY.ghTimer=setTimeout(ghSync,2500) }
async function ghSync(retry){
  const g=SY.gh; if(!g||SY.ghBusy) { if(g&&SY.ghBusy) ghSoon(); return }
  if(!navigator.onLine){ SY.ghState="off"; syncShow(); return }
  SY.ghBusy=true; if(SY.ghState!=="ok") { SY.ghState="wait"; syncShow() }
  const url=`https://api.github.com/repos/${g.repo}/contents/memos/${C.app}.json`;
  const H={"Accept":"application/vnd.github+json","Authorization":"Bearer "+g.token,"X-GitHub-Api-Version":"2022-11-28"};
  try{
    let remote={}, sha=null;
    const r=await fetch(url+"?ref=main&t="+now(),{headers:H,cache:"no-store"});
    if(r.status===401||r.status===403){ SY.ghState="bad"; return }
    if(r.ok){ const j=await r.json(); sha=j.sha; try{ remote=(JSON.parse(b64d(j.content||""))||{}).memos||{} }catch(e){ remote={} } }
    else if(r.status!==404){ SY.ghState=r.status===404?"bad":"off"; return }
    const ks=[]; for(const [k,v] of Object.entries(remote)){ if(take(k,v)) ks.push(k) }
    if(ks.length){ save(); changed(ks); ks.forEach(pushDb) }
    const need=Object.entries(M).some(([k,v])=>{ const x=remote[k]; return x?(+x.t||0)<(v.t||0):!!(v.text&&String(v.text).trim()) });
    if(need||!sha){
      const body={message:`メモ更新（${C.title}）`,content:b64e(JSON.stringify({app:C.app,version:1,updated:new Date().toISOString(),memos:M},null,1)),branch:"main"};
      if(sha) body.sha=sha;
      const w=await fetch(url,{method:"PUT",headers:{...H,"Content-Type":"application/json"},body:JSON.stringify(body)});
      if((w.status===409||w.status===422)&&!retry){ SY.ghBusy=false; return ghSync(true) }
      if(w.status===401||w.status===403||w.status===404){ SY.ghState="bad"; return }
      if(!w.ok){ SY.ghState="off"; return }
    }
    SY.ghState="ok";
  }catch(e){ SY.ghState="off" }
  finally{ SY.ghBusy=false; syncShow() }
}
function initGh(){ const g=ghCfg(); if(!g||!g.token||!g.repo){ SY.gh=null; SY.ghState="none"; return } SY.gh=g; ghSync() }

/* ---------- 操作 ---------- */
function onClick(ev){
  const t=ev.target;
  const go=t.closest("[data-kkm-go]");
  if(go){ ev.preventDefault(); closePanel(); C.goto(go.dataset.kkmGo,go.dataset.kkmA); return }
  const kk=t.closest("[data-kkm]");
  if(kk){ const a=kk.dataset.kkm;
    if(a==="close") closePanel();
    else if(a==="export") exportFile();
    else if(a==="copy"){ const s=list().map(([k,v])=>`■${v.label||k}（${fmtT(v.t)}）\n${v.text}`).join("\n\n"); const m=q("#kkm-msg");
      (navigator.clipboard?navigator.clipboard.writeText(s):Promise.reject()).then(()=>{ if(m) m.textContent="コピーしました" },()=>{ if(m) m.textContent="コピーできませんでした" }) }
    else if(a==="ghsave"){ const repo=(q("#kkm-repo").value||"").trim().replace(/^https:\/\/github\.com\//,"").replace(/\.git$/,""), token=(q("#kkm-token").value||"").trim();
      if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!token){ q("#kkm-msg").textContent="リポジトリ名（例：kumamushi51-hash/kokan-memos）と鍵を入れてください"; return }
      try{ localStorage.setItem(GHKEY,JSON.stringify({repo,token})) }catch(e){} initGh(); q("#kkm-msg").textContent="保存しました。同期します…" }
    else if(a==="ghoff"){ try{ localStorage.removeItem(GHKEY) }catch(e){} SY.gh=null; SY.ghState="none"; q("#kkm-msg").textContent="この端末の GitHub 設定を消しました（メモは残ります）"; syncShow() }
    else if(a==="open") openPanel();
    return }
  if(t.closest("[data-mclose]")){ closeEd(t.closest(".kkm-box").dataset.mbox); return }
  if(t.closest("[data-mdel]")){ const k=t.closest(".kkm-box").dataset.mbox; if(confirm("このメモを削除しますか？")){ setMemo(k,""); boxOf(k).outerHTML=boxHTML(k) } return }
  if(t.closest("[data-medit]")){ openEd(t.closest("[data-medit]").dataset.medit); return }
  const mb=t.closest("[data-mk]");
  if(mb&&!t.closest("a,button,input,textarea,select,label,summary,img,.kkm-box,[data-zoom]")){
    let sel=""; try{ sel=String(window.getSelection()||"") }catch(e){}
    if(!sel.trim()) openEd(mb.dataset.mk,mb);
  }
}
const CSS=`[data-mk]{cursor:pointer;border-radius:4px;transition:background .15s}
@media (hover:hover){[data-mk]:hover{background:var(--ai-soft)}}
.kkm-box{margin:4px 0 8px}
.kkm-box .mv,.mitem .mv{background:#fff6c9;color:#3b3220;border-left:4px solid #d9b43c;border-radius:4px;padding:6px 10px;font-size:14px;line-height:1.7;white-space:pre-wrap;text-align:left}
.kkm-box .mv{cursor:pointer}.mitem .mv{margin-top:4px}
.kkm-box .mv small{display:block;color:#8a7a50;font-size:11px;margin-top:2px}
.kkm-box .ed{background:var(--paper);border:1px solid #d9b43c;border-radius:6px;padding:8px}
.kkm-box textarea{width:100%;min-height:5.5em;font:inherit;font-size:16px;line-height:1.6;padding:6px 8px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--ink);resize:vertical;box-sizing:border-box}
.kkm-box .bt{display:flex;gap:8px;align-items:center;margin-top:6px;font-size:12px;color:var(--muted)}
.kkm-box .bt .st{margin-left:auto}
.kkm-box .bt button,.mtool button,.mtool label{font:inherit;font-size:13px;border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:5px;padding:2px 12px;cursor:pointer}
.mnote{font-size:12px;color:var(--muted);margin:4px 0 0}
.mtool{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0 4px}
.mitem{border-top:1px solid var(--line);padding:10px 0}
.mitem a{color:var(--ai);font-weight:700;text-decoration:none}
.kkm-gh{margin:10px 0;padding:8px 12px;border:1px solid var(--line);border-radius:6px;background:var(--paper);font-size:14px}
.kkm-gh summary{cursor:pointer;font-weight:700}
.kkm-gh label{display:block;margin:6px 0;font-size:13px}
.kkm-gh input{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:6px 8px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--ink)}
#kkm-fab{position:fixed;z-index:30;right:max(14px,env(safe-area-inset-right,0px));bottom:calc(14px + env(safe-area-inset-bottom,0px));font:inherit;font-size:14px;font-weight:700;padding:9px 16px;border:0;border-radius:999px;background:#d9b43c;color:#2a2410;box-shadow:0 2px 10px rgba(0,0,0,.25);cursor:pointer}
#kkm-panel{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.35);display:flex;justify-content:center;align-items:flex-start;padding:calc(20px + env(safe-area-inset-top,0px)) 12px 20px;overflow:auto}
#kkm-panel[hidden]{display:none}
#kkm-panel .kkm-in{background:var(--paper);color:var(--ink);border-radius:10px;max-width:760px;width:100%;padding:14px 18px 20px;box-shadow:0 6px 30px rgba(0,0,0,.3)}
#kkm-panel .kkm-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}
#kkm-panel .kkm-hd button{font:inherit;font-size:13px;border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:5px;padding:2px 12px;cursor:pointer}
body.kkm-open{overflow:hidden}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .kkm-box .mv,:root:not([data-theme="light"]) .mitem .mv{background:#4a4120;color:#f3ead0;border-left-color:#c9a23a}}`;

function init(cfg){
  C=cfg; load();
  const st=document.createElement("style"); st.textContent=CSS; document.head.appendChild(st);
  if(cfg.fab!==false){ const f=document.createElement("button"); f.type="button"; f.id="kkm-fab"; f.dataset.kkm="open"; document.body.appendChild(f) }
  document.addEventListener("click",onClick);
  document.addEventListener("change",ev=>{ const f=ev.target.closest&&ev.target.closest("[data-kkm-import]"); if(f&&f.files[0]){ importFile(f.files[0]); f.value="" } });
  window.addEventListener("storage",ev=>{ if(ev.key===C.lsKey){ load(); badge() } if(ev.key===GHKEY) initGh() });
  document.addEventListener("keydown",ev=>{ if(ev.key==="Escape") closePanel() });
  const page=q(cfg.page); if(page){ decorate(); new MutationObserver(()=>decorate()).observe(page,{childList:true,subtree:true}) }
  badge();
  if(inClaude()) initDb(); else { initGh();
    document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible"&&SY.gh) ghSync() });
    window.addEventListener("online",()=>{ if(SY.gh) ghSync() });
    setInterval(()=>{ if(SY.gh&&document.visibilityState==="visible") ghSync() },120000); }
}
return {init,attrs,box:boxHTML,list,count,search,renderList,openPanel,fmtT};
})();
