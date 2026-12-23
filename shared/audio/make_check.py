#!/usr/bin/env python3
"""音声台本から「読みを確かめる語」の一覧（作業キュー）を作る
使い方: python3 shared/audio/make_check.py ruijuho   → shared/audio/check_ruijuho.tsv を作り直す（「済」の印は引き継ぐ）
要: pip install fugashi unidic-lite
区分：方剤（データの方剤名）／生薬（処方の生薬名）／未知語（辞書にない語）／書き下しの語（主に書き下し文に出る2字以上の語）
推定読みは形態素解析（UniDic）によるもので、読み上げソフトの読みに近い目安
"""
import sys
BOOK=sys.argv[1] if len(sys.argv)>1 else "ruijuho"
ROOTP=__import__("os").path.dirname(__import__("os").path.abspath(__file__))+"/../.."
TTS={"ruijuho":ROOTP+"/ruijuho/work/audio/tts.py","fukusho":ROOTP+"/fukusho/work/audio/tts.py","kokan":ROOTP+"/work/audio/tts.py"}[BOOK]
import re,glob,collections,json,os,csv
ns={"__file__":os.path.abspath(TTS)}; exec(open(TTS).read().split("def parse")[0].replace("import edge_tts",""),ns)
pairs=ns['load_yomi'](); ap=ns['apply_yomi']
import fugashi; T=fugashi.Tagger()
KJ=re.compile(r'[\u3400-\u9fff\uf900-\ufaff々]')
NOKAN=set("的性者所事物時人方中上下大小日月年一二三四五六七八九十百千")
runs=collections.defaultdict(lambda:{"n":0,"k":0,"r":"","ex":"","files":set()})
for f in sorted(glob.glob(os.path.dirname(TTS)+'/scripts/*.txt')):
    fid=os.path.basename(f)[:3]
    for ln in open(f,encoding='utf-8'):
        if ln.startswith('#') and not ln.startswith('##'): continue
        isk=ln.startswith('@K'); t=ap(ln[2:].strip() if isk else ln.strip(),pairs)
        cur=[]
        for m in list(T(t))+[None]:
            if m is not None and KJ.search(m.surface) and not re.search(r'[\u3041-\u309f]',m.surface): cur.append(m); continue
            if cur:
                w=''.join(x.surface for x in cur); r=''.join(x.feature.kana or '？' for x in cur)
                s=runs[w]; s["n"]+=1; s["k"]+=isk; s["r"]=r; s["files"].add(fid)
                if not s["ex"]:
                    i=t.find(w); s["ex"]=t[max(0,i-10):i+len(w)+10]
                cur=[]
            if m is not None and KJ.search(m.surface):  # token with okurigana: own entry if unknown
                if not m.feature.kana:
                    s=runs[m.surface]; s["n"]+=1; s["k"]+=isk; s["r"]="？"; s["files"].add(fid); s["ex"]=s["ex"] or t[:40]
titles=json.load(open('/tmp/'+BOOK+'_titles.json')) if os.path.exists('/tmp/'+BOOK+'_titles.json') else []; herbs=json.load(open('/tmp/'+BOOK+'_herbs.json')) if os.path.exists('/tmp/'+BOOK+'_herbs.json') else []
OLD=str.maketrans("藥黃參當歸澤蠣圓實氣薑蔘陷龜燒轉來勞濕證膽醫鷄廣","薬黄参当帰沢蛎円実気姜参陥亀焼転来労湿証胆医鶏広")
cats={}
for no,t,y in titles: cats[t.translate(OLD)]="方剤"
for h,c in herbs: cats.setdefault(h.translate(OLD),"生薬")
rows=[]
for w,s in runs.items():
    cat=cats.get(w)
    unknown="？" in s["r"]
    classical= s["k"]*2>=s["n"] and len(w)>=2
    if cat or unknown or classical:
        rows.append([w, s["r"], s["n"], cat or ("未知語" if unknown else "書き下しの語"), s["ex"].replace("\t"," ")])
# add titles/herbs not seen in scripts as kanji
seen={r[0] for r in rows}
for w,c in cats.items():
    if w not in seen: rows.append([w,"",0,c,"（台本では仮名書き等）"])
order={"方剤":0,"生薬":1,"未知語":2,"書き下しの語":3}
rows.sort(key=lambda r:(order[r[3]],-r[2],r[0]))
OUTF=ROOTP+'/shared/audio/check_'+BOOK+'.tsv'
done=set()
if os.path.exists(OUTF):
    for l in open(OUTF,encoding='utf-8'):
        c=l.rstrip('\n').split('\t')
        if len(c)>=6 and c[5]=='済': done.add(c[0])
with open(OUTF,'w',encoding='utf-8') as f:
    f.write("# 音声台本から拾った、読みを確かめる語の一覧（作業キュー）。上から順に調べ、結果を yomi_kampo.tsv に書き、ここの「済」に印を付ける\n")
    f.write("表記\t読み上げソフト相当の推定読み\t出現数\t区分\t例\t済\n")
    for r in rows: f.write("\t".join(map(str,r))+"\t"+("済" if r[0] in done else "")+"\n")
print(collections.Counter(r[3] for r in rows), len(rows))
