#!/usr/bin/env python3
"""絵本の読み上げ音声を作る（.github/workflows/ehon_tts.yml から実行）。
台本はリポジトリに置かず、workflow_dispatch の入力 payload（base64 の JSON: [{"id","text"}]）で受け取る。
出力 ehon/tts/out/<id>.mp3 は一時ブランチ ehon-audio-tmp にだけ置き、受け取ったらブランチごと削除する（main には入れない）。"""
import asyncio, base64, json, os
from pathlib import Path
import edge_tts

VOICE = os.environ.get("VOICE", "ja-JP-NanamiNeural")
RATE = os.environ.get("RATE", "-12%")
PITCH = os.environ.get("PITCH", "+2Hz")
OUT = Path(__file__).resolve().parent / "out"


async def main():
    items = json.loads(base64.b64decode(os.environ["PAYLOAD"]).decode("utf-8"))
    OUT.mkdir(exist_ok=True)
    for it in items:
        await edge_tts.Communicate(it["text"], VOICE, rate=RATE, pitch=PITCH).save(str(OUT / f'{it["id"]}.mp3'))
        print("ok", it["id"])

asyncio.run(main())
