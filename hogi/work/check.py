# 使い方: python3 hogi/work/check.py　データの自動点検（build.py の前に毎回実行し、NG を0にする）
# 1) 翻刻（notes/v*_翻刻.txt の [k08L1] 見出し）と gen の字句が一致するか　2) gen と yaku の段落数　3) id の形・重複　4) 他アプリへのリンク先の有無
import re, os, json, glob, subprocess, difflib
os.chdir(os.path.dirname(os.path.abspath(__file__)))
# 旧字→新字。足りない字は「差」に出るので、ここに足す
MAP = dict(x.split(':') for x in '''醫:医 藥:薬 詳:詳 効:効 變:変 來:来 氣:気 晋:晋 劑:剤 雜:雑 搜:捜 讀:読 徵:徴 實:実 歴:歴 歷:歴 驗:験 斷:断 說:説 據:拠 追:追 廣:広 應:応 擧:挙 舉:挙 專:専 從:従 雖:雖 讓:譲 臺:台 虚:虚 虛:虚 邊:辺 衞:衛 瘦:痩 黒:黒 黑:黒 滿:満 胎:胎 每:毎 脉:脈 數:数 勞:労 辭:辞 陷:陥 蟲:虫 悅:悦 鷓:鷓 攜:携 覺:覚 澤:沢 臥:臥 狀:状 餘:余 萬:万 兒:児 處:処 屬:属 當:当 圓:円 歸:帰 豐:豊 亂:乱 聲:声 會:会 黃:黄 學:学 鐵:鉄 帶:帯 發:発 條:条'''.split())
def norm(s, gen=False):
    s = re.sub(r'（[^）]*）', '', s).replace('ヿ', 'コト').replace('コヽ', 'ココ').replace('ヅヽ', 'ヅツ').replace('モ', 'トモ')
    s = ''.join(MAP.get(c, c) for c in s)
    s = ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s).replace('っ', 'つ')
    return re.sub(r'[、。「」『』／・｜\s]', '', s)
raw = {}
for f in sorted(glob.glob('notes/v*_翻刻.txt')):
    v = os.path.basename(f)[:2]
    for m in re.finditer(r'^\[(k\d+[RL]\d)\][^\n]*\n(.+?)(?=\n\s*\n|\Z)', open(f, encoding='utf8').read(), re.M | re.S): raw[f'{v}-{m[1]}'] = m[2]
js = 'global.window={};for(const f of require("fs").readdirSync("data").sort())require("./data/"+f);console.log(JSON.stringify(window.HOGI_DATA))'
D = json.loads(subprocess.check_output(['node', '-e', js]))
RJ = set(re.findall(r'\bid:\s*"([^"]+)"', ''.join(open(f, encoding='utf8').read() for f in glob.glob('../../ruijuho/work/data/*.js'))))
KK = set(re.findall(r'"?id"?:\s*"([^"]+)"', ''.join(open(f, encoding='utf8').read() for f in glob.glob('../../work/data/*.js'))))
ng = 0; seen = set()
def out(i, msg):
    global ng; ng += 1; print('NG', i, msg)
for d in D:
    i = d['id']
    if not re.fullmatch(r'v[123]-k\d+[RL]\d', i): out(i, 'id の形')
    if i in seen: out(i, 'id の重複')
    seen.add(i)
    if d['gen'].count('\n') != d['yaku'].count('\n'): out(i, 'gen と yaku の段落数が違う')
    for f in d.get('fang', []):
        for n, x in f.get('link', []):
            if x not in RJ: out(i, f'類聚方広義に {x} がない')
    for y in d.get('yoso', []):
        x = y['u'].split('#')[-1]
        if y['u'].startswith('../#') and x not in KK: out(i, f'皇漢医学に {x} がない')
    if i not in raw: out(i, '翻刻が notes にない'); continue
    if d.get('kanbun'): continue          # 漢文（序など）は書き下すので字句照合の対象外
    a, b = norm(raw[i]), norm(d['gen'])
    df = [(a[p:q], b[r:s]) for t, p, q, r, s in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if t != 'equal']
    if df: print('差', i, df, '← 意図した補い（送り仮名・濁点など）か、写し誤りかを見分ける')
print(len(D), '話 / NG', ng)
