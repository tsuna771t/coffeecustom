#!/usr/bin/env python3
"""スタバ カスタム帳：VOICEVOXでレジ読み上げ音声を作る

customs.json の全カスタム × 選べるサイズ × 女性/男性 の読み上げ文を音声(mp3)にして
site/voice/ に書き出し、site/voice/manifest.json を更新する。
すでにある音声は作り直さない（新作を足したときは、もう一度実行するだけでOK）。

使い方（Mac）:
  1. VOICEVOX アプリを起動しておく（裏で http://127.0.0.1:50021 が動く）
  2. python3 tools/gen_voice.py site
  ※ ffmpeg が必要（brew install ffmpeg）

voicevox_core を直接使う場合:
  python3 tools/gen_voice.py site --core --ort <libvoicevox_onnxruntime> --dic <open_jtalk_dic> --vvm <vvmsフォルダ>

声を変えるときは VOICES の style_id と credit を書き換えて --force で作り直す。
クレジット表記（index.html の footer）も合わせて変えること。
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile, urllib.request

# 声の設定（style_id は VOICEVOX のスタイルID）
VOICES = {
    "f": {"name": "冥鳴ひまり", "style_id": 14, "vvm": "1.vvm"},
    "m": {"name": "玄野武宏", "style_id": 11, "vvm": "4.vvm"},
}
SIZES = ["Short", "Tall", "Grande", "Venti"]
SIZE_KANA = {"Short": "ショート", "Tall": "トール", "Grande": "グランデ", "Venti": "ベンティ"}
SPEED = 1.0


# ---- index.html の sayText() と同じ文を作る（変えたら両方そろえる） ----
def is_frap(it):
    return "フラペチーノ" in (it.get("drink") or "") or it.get("category") == "フラペチーノ"

def drink_name(it):
    return re.sub(r"[（(][^）)]*[）)]", "", str(it.get("drink") or "")).strip()

def allowed_sizes(it):
    fx = [s for s in SIZES if s in (it.get("sizes") or [])] if isinstance(it.get("sizes"), list) else []
    return fx or [s for s in SIZES if not (is_frap(it) and s == "Short")]

def say_text(it, sz):
    order = [re.sub(r"^(.+?)を(少し|多め|少なめ)?入れる$", lambda m: m.group(1) + (m.group(2) or "") + "追加", str(c["label"]))
             for c in (it.get("customs") or []) if not c.get("self")]
    temp = "アイス " if (not it.get("hot") and not is_frap(it) and not re.search(r"アイス|コールド|フラペチーノ", drink_name(it))) else ""
    if order:
        return f"{sz}サイズの{temp}{drink_name(it)}を、{'、'.join(order)}でお願いします。"
    return f"{sz}サイズの{temp}{drink_name(it)}をお願いします。"

def key_of(text):  # index.html の voiceKey() と同じ
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]

# 読み間違える言葉の読み（index.html の READ_FIX と同じにする）
READ_FIX = {"無脂肪乳": "むしぼうにゅう"}

def speech_text(text):
    text = re.sub(r"^(Short|Tall|Grande|Venti)", lambda m: SIZE_KANA[m.group(1)], text)
    for a, b in READ_FIX.items():
        text = text.replace(a, b)
    return text


# ---- 合成 ----
class Engine:  # VOICEVOX アプリ / ENGINE（HTTP）
    def __init__(self, url):
        self.url = url.rstrip("/")
    def wav(self, text, style):
        q = urllib.request.urlopen(urllib.request.Request(
            f"{self.url}/audio_query?speaker={style}&text={urllib.parse.quote(text)}", method="POST")).read()
        q = json.loads(q); q["speedScale"] = SPEED; q["prePhonemeLength"] = 0.1; q["postPhonemeLength"] = 0.15
        req = urllib.request.Request(f"{self.url}/synthesis?speaker={style}", data=json.dumps(q).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        return urllib.request.urlopen(req).read()

class Core:  # voicevox_core（Python）
    def __init__(self, ort, dic, vvm_dir):
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
        self.s = Synthesizer(Onnxruntime.load_once(filename=ort), OpenJtalk(dic), cpu_num_threads=os.cpu_count() or 2)
        for v in VOICES.values():
            with VoiceModelFile.open(os.path.join(vvm_dir, v["vvm"])) as m:
                self.s.load_voice_model(m)
    def wav(self, text, style):
        q = self.s.create_audio_query(text, style)
        q.speed_scale = SPEED; q.pre_phoneme_length = 0.1; q.post_phoneme_length = 0.15
        return self.s.synthesis(q, style)

def to_mp3(wav_bytes, out):
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        f.write(wav_bytes); tmp = f.name
    try:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-ac", "1", "-ar", "24000",
                        "-codec:a", "libmp3lame", "-b:a", "48k", out], check=True)
    finally:
        os.unlink(tmp)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("site", help="index.html と customs.json があるフォルダ")
    ap.add_argument("--engine", default="http://127.0.0.1:50021")
    ap.add_argument("--core", action="store_true")
    ap.add_argument("--ort"); ap.add_argument("--dic"); ap.add_argument("--vvm")
    ap.add_argument("--force", action="store_true", help="全部作り直す")
    a = ap.parse_args()
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg が見つかりません（Mac は brew install ffmpeg）")

    data = json.load(open(os.path.join(a.site, "customs.json"), encoding="utf-8"))
    texts = {}
    for it in data["items"]:
        for sz in allowed_sizes(it):
            t = say_text(it, sz); texts[key_of(t)] = t

    tts = Core(a.ort, a.dic, a.vvm) if a.core else Engine(a.engine)
    vdir = os.path.join(a.site, "voice")
    made = 0
    for g, v in VOICES.items():
        os.makedirs(os.path.join(vdir, g), exist_ok=True)
        for k, t in texts.items():
            out = os.path.join(vdir, g, k + ".mp3")
            if os.path.exists(out) and not a.force:
                continue
            to_mp3(tts.wav(speech_text(t), v["style_id"]), out); made += 1
            print(f"[{v['name']}] {t}")
    # 使わなくなった音声を片付ける
    removed = 0
    for g in VOICES:
        for f in os.listdir(os.path.join(vdir, g)):
            if f.endswith(".mp3") and f[:-4] not in texts:
                os.remove(os.path.join(vdir, g, f)); removed += 1
    manifest = {"voices": {g: v["name"] for g, v in VOICES.items()}, "keys": sorted(texts)}
    json.dump(manifest, open(os.path.join(vdir, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"作成 {made} / 削除 {removed} / 文の数 {len(texts)}")

if __name__ == "__main__":
    import urllib.parse
    main()
