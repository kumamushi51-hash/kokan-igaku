# 方伎雑誌（尾台榕堂、錦森堂、明治3年序）の原本画像を国立国会図書館デジタルコレクションから IIIF で取得する。
# 巻1＝pid 833382（57コマ）、巻2＝833383（58コマ）、巻3＝833384（66コマ）。いずれもインターネット公開（保護期間満了）。
# GitHub Actions（.github/workflows/hogi_images.yml）で実行する想定（サンドボックスからは届かない）。
# 出力：hogi/work/images/v1〜v3/koma_XXXX.jpg（XXXX＝NDL のコマ番号）、images/info.tsv
# 既にある画像は取り直さない（途中で止まっても再実行で続きから）。
import json, os, time, io, urllib.request
from PIL import Image

PIDS = ["833382", "833383", "833384"]
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.environ.get("OUT", "images"))
MAXSIDE = 3000          # 長辺の上限
UA = {"User-Agent": "Mozilla/5.0 (kokan-igaku study app; personal use)"}

def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception as e:
            print("  retry", i + 1, url, e, flush=True)
            time.sleep(5 * (i + 1))
    raise RuntimeError("取得失敗: " + url)

def label(x):
    l = x.get("label", "")
    if isinstance(l, dict):  # v3
        for v in l.values():
            return " ".join(v)
    if isinstance(l, list):
        return " ".join(i.get("@value", str(i)) if isinstance(i, dict) else str(i) for i in l)
    return str(l)

def canvases(d):
    """(canvas label, image service id or direct url) を返す。v2/v3 両対応"""
    out = []
    if "sequences" in d:  # v2
        for c in d["sequences"][0]["canvases"]:
            res = c["images"][0]["resource"]
            svc = res.get("service", {})
            if isinstance(svc, list): svc = svc[0]
            out.append((label(c), svc.get("@id") or svc.get("id"), res.get("@id")))
    else:  # v3
        for c in d.get("items", []):
            body = c["items"][0]["items"][0]["body"]
            svc = body.get("service", [{}])
            if isinstance(svc, list): svc = svc[0] if svc else {}
            out.append((label(c), svc.get("@id") or svc.get("id"), body.get("id")))
    return out

def main():
    os.makedirs(BASE, exist_ok=True)
    info = []
    for vi, pid in enumerate(PIDS, 1):
        md = json.loads(get(f"https://dl.ndl.go.jp/api/iiif/{pid}/manifest.json"))
        vol = f"v{vi}"
        os.makedirs(f"{BASE}/{vol}", exist_ok=True)
        with open(f"{BASE}/manifest_{vol}.json", "w", encoding="utf-8") as f:
            json.dump(md, f, ensure_ascii=False, indent=1)
        cs = canvases(md)
        print(f"{vol}: {label(md)}  {len(cs)}コマ", flush=True)
        for k, (cl, svc, direct) in enumerate(cs, 1):
            path = f"{BASE}/{vol}/koma_{k:04d}.jpg"
            src = None
            if not os.path.exists(path):
                tried = ([f"{svc}/full/full/0/default.jpg"] if svc else []) + ([direct] if direct else [])
                raw = None
                for t in tried:
                    try:
                        raw = get(t, 3); src = t; break
                    except Exception:
                        continue
                if raw is None:
                    print("  失敗", vol, k, flush=True); continue
                im = Image.open(io.BytesIO(raw)); im.load()
                if max(im.size) > MAXSIDE:
                    im.thumbnail((MAXSIDE, MAXSIDE), Image.LANCZOS)
                im.convert("RGB").save(path, "JPEG", quality=80, optimize=True)
                time.sleep(1.0)  # 相手サーバーに配慮
                if k % 20 == 0: print(f"  {vol} {k}/{len(cs)}", flush=True)
            info.append((vol, k, cl, src or svc or direct or ""))
    with open(f"{BASE}/info.tsv", "w", encoding="utf-8") as f:
        f.write("冊\tコマ\tラベル\t元URL\n")
        for r in info: f.write("\t".join(map(str, r)) + "\n")
    print("完了", len(info), "コマ")

if __name__ == "__main__":
    main()
