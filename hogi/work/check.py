# 使い方: python3 hogi/work/check.py　データの自動点検（build.py の前に毎回実行し、NG を0にする）
# 1) 翻刻（notes/v*_翻刻.txt の [k08L1] 見出し）と gen の字句が一致するか　2) gen と yaku の段落数　3) id の形・重複　4) 他アプリへのリンク先の有無
import re, os, json, glob, subprocess, difflib
os.chdir(os.path.dirname(os.path.abspath(__file__)))
# 旧字→新字。足りない字は「差」に出るので、ここに足す
MAP = dict(x.split(':') for x in '''醫:医 藥:薬 詳:詳 効:効 變:変 來:来 氣:気 晋:晋 劑:剤 雜:雑 搜:捜 讀:読 徵:徴 實:実 歴:歴 歷:歴 驗:験 斷:断 說:説 據:拠 追:追 廣:広 應:応 擧:挙 舉:挙 專:専 從:従 雖:雖 讓:譲 臺:台 虚:虚 虛:虚 邊:辺 衞:衛 瘦:痩 黒:黒 黑:黒 滿:満 胎:胎 每:毎 脉:脈 數:数 勞:労 辭:辞 陷:陥 蟲:虫 悅:悦 鷓:鷓 攜:携 覺:覚 澤:沢 臥:臥 狀:状 餘:余 萬:万 兒:児 處:処 屬:属 當:当 圓:円 歸:帰 豐:豊 亂:乱 聲:声 會:会 黃:黄 學:学 鐵:鉄 帶:帯 發:発 條:条
假:仮 轉:転 傳:伝 盡:尽 驅:駆 决:決 經:経 髙:高 榮:栄 產:産 體:体 脫:脱 雙:双 靜:静 滯:滞 對:対 隨:随 搖:揺 穩:穏 稱:称 插:挿 關:関 歲:歳 强:強 靈:霊 淺:浅 輕:軽 狹:狭 竒:奇 冨:富 髮:髪 殘:残 鍊:錬 繼:継 晝:昼 險:険 貳:弐 錢:銭 辨:弁 藝:芸 單:単 嚴:厳 觀:観 卷:巻 燒:焼 艸:草 僞:偽 佛:仏 釋:釈 濶:闊 獨:独 營:営 爲:為 侫:佞 賣:売 祿:禄 葢:蓋 隱:隠 惡:悪 愼:慎 眞:真 舖:舗 兩:両 耻:恥 縣:県 莊:荘 覽:覧 搔:掻 藏:蔵 潛:潜 壽:寿 嶋:島 寬:寛 縱:縦 寫:写 獵:猟 涉:渉 歧:岐 姙:妊 橫:横 户:戸 壯:壮 與:与 樣:様 德:徳 樞:枢
澁:渋 塡:填 飮:飲 淸:清 荅:答 鹽:塩 總:総 囊:嚢 麥:麦 麵:麺 薑:姜 槪:概 戾:戻 凾:函 撿:検 恠:怪 塲:場 拔:抜 舊:旧 點:点 顚:顛 歡:歓 禮:礼 將:将 釀:醸 臟:臓 徑:径 寶:宝 驚:驚 濱:浜 國:国 寳:宝 癒:癒 愈:癒 龍:竜 圖:図 著:着 絕:絶 莊:荘 步:歩 勸:勧 醉:酔 澄:澄 獸:獣 觀:観 侫:佞 缺:欠 硏:研 溫:温 說:説 巢:巣 號:号 渴:渇 廢:廃 淨:浄 奧:奥 莖:茎 擊:撃 禀:稟 譯:訳 增:増 證:証 效:効 齋:斎 舍:舎 瀨:瀬 齒:歯 蠣:蛎 鎭:鎮 濟:済 續:続 騷:騒 蓡:参 參:参 舩:船 國:国 辭:辞 潤:潤 虛:虚 弃:棄 聖:聖 膽:胆 哲:哲 書:書 飜:翻 錄:録 寳:宝 曆:暦 兌:兌 臆:臆 傅:傅 對:対 繁:繁 縷:縷 戰:戦 卧:臥 爐:炉 寢:寝 别:別 盜:盗 曉:暁 拜:拝 熖:焰 爭:争 權:権 吳:呉 絲:糸 囬:回 墮:堕 懷:懐 鷄:鶏 銳:鋭 烟:煙 乘:乗 蓡:参 靑:青 鎭:鎮 纖:繊 擇:択 碎:砕 亞:亜 價:価 术:朮 顏:顔 內:内 徃:往 敎:教 賴:頼 顯:顕 儉:倹 壞:壊 减:減 屢:屡 譽:誉 揷:挿 宐:宜 蠻:蛮 旣:既 膓:腸 收:収 蕐:花 尙:尚 嶌:島 繫:繋 襃:褒 桒:桑 戶:戸 卽:即 荆:荊 麴:麹 挾:挟 醬:醤 劒:剣 戲:戯 凉:涼 讝:譫 﨑:崎 驛:駅 蠟:蝋 輭:軟 拂:払 圍:囲 畫:画 惱:悩 煑:煮 淚:涙 隸:隷 舘:館 辨:弁 尫:尫 觸:触 週:週 續:続 樂:楽 剩:剰 遲:遅 棊:棋 揭:掲 衂:衄 閱:閲 殼:殻'''.split())
def norm(s, gen=False):
    s = re.sub(r'(.)ヽ', r'\1\1', re.sub(r'（[^）]*）', '', s).replace('サヾ', 'サザ').replace('ドヽ', 'ドト').replace('ヅヽ', 'ヅツ')).replace('チヾ', 'チヂ').replace('ハヾ', 'ハバ').replace('ヿ', 'コト').replace('コヽ', 'ココ').replace('ヅヽ', 'ヅツ').replace('ルヽ', 'ルル').replace('マヽ', 'ママ').replace('カヽ', 'カカ').replace('ホヾ', 'ホボ').replace('𪜈', 'トモ')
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
