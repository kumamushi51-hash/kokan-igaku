// 方伎雑誌 Word 版（原文・現代語訳・治験の要点・語注・要確認・索引）： node hogi/work/build_docx.js
// 類聚方広義の Word 版（ruijuho/work/build_docx.js）と同じ体裁。出力：hogi/work/方伎雑誌_原文・現代語訳.docx
const fs=require('fs'), path=require('path'), vm=require('vm');
const {Document,Packer,Paragraph,TextRun,HeadingLevel,AlignmentType,Footer,PageNumber,PageBreak,TableOfContents,Bookmark,InternalHyperlink}=require('docx');
const dir=path.join(__dirname,'data');
const ctx={window:{}}; vm.createContext(ctx);
fs.readdirSync(dir).filter(f=>/^data_.*\.js$/.test(f)).sort().forEach(f=>vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),ctx));
const key=e=>{const m=e.id.match(/^v(\d)-k(\d+)([RL])(\d+)$/); return m[1]*1e6+m[2]*1e3+(m[3]==='L'?100:0)+ +m[4]};
const D=ctx.window.HOGI_DATA.slice().sort((a,b)=>key(a)-key(b)); D.forEach((e,i)=>e.no=i+1);
const KAN=['','一','二','三'];
const MIN='Yu Mincho', GO='Yu Gothic', AI='5B3A6B', GR='666666';
const r=(t,o={})=>new TextRun({text:t,font:{ascii:MIN,eastAsia:MIN,hAnsi:MIN},...o});
const IND={left:360};
const para=(children,o={})=>new Paragraph({children,spacing:{after:100,line:340},indent:IND,...o});
const label=(t,c=AI)=>new Paragraph({children:[r(t,{bold:true,color:c})],spacing:{before:160,after:60},keepNext:true});
const H1=t=>new Paragraph({heading:HeadingLevel.HEADING_1,children:[r(t)],pageBreakBefore:true});
const note=t=>new Paragraph({children:[r(t,{size:18,color:GR})],spacing:{after:80}});
// 原文：振り仮名（漢字の後の仮名だけの括弧）は小さい灰色の字にする。｜は振り仮名のかかり始めの印なので除く
const kaki=t=>t.replace(/｜/g,'').split(/((?<=[一-龯㐀-䶿々𠀀-𯿿])（[ぁ-ゖァ-ヺー]+）)/u).filter(Boolean).map((x,i)=>/^（[ぁ-ゖァ-ヺー]+）$/.test(x)?r(x,{size:15,color:GR}):r(x,{size:23}));
const lines=(s,f)=>s.split('\n').forEach(x=>out.push(para(f(x))));
const dl=(k,v)=>para([r(k,{bold:true,size:20}),r('　'+v,{size:20})],{spacing:{after:40,line:300}});
const out=[];
const C=(t,size,o={},p={})=>new Paragraph({alignment:AlignmentType.CENTER,children:[r(t,{size,...o})],...p});
out.push(C('方伎雑誌',56,{bold:true},{spacing:{before:2400,after:400}}));
out.push(C('尾台榕堂 著　―　原文・現代語訳',26));
out.push(C('底本：『方伎雑誌』全三巻（錦森堂、明治三年序）　国立国会図書館デジタルコレクション',20,{color:'555555'},{spacing:{before:600}}));
const L=t=>new Paragraph({children:[r(t,{size:20,color:'555555'})],spacing:{after:80,line:320}});
out.push(new Paragraph({children:[r('凡例',{bold:true,color:AI})],spacing:{before:800,after:80}}));
[ '一話ごとに、原文、現代語訳、語注、要確認の順に記す。治験は、初めに要点（患者・処方・所見・経過）を置く。',
  '話の番号・見出し・種類・索引語は原本にはなく、この本で付けたもの。',
  '原文は、仮名と漢字を今の字体に改め、句読点・濁点・段落・振り仮名（括弧内の小字）を補った。序・跋は原本が漢文なので、書き下し文にした。',
  '現代語訳は学習用の試訳。〔　〕は原本の割注。',
  'コマは国立国会図書館デジタルコレクションの画像番号（R＝右頁、L＝左頁）。',
  '要確認は、判読や解釈に迷った点。',
  '内容は江戸末から明治初めの医療の記録で、水銀・ヒ素など、いまは危険とされる薬や、当時の差別的な語も原文のまま訳した。そのまま診療に用いるものではない。',
].forEach(t=>out.push(L('・'+t)));
out.push(new Paragraph({children:[new PageBreak()]}));
out.push(new TableOfContents('目次',{hyperlink:true,headingStyleRange:'1-2',
  cachedEntries:[1,2,3].flatMap(v=>[{title:'巻'+KAN[v],level:1,href:'vol'+v},...D.filter(e=>e.vol===v).map(e=>({title:`${e.no}　${e.title}`,level:2,href:'w'+e.no}))]).concat([{title:'方剤索引',level:1,href:'ixf'},{title:'症状索引（治験）',level:1,href:'ixs'}])}));
const H1b=(t,id)=>new Paragraph({heading:HeadingLevel.HEADING_1,children:[new Bookmark({id,children:[r(t)]})],pageBreakBefore:true});
let vol=0;
D.forEach(e=>{
  if(e.vol!==vol){ vol=e.vol; out.push(H1b('巻'+KAN[vol],'vol'+vol)); }
  out.push(new Paragraph({heading:HeadingLevel.HEADING_2,children:[new Bookmark({id:'w'+e.no,children:[r(`${e.no}　${e.title}`)]})]}));
  out.push(note(`${e.kind}　原本 巻${KAN[e.vol]} コマ ${e.koma[0]}${e.koma[1]!==e.koma[0]?'–'+e.koma[1]:''}${(e.tags||[]).length?'　索引語：'+e.tags.join('・'):''}`));
  if(e.kind==='治験'){
    out.push(label('要点'));
    if(e.kanja) out.push(dl('患者',e.kanja));
    (e.fang||[]).forEach((f,i)=>out.push(dl(i?'　　':'処方',f.n+(f.role?`　― ${f.role}`:''))));
    (e.shoken||[]).forEach(([k,v])=>out.push(dl(k,v)));
    if((e.keika||[]).length){ out.push(dl('経過','')); e.keika.forEach(([k,v])=>out.push(para([r(k,{bold:true,size:20,color:'555555'}),r('　'+v,{size:20})],{indent:{left:720},spacing:{after:40,line:300}}))); }
  }
  out.push(label(e.kanbun?'原文（書き下し）':'原文')); lines(e.gen,kaki);
  out.push(label('現代語訳')); lines(e.yaku,x=>[r(x)]);
  if((e.gochu||[]).length){ out.push(label('語注','555555')); e.gochu.forEach(([a,b])=>out.push(dl(a,b))); }
  if((e.yoso||[]).length) out.push(note('ほかの本での引用：'+e.yoso.map(x=>x.t).join('／')));
  if((e.check||[]).length) out.push(note('要確認：'+e.check.join('／')));
});
// 索引：話の番号（押すとその話へ移る）
const body=out.splice(0); // 索引は2段組みの別セクションにする
function index(title,id,desc,items){
  out.push(H1b(title,id)); out.push(note(desc));
  const m=new Map(); items.forEach(([k,n])=>{ if(!m.has(k)) m.set(k,new Set()); m.get(k).add(n); });
  [...m].sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0],'ja')).forEach(([k,s])=>out.push(new Paragraph({indent:{left:360,hanging:360},spacing:{after:30,line:300},
    children:[r(k),r('　'),...[...s].flatMap((n,i)=>[...(i?[r('、')]:[]),new InternalHyperlink({anchor:'w'+n,children:[r(String(n),{color:AI})]})])]})));
}
index('方剤索引','ixf','数字は話の番号。Ctrl キーを押しながらクリックすると、その話へ移る。出てくる話の多い順。',D.flatMap(e=>(e.fang||[]).map(f=>[f.n,e.no])));
index('症状索引（治験）','ixs','治験の話に付けた索引語（主に現代語の症状）。数字は話の番号。出てくる話の多い順。',D.filter(e=>e.kind==='治験').flatMap(e=>(e.tags||[]).map(t=>[t,e.no])));
const doc=new Document({
  features:{updateFields:true}, creator:'栗原智', title:'方伎雑誌 原文・現代語訳',
  styles:{default:{document:{run:{font:MIN,size:21}}},
    paragraphStyles:[
      {id:'Heading1',name:'Heading 1',basedOn:'Normal',next:'Normal',quickFormat:true,run:{font:GO,size:36,bold:true,color:'2A2420'},paragraph:{spacing:{before:240,after:240},keepNext:true,outlineLevel:0}},
      {id:'Heading2',name:'Heading 2',basedOn:'Normal',next:'Normal',quickFormat:true,run:{font:GO,size:28,bold:true,color:AI},paragraph:{spacing:{before:480,after:80},keepNext:true,outlineLevel:1,border:{bottom:{style:'single',size:6,color:AI,space:2}}}}]},
  sections:[[body],[out,{count:2,space:500}]].map(([children,column])=>({properties:{column,page:{margin:{top:1134,bottom:1134,left:1134,right:1134}}},
    footers:{default:new Footer({children:[new Paragraph({alignment:AlignmentType.CENTER,children:[new TextRun({children:[PageNumber.CURRENT],size:18})]})]})},
    children}))});
Packer.toBuffer(doc).then(b=>{const o=path.join(__dirname,'方伎雑誌_原文・現代語訳.docx');fs.writeFileSync(o,b);console.log('written',o,D.length,'話',b.length);});
