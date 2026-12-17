"""index.html の <script> を変えたあとに実行すると、site/_headers の sha256 を自動で書き換えます。
使い方: python3 tools/update_csp_hash.py
"""
import re, hashlib, base64, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / "site"
html = (root / "index.html").read_text(encoding="utf-8")
hashes = ["'sha256-%s'" % base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()
          for s in re.findall(r"<script>(.*?)</script>", html, re.S)]
h = root / "_headers"
text = re.sub(r"script-src 'self'( 'sha256-[^']+')*", "script-src 'self' " + " ".join(hashes), h.read_text(encoding="utf-8"))
h.write_text(text, encoding="utf-8")
print("更新しました:", " ".join(hashes))
