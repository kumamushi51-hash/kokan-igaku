# 使い方: python3 hogi/work/crop.py v1 9 10 …（冊 コマ番号）→ /tmp/hg_crops/ に頁ごとの画像を作る
# 1コマ＝見開き2頁。R（右頁）が先、L（左頁）が後。1頁は10行前後、各行は上から下、右の行から左の行へ読む。
import sys, os
from PIL import Image
base = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'images')
out = '/tmp/hg_crops/'; os.makedirs(out, exist_ok=True)
v = sys.argv[1]
for k in map(int, sys.argv[2:]):
    im = Image.open(f'{base}/{v}/koma_{k:04d}.jpg').convert('L'); W, H = im.size
    for p, x0, x1 in (('R', .47, .92), ('L', .05, .52)):
        c = im.crop((int(W*x0), int(H*.10), int(W*x1), int(H*.93)))
        c.resize((c.width*1400//c.height, 1400), Image.LANCZOS).save(f'{out}{v}_{k:04d}{p}.png')
    print(v, k, 'ok')
