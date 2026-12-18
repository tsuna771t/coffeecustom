#!/usr/bin/env python3
"""スタバ カスタム帳：検索・シェア用のページと画像を customs.json から自動で作る

作るもの（すべて site/ の中）
  c/<id>/index.html   … カスタムごとのページ（Googleに載る・Xでシェアされる用）
  list/<名前>/index.html … 新作・期間限定・種類別・味別の一覧ページ
  list/index.html     … 一覧の入口
  guide/index.html    … スタバの頼み方ガイド
  og/<id>.png, og/home.png … Xやラインで貼ったときに出る画像（1200×630）
  p.css               … 上のページ共通の見た目
  sitemap.xml, robots.txt
  index.html の <!--OG-->〜<!--/OG--> と <!--LINKS-->〜<!--/LINKS--> の間（シェア用の情報とページへのリンク）

使い方:  python3 tools/build_pages.py site
必要なもの: node（カップの絵を index.html から取り出す）, rsvg-convert, Pillow, 日本語フォント（Noto Sans CJK）
customs.json を GitHub に保存すると、GitHub Actions が自動で実行する（.github/workflows/voice.yml）
"""
import html, json, os, re, subprocess, sys, shutil, glob
from datetime import date
from urllib.parse import quote

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_voice import say_text, allowed_sizes, key_of, drink_name, is_frap  # 読み上げ文は index.html と同じもの

SITE_URL = "https://coffeecustom.tsuna-dayo.workers.dev"
SITE_NAME = "スタバ カスタム帳（非公式）"
X_ACCOUNT = "Kanatsuna771"
HASHTAG = "スタバカスタム"
FONTS = "https://fonts.googleapis.com/css2?family=Mochiy+Pop+One&family=M+PLUS+Rounded+1c:wght@500;700;800&display=swap"

CATS = [("frappuccino", "フラペチーノ"), ("latte", "ラテ"), ("tea", "ティー"), ("coffee", "コーヒー")]
FLAVOR_JA = {"strawberry": "いちご", "chocolate": "チョコ", "matcha": "抹茶", "caramel": "キャラメル", "vanilla": "バニラ",
             "coffee": "コーヒー", "tea": "紅茶・ほうじ茶", "whitemocha": "ホワイトモカ", "citrus": "フルーツ・柑橘", "other": "その他"}

e = lambda s: html.escape(str(s if s is not None else ""), quote=True)
TODAY = date.today().isoformat()


# ---------- データ ----------
def load(site):
    data = json.load(open(os.path.join(site, "customs.json"), encoding="utf-8"))
    items = []
    for i, it in enumerate(data.get("items") or []):
        if not isinstance(it, dict):
            continue
        it = dict(it)
        it["id"] = str(it.get("id") or f"item-{i}")
        if not re.fullmatch(r"[a-z0-9-]+", it["id"]):
            sys.exit(f"id は英小文字・数字・ハイフンだけにしてください: {it['id']}")
        it["customs"] = [c for c in (it.get("customs") or []) if isinstance(c, dict)]
        it["tags"] = it.get("tags") or []
        items.append(it)
    ended = lambda it: bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(it.get("until") or ""))) and it["until"] < TODAY
    items.sort(key=lambda it: str(it.get("since") or ""), reverse=True)  # index.html と同じ並び（新しい順）
    items.sort(key=lambda it: (ended(it), not it.get("isNew")))
    for it in items:
        it["_ended"] = ended(it)
    return data, items

def is_limited(it): return bool(it.get("limited") or "期間限定" in it["tags"])
def until_txt(it):
    m = re.fullmatch(r"\d{4}-(\d{2})-(\d{2})", str(it.get("until") or ""))
    return f"{int(m.group(1))}/{int(m.group(2))}まで" if m else ""
def temp_txt(it): return "" if is_frap(it) else ("ホット" if it.get("hot") else "アイス")
def fee(c): return ("paid", "有料") if c.get("paid") else ("self", "無料・セルフ") if c.get("self") else ("free", "無料")
def default_size(it):
    a = allowed_sizes(it)
    return "Tall" if "Tall" in a else a[0]
def flavor(it, cups): return it.get("flavor") if it.get("flavor") in FLAVOR_JA else "other"


# ---------- カップの絵（index.html の cupSVG をそのまま使う） ----------
def cups(site):
    out = subprocess.run(["node", os.path.join(os.path.dirname(__file__), "cups.mjs"), site], check=True, capture_output=True, text=True).stdout
    return json.loads(out)


# ---------- シェア画像 ----------
def font(size, weight="Black"):
    from PIL import ImageFont
    for p in [f"/usr/share/fonts/opentype/noto/NotoSansCJK-{weight}.ttc", f"/usr/share/fonts/noto-cjk/NotoSansCJK-{weight}.ttc",
              "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
              "/System/Library/Fonts/ヒラギノ角ゴシック W8.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc"]:
        if os.path.exists(p):
            return ImageFont.truetype(p, size, index=0)
    sys.exit("日本語フォントが見つかりません（Ubuntu: sudo apt install fonts-noto-cjk）")

def wrap(draw, text, f, width, max_lines):
    lines, cur = [], ""
    for ch in text:
        if draw.textlength(cur + ch, font=f) > width and cur:
            lines.append(cur); cur = ch
            if len(lines) == max_lines:
                break
        else:
            cur += ch
    else:
        lines.append(cur); cur = ""
    if len(lines) > max_lines or (len(lines) == max_lines and cur):
        lines = lines[:max_lines]
        while draw.textlength(lines[-1] + "…", font=f) > width:
            lines[-1] = lines[-1][:-1]
        lines[-1] += "…"
    return lines

def svg_png(svg, w, tmp):
    from PIL import Image
    src, dst = tmp + ".svg", tmp + ".png"
    open(src, "w", encoding="utf-8").write(svg)
    subprocess.run(["rsvg-convert", "-w", str(w), src, "-o", dst], check=True)
    im = Image.open(dst).convert("RGBA"); im.load()
    os.remove(src); os.remove(dst)
    return im

def hexrgb(h):
    h = h.lstrip("#")
    if len(h) == 3: h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

ESP, CREAM, RED, YEL = (43, 26, 18), (255, 243, 226), (212, 42, 69), (255, 216, 77)

def og_item(it, cup, path, tmp):
    from PIL import Image, ImageDraw
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), hexrgb(cup["tint"]))
    d = ImageDraw.Draw(im)
    d.ellipse((40, 70, 520, 550), fill=(255, 255, 255))
    c = svg_png(cup["svg"], 330, tmp)
    im.paste(c, (280 - c.width // 2, 320 - c.height // 2), c)
    x = 560
    d.rounded_rectangle((x, 52, x + 300, 100), 24, fill=ESP)
    d.text((x + 22, 58), "スタバ カスタム帳", font=font(26), fill=CREAM)
    d.text((x + 318, 62), "非公式", font=font(22, "Bold"), fill=ESP)
    if it.get("isNew"):
        d.rounded_rectangle((W - 150, 52, W - 48, 100), 24, fill=RED)
        d.text((W - 128, 56), "NEW", font=font(30), fill=(255, 255, 255))
    y = 130
    ft = font(54)
    for ln in wrap(d, it.get("title") or "", ft, W - x - 50, 2):
        d.text((x, y), ln, font=ft, fill=ESP); y += 70
    fd = font(30, "Bold")
    d.text((x, y + 6), wrap(d, drink_name(it) + (f"（{temp_txt(it)}）" if temp_txt(it) else ""), fd, W - x - 50, 1)[0], font=fd, fill=(107, 82, 68))
    y += 62
    fo = font(30, "Bold")
    lines = wrap(d, say_text(it, default_size(it)), fo, W - x - 90, 4)
    bh = 66 + len(lines) * 44
    d.rounded_rectangle((x, y, W - 48, y + bh), 26, fill=(255, 255, 255), outline=ESP, width=4)
    d.text((x + 26, y + 16), "レジでこう読む", font=font(24), fill=RED)
    for i, ln in enumerate(lines):
        d.text((x + 26, y + 54 + i * 44), ln, font=fo, fill=ESP)
    d.text((x, H - 66), "声で読み上げ・カップのアニメつき", font=font(26, "Bold"), fill=ESP)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path)

def og_home(items, cupd, path, tmp):
    from PIL import Image, ImageDraw
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), ESP)
    d = ImageDraw.Draw(im)
    picks = (([i for i in items if i.get("isNew")] + items)[:4]) if items else []
    seen, cupsel = set(), []
    for it in picks:
        if it["id"] not in seen:
            seen.add(it["id"]); cupsel.append(it)
    for k, it in enumerate(cupsel[:4]):
        c = svg_png(cupd[it["id"]]["svg"], 175, tmp)
        cx = 720 + (k % 2) * 220 + (k // 2) * 30
        cy = 30 + (k // 2) * 300 + (k % 2) * 20
        im.paste(c, (cx, cy), c)
    fp = font(26)
    d.rounded_rectangle((60, 60, 60 + 48 + d.textlength("非公式ファンサイト", font=fp), 108), 24, fill=CREAM)
    d.text((84, 65), "非公式ファンサイト", font=fp, fill=ESP)
    d.text((60, 150), "スタバ", font=font(110), fill=CREAM)
    d.text((60, 280), "カスタム帳", font=font(110), fill=CREAM)
    d.text((64, 440), "レジで噛まない、声つきカスタム帳。", font=font(34, "Bold"), fill=YEL)
    d.text((64, 500), "注文文を画面に出す・AIの声で読み上げる", font=font(28, "Bold"), fill=CREAM)
    im.save(path)


# ---------- HTML ----------
def head(title, desc, path, og_img, extra=""):
    url = SITE_URL + path
    return f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(url)}">
<meta name="theme-color" content="#2b1a12">
<meta property="og:type" content="article">
<meta property="og:site_name" content="{e(SITE_NAME)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{e(url)}">
<meta property="og:image" content="{e(SITE_URL + og_img)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@{X_ACCOUNT}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="{FONTS}" rel="stylesheet">
<link rel="stylesheet" href="/p.css?v={TODAY.replace('-', '')}">{extra}
</head>
<body>
<header class="top"><div class="wrap"><a class="logo" href="/">スタバ カスタム帳<span>非公式</span></a><nav><a href="/list/">一覧</a><a href="/guide/">頼み方</a></nav></div></header>
"""

def foot(data):
    return f"""<footer class="wrap">
<p><strong>このサイトはファンが作った非公式サイトです。</strong>スターバックス コーヒー ジャパン株式会社および関連会社とは一切関係ありません。商品名は各社の商標です。イラストはすべてオリジナルです。</p>
<p>読み上げ音声：VOICEVOX:冥鳴ひまり／VOICEVOX:玄野武宏</p>
<p>{e(data.get('note') or '')}</p>
<p>最終更新：{e(data.get('updated') or TODAY)}　作った人：<a href="https://x.com/{X_ACCOUNT}" rel="noopener">つな（@{X_ACCOUNT}）</a></p>
</footer>
</body>
</html>
"""

def crumbs(parts):
    li = "".join(f'<li><a href="{e(h)}">{e(t)}</a></li>' if h else f"<li>{e(t)}</li>" for t, h in parts)
    return f'<nav class="crumb" aria-label="パンくず"><ol><li><a href="/">トップ</a></li>{li}</ol></nav>'

def card(it, cupd):
    temp = temp_txt(it)
    badge = '<span class="nb">NEW</span>' if it.get("isNew") else ('<span class="nb lim">限定</span>' if is_limited(it) and not it["_ended"] else "")
    fees = "・".join(f"{c['label']}" for c in it["customs"])
    return f"""<a class="card" href="/c/{e(it['id'])}/" style="--tint:{e(cupd[it['id']]['tint'])}"><span class="cb">{badge}{cupd[it['id']]['svg']}</span><span class="ct"><b>{e(it.get('title'))}</b><small>{e(drink_name(it))}{('（' + temp + '）') if temp else ''}</small><small class="cs">{e(fees)}</small></span></a>"""

def grid(lst, cupd):
    return '<div class="grid">' + "".join(card(it, cupd) for it in lst) + "</div>"

def share_url(text, url):
    return f"https://x.com/intent/post?text={quote(text)}&url={quote(url)}&hashtags={quote(HASHTAG)}"

def item_page(it, data, items, cupd, manifest):
    sz = default_size(it)
    temp = temp_txt(it)
    drink = drink_name(it)
    labels = [c["label"] for c in it["customs"]]
    title = f"{it.get('title')}｜{drink}のカスタムと注文の言い方｜スタバ カスタム帳"
    desc = f"{drink}{('（' + temp + '）') if temp else ''}を「{'・'.join(labels)}」でカスタム。{it.get('comment') or ''} レジで読む文：{say_text(it, sz)}"[:160]
    path = f"/c/{it['id']}/"
    tags = []
    if it.get("source") == "user":
        tags.append(f'<span class="tag user">投稿{("・" + e(it.get("author"))) if it.get("author") else ""}</span>')
    if is_limited(it):
        tags.append(f'<span class="tag lim">{"販売終了かも" if it["_ended"] else "期間限定" + ("・" + until_txt(it) if until_txt(it) else "")}</span>')
    tags += [f'<span class="tag">{e(t)}</span>' for t in it["tags"] if t not in ("新作", "投稿", "期間限定")]
    cl = "".join(f'<li><span>{e(c["label"])}</span><span class="fee {fee(c)[0]}">{fee(c)[1]}</span></li>' for c in it["customs"])
    sizes = allowed_sizes(it)
    say_rows = ""
    for s in sizes:
        t = say_text(it, s)
        k = key_of(t)
        aud = ""
        if k in manifest:
            aud = (f'<span class="aud"><span>女性の声</span><audio controls preload="none" src="/voice/f/{k}.mp3"></audio></span>'
                   f'<span class="aud"><span>男性の声</span><audio controls preload="none" src="/voice/m/{k}.mp3"></audio></span>')
        say_rows += f'<details class="say"{" open" if s == sz else ""}><summary>{e(s)}サイズ</summary><p class="big">{e(t)}</p>{aud}</details>'
    selfs = [re.sub(r"^セルフの", "", c["label"]) for c in it["customs"] if c.get("self")]
    hints = [
        f"この商品のサイズは {'・'.join(sizes)} のみです。" if isinstance(it.get("sizes"), list) and it.get("sizes") else "",
        ("期間限定のため、販売が終わっている可能性があります。" if it["_ended"] else "期間限定" + (f"（{until_txt(it)}の予定）" if until_txt(it) else "") + "。なくなり次第終了することがあります。") if is_limited(it) else "",
        "フラペチーノのShortはメニューに載っていないことがあるので、レジで「ショートで」と伝えてください。" if is_frap(it) and "Short" in sizes else "",
    ]
    fl = flavor(it, cupd)
    rel = [x for x in items if x["id"] != it["id"] and (x.get("category") == it.get("category") or flavor(x, cupd) == fl)][:6]
    cat_slug = dict((j, s) for s, j in CATS).get(it.get("category"))
    share_text = f"{it.get('title')}（{drink}）\nレジで読む文つき・声で読み上げもできる"
    body = f"""<main class="wrap item" style="--tint:{e(cupd[it['id']]['tint'])}">
{crumbs([(it.get('category') or 'カスタム', f'/list/{cat_slug}/' if cat_slug else '/list/'), (it.get('title'), None)])}
<article>
<div class="hero"><div class="bigcup">{cupd[it['id']]['svg']}</div>
<div><p class="kicker">{'<span class="nb">NEW</span>' if it.get('isNew') else ''}{e(it.get('category') or '')}{'・' + temp if temp else ''}</p>
<h1>{e(it.get('title'))}</h1><p class="drink">{e(drink)}{('（' + temp + '）') if temp else ''}のカスタム</p>
{('<div class="tags">' + ''.join(tags) + '</div>') if tags else ''}</div></div>
<h2>カスタム内容</h2><ul class="cl">{cl}</ul>
{f'<p class="self">受け取ったあと自分で：{e("、".join(selfs))}</p>' if selfs else ''}
{f'<p class="cm">{e(it.get("comment"))}</p>' if it.get('comment') else ''}
<h2>レジで読み上げる文</h2>
<p class="lead">そのまま読むか、この画面を店員さんに見せればOK。声のボタンで聞いて練習もできます。</p>
{say_rows}
<p class="hint">{e(' '.join(h for h in hints if h))}</p>
<div class="acts"><a class="btn main" href="/#c={e(it['id'])}">アニメと声つきで開く</a><a class="btn x" href="{e(share_url(share_text, SITE_URL + path))}" target="_blank" rel="noopener noreferrer">Xでシェア</a></div>
</article>
{f'<h2>似ているカスタム</h2>{grid(rel, cupd)}' if rel else ''}
<p class="more"><a href="/list/">カスタム一覧を見る</a>　<a href="/guide/">スタバの頼み方ガイド</a></p>
</main>
"""
    return head(title, desc, path, f"/og/{it['id']}.png") + body + foot(data)

def list_pages(data, items, cupd):
    pages = []  # (slug, h1, lead, list)
    act = [i for i in items if not i["_ended"]]
    pages.append(("new", "スタバ 新作のおすすめカスタム", "いま出ている新作に合わせたカスタムです。新作はサイズが限られることがあります。", [i for i in items if i.get("isNew")]))
    pages.append(("limited", "スタバ 期間限定ドリンクのカスタム", "期間限定のドリンクのカスタムです。なくなり次第終了するので、早めにどうぞ。", [i for i in act if is_limited(i)]))
    for slug, ja in CATS:
        pages.append((slug, f"スタバ {ja}のおすすめカスタム", f"{ja}のカスタムをまとめました。カップをタップすると、レジで読む文が出ます。", [i for i in items if i.get("category") == ja]))
    pages.append(("free", "スタバ 無料でできるカスタム", "追加料金なしでできるカスタムだけを集めました（店舗や時期で変わることがあります）。", [i for i in items if not any(c.get("paid") for c in i["customs"])]))
    pages.append(("user", "みんなから届いたスタバ カスタム", "投稿フォームから届いて、運営が確認したカスタムです。", [i for i in items if i.get("source") == "user"]))
    for fl, ja in FLAVOR_JA.items():
        if fl == "other":
            continue
        pages.append(("taste-" + fl, f"スタバ {ja}系のおすすめカスタム", f"{ja}の味が好きな人向けのカスタムです。", [i for i in items if flavor(i, cupd) == fl]))
    return [p for p in pages if p[3]]

def list_html(slug, h1, lead, lst, data, cupd, pages):
    path = f"/list/{slug}/"
    other = "".join(f'<a href="/list/{s}/">{e(t.replace("スタバ ", "").replace("のおすすめカスタム", "").replace("のカスタム", "").replace("みんなから届いた", "投稿"))}</a>' for s, t, _, l in pages if s != slug)
    first = lst[0]
    body = f"""<main class="wrap">
{crumbs([('一覧', '/list/'), (h1.replace('スタバ ', ''), None)])}
<h1>{e(h1)}</h1><p class="lead">{e(lead)}（{len(lst)}件）</p>
{grid(lst, cupd)}
<h2>ほかの一覧</h2><nav class="pills">{other}</nav>
<p class="more"><a href="/guide/">スタバの頼み方ガイド</a></p>
</main>
"""
    desc = f"{lead} {'・'.join(i.get('title') or '' for i in lst[:4])}など。レジで読む文と声の読み上げつき。"[:160]
    return head(f"{h1}（{len(lst)}選）｜スタバ カスタム帳", desc, path, f"/og/{first['id']}.png") + body + foot(data)

def list_index(data, items, cupd, pages):
    body = f"""<main class="wrap">
{crumbs([('一覧', None)])}
<h1>スタバ カスタム一覧</h1><p class="lead">このサイトにあるカスタムを全部のせています（{len(items)}件）。種類や味から探すこともできます。</p>
<nav class="pills">{''.join(f'<a href="/list/{s}/">{e(t.replace("スタバ ", "").replace("のおすすめカスタム", "").replace("のカスタム", "").replace("みんなから届いた", "投稿"))}（{len(l)}）</a>' for s, t, _, l in pages)}</nav>
{grid(items, cupd)}
<p class="more"><a href="/guide/">スタバの頼み方ガイド</a></p>
</main>
"""
    return head("スタバ カスタム一覧｜スタバ カスタム帳", "スタバのおすすめカスタムを新作・期間限定・フラペチーノ・ラテ・ティー・コーヒー・味別にまとめた一覧。レジで読む文と声の読み上げつき。", "/list/", "/og/home.png") + body + foot(data)

def guide(data, items, cupd):
    ex = next((i for i in items if i["customs"] and not i["_ended"]), items[0])
    body = f"""<main class="wrap guide">
{crumbs([('頼み方ガイド', None)])}
<h1>スタバのカスタム、レジでの頼み方</h1>
<p class="lead">「呪文みたいで噛みそう」「順番がわからない」という人向けに、カスタムの伝え方をまとめました。</p>
<h2>伝える順番</h2>
<ol class="steps">
<li><b>サイズ</b>　Short・Tall・Grande・Venti のどれか（新作はTallだけのこともあります）</li>
<li><b>ホットかアイスか</b>　フラペチーノは言わなくてOK</li>
<li><b>ドリンクの名前</b>　メニューに書いてある名前そのまま</li>
<li><b>カスタム</b>　「〇〇追加」「〇〇多め」「〇〇に変更」を、ひとつずつ</li>
<li><b>「でお願いします」</b>　これで終わり</li>
</ol>
<h2>たとえば</h2>
<p class="big">{e(say_text(ex, default_size(ex)))}</p>
<p><a href="/c/{e(ex['id'])}/">このカスタムのページを見る</a></p>
<h2>噛まないためのコツ</h2>
<ul class="tips">
<li>全部覚えなくて大丈夫。<b>画面を店員さんに見せる</b>だけでも伝わります。</li>
<li>カスタムが多いときは、<b>ドリンク名まで言ってから「カスタムがあります」</b>とひと呼吸おくと落ち着いて言えます。</li>
<li>このサイトでは、注文文を<b>AIの声（VOICEVOX）で読み上げ</b>できます。並んでいる間にイヤホンで聞いて練習するのもおすすめです。</li>
<li>有料カスタムは1つにつき+55円くらいが目安。値段は店舗や時期で変わるので、レジで確認してください。</li>
<li>混んでいるときは、カスタムは2〜3個までにしておくと、お店も自分もラクです。</li>
</ul>
<div class="acts"><a class="btn main" href="/">カスタムを探す</a><a class="btn" href="/list/new/">新作のカスタム</a></div>
</main>
"""
    return head("スタバのカスタムの頼み方｜順番と言い方・噛まないコツ｜スタバ カスタム帳",
                "スタバでカスタムを頼むときの順番（サイズ→ホット/アイス→ドリンク名→カスタム）と言い方の例、噛まないコツをまとめました。注文文の読み上げつき。",
                "/guide/", "/og/home.png") + body + foot(data)

CSS = """:root{--bg:#fff6ec;--card:#fff;--ink:#2b1a12;--sub:#6b5244;--line:#eedfcf;--esp:#2b1a12;--cream:#fff3e2;--acc:#d42a45;--yel:#ffd84d;--disp:"Mochiy Pop One","M PLUS Rounded 1c","Hiragino Maru Gothic ProN",sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 "M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif}
a{color:var(--acc)}
.wrap{max-width:960px;margin:0 auto;padding:0 16px}
.top{background:var(--esp);color:var(--cream)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:58px}
.logo{font-family:var(--disp);color:var(--cream);text-decoration:none;font-size:19px}
.logo span{font:700 11px/1 "M PLUS Rounded 1c",sans-serif;background:var(--yel);color:var(--esp);border-radius:99px;padding:4px 8px;margin-left:8px;vertical-align:3px}
.top nav a{color:var(--cream);text-decoration:none;font-weight:800;margin-left:14px;font-size:14px}
.crumb ol{list-style:none;display:flex;flex-wrap:wrap;gap:6px;padding:0;margin:16px 0;font-size:13px;color:var(--sub)}
.crumb li+li:before{content:"›";margin-right:6px}
.crumb a{color:var(--sub)}
h1{font-family:var(--disp);font-weight:400;font-size:clamp(24px,6vw,36px);line-height:1.35;margin:.2em 0 .3em}
h2{font-size:20px;margin:1.8em 0 .6em;padding-left:12px;border-left:6px solid var(--acc)}
.lead{color:var(--sub)}
.hero{display:grid;grid-template-columns:200px 1fr;gap:20px;align-items:center;background:var(--tint,#fff);border-radius:28px;padding:20px}
@media(max-width:600px){.hero{grid-template-columns:1fr;text-align:center}.hero .bigcup{max-width:170px;margin:0 auto}}
.bigcup svg{width:100%;height:auto;display:block}
.kicker{margin:0;font-weight:800;color:var(--sub)}
.drink{margin:0;font-weight:700}
.nb{display:inline-block;background:var(--acc);color:#fff;font:800 12px/1 sans-serif;padding:5px 9px;border-radius:99px;margin-right:6px}
.nb.lim{background:var(--esp)}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.hero .tags{justify-content:inherit}
.tag{background:#fff;border:2px solid var(--line);border-radius:99px;padding:2px 10px;font-size:13px;font-weight:700}
.tag.lim{border-color:var(--esp)}.tag.user{border-color:var(--acc);color:var(--acc)}
.cl{list-style:none;padding:0;margin:0;display:grid;gap:8px}
.cl li{display:flex;justify-content:space-between;gap:10px;background:var(--card);border:2px solid var(--line);border-radius:16px;padding:10px 14px;font-weight:700}
.fee{font-size:12px;border-radius:99px;padding:3px 10px;white-space:nowrap;align-self:center}
.fee.paid{background:#ffe0e6;color:#a3142e}.fee.free{background:#e3f4d6;color:#2f6a14}.fee.self{background:#fff1c2;color:#7a5a00}
.cm{background:var(--card);border-radius:18px;padding:14px 16px;border:2px dashed var(--line)}
.self{font-weight:700}
.big{font-size:20px;font-weight:800;background:var(--card);border:3px solid var(--esp);border-radius:20px;padding:14px 16px;margin:8px 0}
.say{margin:10px 0}.say summary{cursor:pointer;font-weight:800}
.aud{display:flex;align-items:center;gap:10px;margin:6px 0;font-size:14px;font-weight:700}
.aud>span{white-space:nowrap}
.aud audio{height:36px;max-width:100%}
.hint{font-size:14px;color:var(--sub)}
.acts{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:0 22px;border-radius:99px;background:var(--card);border:3px solid var(--esp);color:var(--esp);font-weight:800;text-decoration:none}
.btn.main{background:var(--yel)}
.btn.x{background:#000;color:#fff;border-color:#000}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.card{display:flex;flex-direction:column;background:var(--card);border-radius:22px;overflow:hidden;text-decoration:none;color:var(--ink);box-shadow:0 8px 24px -12px rgba(43,26,18,.3)}
.cb{position:relative;background:var(--tint);padding:12px 24px 6px}
.cb .nb{position:absolute;top:10px;left:10px}
.cb svg{width:100%;height:auto;display:block}
.ct{padding:10px 12px 14px;display:grid;gap:2px}
.ct b{font-size:15px;line-height:1.4}.ct small{color:var(--sub);font-size:12px;line-height:1.4}
.ct .cs{color:var(--acc)}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px}
.pills a{background:var(--card);border:2px solid var(--line);border-radius:99px;padding:6px 14px;text-decoration:none;color:var(--ink);font-weight:700;font-size:14px}
.steps li,.tips li{margin:8px 0}
.more{margin:28px 0}
footer{color:var(--sub);font-size:13px;padding:30px 16px 60px;border-top:2px solid var(--line);margin-top:40px}
footer p{margin:0 0 6px}footer strong{color:var(--ink)}
@media (prefers-color-scheme:dark){:root{--bg:#150e0a;--card:#231812;--ink:#f6ebe3;--sub:#c9b5a8;--line:#3a2a21}.btn{color:var(--ink);border-color:var(--ink)}.btn.main{color:var(--esp)}.big{border-color:var(--ink)}.tag{background:var(--card)}}
"""

def links_block(items, pages):
    li = "".join(f'<li><a href="/c/{e(i["id"])}/">{e(i.get("title"))}（{e(drink_name(i))}）</a></li>' for i in items)
    pl = "".join(f'<a href="/list/{s}/">{e(t.replace("スタバ ", "").replace("のおすすめカスタム", "").replace("のカスタム", "").replace("みんなから届いた", "投稿"))}</a>' for s, t, _, l in pages)
    return (f'<!--LINKS--><nav class="sitelinks" aria-label="ページ一覧"><p><a href="/guide/">スタバの頼み方ガイド</a>　<a href="/list/">カスタム一覧</a></p>'
            f'<p class="pl">{pl}</p><details><summary>すべてのカスタム（{len(items)}件）</summary><ul>{li}</ul></details></nav><!--/LINKS-->')

def og_block():
    d = "スタバのおすすめカスタムを探して、レジで読み上げる文を表示・AIの声で読み上げできる非公式のファンサイト。新作のカスタムも随時追加。"
    return f"""<!--OG-->
<link rel="canonical" href="{SITE_URL}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{e(SITE_NAME)}">
<meta property="og:title" content="スタバ カスタム帳（非公式）｜レジで噛まない、声つきカスタム帳">
<meta property="og:description" content="{e(d)}">
<meta property="og:url" content="{SITE_URL}/">
<meta property="og:image" content="{SITE_URL}/og/home.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@{X_ACCOUNT}">
<!--/OG-->"""

def put(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
    if old != text:
        open(path, "w", encoding="utf-8").write(text)

def main():
    site = sys.argv[1] if len(sys.argv) > 1 else "site"
    data, items = load(site)
    cupd = cups(site)
    try:
        manifest = set(json.load(open(os.path.join(site, "voice", "manifest.json"), encoding="utf-8")).get("keys") or [])
    except FileNotFoundError:
        manifest = set()
    tmp = os.path.join("/tmp" if os.path.isdir("/tmp") else site, "cc_build")

    # 消えたカスタムのページと画像を片付ける
    ids = {i["id"] for i in items}
    for d in glob.glob(os.path.join(site, "c", "*")):
        if os.path.basename(d) not in ids:
            shutil.rmtree(d)
    for f in glob.glob(os.path.join(site, "og", "*.png")):
        n = os.path.basename(f)[:-4]
        if n != "home" and n not in ids:
            os.remove(f)

    put(os.path.join(site, "p.css"), CSS)
    for it in items:
        put(os.path.join(site, "c", it["id"], "index.html"), item_page(it, data, items, cupd, manifest))
        og_item(it, cupd[it["id"]], os.path.join(site, "og", it["id"] + ".png"), tmp)
    og_home(items, cupd, os.path.join(site, "og", "home.png"), tmp)

    pages = list_pages(data, items, cupd)
    for d in glob.glob(os.path.join(site, "list", "*", "")):
        if os.path.basename(os.path.dirname(d)) not in {p[0] for p in pages}:
            shutil.rmtree(d)
    for slug, h1, lead, lst in pages:
        put(os.path.join(site, "list", slug, "index.html"), list_html(slug, h1, lead, lst, data, cupd, pages))
    put(os.path.join(site, "list", "index.html"), list_index(data, items, cupd, pages))
    put(os.path.join(site, "guide", "index.html"), guide(data, items, cupd))

    # sitemap / robots
    upd = data.get("updated") or TODAY
    urls = [("/", upd, "1.0"), ("/list/", upd, "0.8"), ("/guide/", upd, "0.7")]
    urls += [(f"/list/{s}/", upd, "0.7") for s, _, _, _ in pages]
    urls += [(f"/c/{i['id']}/", i.get("since") or upd, "0.8" if i.get("isNew") else "0.6") for i in items]
    sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    sm += "".join(f"  <url><loc>{SITE_URL}{u}</loc><lastmod>{max(m, '2026-01-01')}</lastmod><priority>{p}</priority></url>\n" for u, m, p in urls)
    sm += "</urlset>\n"
    put(os.path.join(site, "sitemap.xml"), sm)
    put(os.path.join(site, "robots.txt"), f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}/sitemap.xml\n")

    # index.html にシェア用の情報とページへのリンクを入れる
    ip = os.path.join(site, "index.html")
    h = open(ip, encoding="utf-8").read()
    if "<!--OG-->" in h:
        h = re.sub(r"<!--OG-->.*?<!--/OG-->", lambda m: og_block(), h, flags=re.S)
    else:
        h = h.replace('<meta name="theme-color"', og_block() + '\n<meta name="theme-color"', 1)
    lb = links_block(items, pages)
    if "<!--LINKS-->" in h:
        h = re.sub(r"<!--LINKS-->.*?<!--/LINKS-->", lambda m: lb, h, flags=re.S)
    else:
        h = h.replace('  <p id="note"></p>', "  " + lb + '\n  <p id="note"></p>', 1)
    put(ip, h)
    print(f"ページ {len(items)} 件・一覧 {len(pages) + 1} 件・ガイド・画像 {len(items) + 1} 枚を作りました")

if __name__ == "__main__":
    main()
