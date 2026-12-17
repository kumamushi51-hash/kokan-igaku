#!/usr/bin/env python3
"""メモの橋渡し：claude.ai の画面の保存領域（db の memos）と GitHub（memos/<app>.json）を突き合わせる。

使い方（定期実行の作業から）:
  python3 shared/memo_bridge.py <app> <dbの一覧.json> <memosリポジトリのフォルダ> <出力：dbへの書き込み.json>

- <dbの一覧.json>：db_list(collection="memos") の結果。次のどちらの形でもよい
    * 1行1件の JSON（{"id":…,"data":{…},"version":…}）
    * それらを並べた配列
- GitHub 側のファイル <フォルダ>/memos/<app>.json を新しいほうに合わせて書き換える（変わったときだけ）
- db に書くべきもの（GitHub のほうが新しい・db にないもの）を db_write の ops の形で出力する
  （既にある文書は ifVersion つきの set、ない文書は ifVersion なしの set）。50件ずつ送ること
- 同じ場所に2つの版があれば t（時刻・ミリ秒）が大きいほうを残す。削除は text:"" として残っている
"""
import json, os, re, sys, datetime

def safe(k): return re.sub(r'[^A-Za-z0-9_\-.~:@+]', '_', k.replace('|', ':'))

def load_db(path):
    raw = open(path, encoding='utf-8').read().strip()
    rows = []
    if raw.startswith('['): rows = json.loads(raw)
    else:
        for line in raw.splitlines():
            line = line.strip()
            if line.startswith('{'):
                try: rows.append(json.loads(line))
                except Exception: pass
    out = {}
    for r in rows:
        d = r.get('data') or {}
        k = d.get('key')
        if isinstance(k, str): out[k] = (d, r.get('version'), r.get('id'))
    return out

def main():
    app, dbfile, repo, opsfile = sys.argv[1:5]
    db = load_db(dbfile)
    fpath = os.path.join(repo, 'memos', f'{app}.json')
    gh = {}
    if os.path.exists(fpath):
        try: gh = (json.load(open(fpath, encoding='utf-8')) or {}).get('memos', {}) or {}
        except Exception: gh = {}
    merged = dict(gh); gh_changed = False; ops = []
    for k, (d, ver, did) in db.items():
        g = gh.get(k)
        if not g or (d.get('t') or 0) > (g.get('t') or 0):
            merged[k] = {kk: d.get(kk, '') for kk in ('text', 't', 'id', 'a', 'label')}; gh_changed = True
    for k, g in gh.items():
        cur = db.get(k)
        if not cur or (g.get('t') or 0) > (cur[0].get('t') or 0):
            body = {'key': k, 'text': g.get('text', ''), 't': g.get('t') or 0, 'id': g.get('id', ''), 'a': g.get('a', ''), 'label': g.get('label', '')}
            op = {'op': 'set', 'path': 'memos/' + (cur[2] if cur and cur[2] else safe(k)), 'data': body}
            if cur and cur[1]: op['ifVersion'] = cur[1]
            ops.append(op)
    if gh_changed:
        os.makedirs(os.path.dirname(fpath), exist_ok=True)
        json.dump({'app': app, 'version': 1, 'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'memos': merged},
                  open(fpath, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(ops, open(opsfile, 'w', encoding='utf-8'), ensure_ascii=False)
    print(f'{app}: db {len(db)}件 / GitHub {len(gh)}件 → GitHubを{"更新" if gh_changed else "変更なし"}、dbへ{len(ops)}件')

if __name__ == '__main__': main()
