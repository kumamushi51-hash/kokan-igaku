#!/usr/bin/env python3
"""方伎雑誌 リスニング用台本を data_v*.js から作る：python3 hogi/work/audio/make_script.py
利用者の指定（2026-12-31）で、読むのは見出しと現代語訳だけ（原文・要点・語注・要確認は読まない）。
短い話（300字未満）が続くところは、1本にまとめる（同じ巻の中で、合わせて1800字ほどまで）。
台本は hogi/work/audio/scripts/NNN_<最初の話の id>.txt（NNN は最初の話の番号。番号は Word版と同じ）。"""
import json, re, subprocess
from pathlib import Path
HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "data"
D = json.loads(subprocess.run(["node", "-e", "global.window={};const fs=require('fs');for(const f of fs.readdirSync(process.argv[1]).sort())require(process.argv[1]+'/'+f);console.log(JSON.stringify(window.HOGI_DATA))", str(DATA)], capture_output=True, text=True, check=True).stdout)
def pos(e):
    m = re.match(r"v(\d)-k(\d+)([RL])(\d+)", e["id"]); return int(m[1]), int(m[2]), m[3] == "L", int(m[4])
D.sort(key=pos)
for i, e in enumerate(D, 1): e["no"] = i
KAN = " 一二三"
# 括弧・図など、読み上げ用の個別の直し（本文の表記 → 台本の表記）。本文を直して当たらなくなったら止まる
FIX = [ln.split("\t") for ln in (HERE / "fix.tsv").read_text(encoding="utf-8").splitlines() if ln and not ln.startswith("#")]
USED = set()
def y(s):
    for a, b in FIX:
        if a in s: s = s.replace(a, b); USED.add(a)
    s = re.sub(r"〔([^〕]*。)〕", r"\1", s)
    s = re.sub(r"[〔（]([^〕）]*)[〕）]([。、」]?)", lambda m: "、つまり" + m[1] + m[2], s)
    s = re.sub(r"^(\S{1,8})　", r"\1。", s).replace("　", "、")
    for a, b in (("。、", "。"), ("、、", "、"), ("、。", "。")): s = s.replace(a, b)
    return s
def head(e):  # 見出しの「：」は間にする
    return y(re.sub(r"：", "、", e["title"]))
groups = []
for e in D:
    g = groups[-1] if groups else None
    if g and len(e["yaku"]) < 300 and all(len(x["yaku"]) < 300 for x in g) and g[0]["vol"] == e["vol"] and sum(len(x["yaku"]) for x in g) + len(e["yaku"]) <= 1800: g.append(e)
    else: groups.append([e])
def main():
    out = HERE / "scripts"; out.mkdir(exist_ok=True); keep = set()
    for g in groups:
        a, b = g[0], g[-1]
        no = f"{a['no']}" + (f"–{b['no']}" if len(g) > 1 else "")
        L = [f"#title {no}　{a['title']}" + (f"　ほか{len(g)-1}話" if len(g) > 1 else ""), f"#src 方伎雑誌 巻{KAN[a['vol']]}", ""]
        if a["no"] == 1 or D[a["no"] - 2]["vol"] != a["vol"]: L += [f"## 方伎雑誌、巻{KAN[a['vol']]}", ""]
        for e in g:
            L += [f"## 第{e['no']}話、{head(e)}", *[y(p) for p in e["yaku"].split("\n")], ""]
        p = out / f"{a['no']:03d}_{a['id']}.txt"; keep.add(p.name)
        p.write_text("\n".join(L).rstrip() + "\n", encoding="utf-8")
    for p in out.glob("*.txt"):
        if p.name not in keep: p.unlink()
    un = [a for a, _ in FIX if a not in USED]
    if un: raise SystemExit(f"fix.tsv で当たらない行：{un}")
    print(len(groups), "本", sum(len(e["yaku"]) for e in D), "字")
if __name__ == "__main__": main()
