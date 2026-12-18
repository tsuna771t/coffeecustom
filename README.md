# スタバ カスタム帳（非公式）

スターバックスのおすすめカスタムを探して、レジで読み上げる文を表示・コピーできる非公式ファンサイト。

- 公開中: https://coffeecustom.tsuna-dayo.workers.dev/
- 作った人: つな（X [@Kanatsuna771](https://x.com/Kanatsuna771)）… AIと無料のツールだけで作っています
- スターバックス公式とは関係のない、個人のファンサイトです

## フォルダ
- `site/` … **公開するのはこのフォルダの中身だけ**（Cloudflareにはこの中をアップロード）
  - `index.html` … 見た目と動き（ふだんは触らなくてOK）
  - `customs.json` … カスタムの中身。**追加・変更はこのファイルだけ**
  - `_headers` … セキュリティ設定
  - `barista.js` … ドリンク詳細の「作るところを見る」アニメーション（ミニチュアのバリスタ4人）。**customs.json から自動で工程を組み立てるので、ドリンクやカスタムを足すだけでアニメーションも変わる**（動画ファイルは不要）
  - `voice/` … VOICEVOXで作ったレジ読み上げ音声（女性：冥鳴ひまり／男性：玄野武宏）
- `tools/update_csp_hash.py` … index.html を変えたあとに実行する（下を参照）
- `tools/gen_voice.py` … customs.json を変えたあとに実行して、読み上げ音声を作る（下を参照）
- `worker/index.js`・`worker/schema.sql`・`wrangler.jsonc` … 人気ランキング用の小さなサーバーと公開の設定（下を参照）
- `tools/build_pages.py`（＋`tools/cups.mjs`）… customs.json から検索・シェア用のページと画像を作る（下を参照）
- `README.md` … この説明（公開フォルダには入れない）

## customs.json の項目
- `"sizes": ["Tall"]` … 選べるサイズを絞る（新作はTallのみ。書かなければ Short〜Venti。フラペチーノも Short あり）
- `"color": "#e0324b"` … カップの絵の色（書かなければ自動）
- `"flavor"` … strawberry / chocolate / matcha / caramel / vanilla / coffee / tea / whitemocha / citrus / other
- `category` … フラペチーノ / ラテ / ティー / コーヒー
- `"isNew": true` … 新作。終わったら false に戻す
- `"limited": true` … 期間限定（「期間限定」タブに出る）。`"until": "2027-01-06"` を書くと「1/6まで」と表示し、日付を過ぎると自動でタブから外れて一覧の下に回る
- `"source": "user"` + `"author"` … 投稿（運営がOKしたものだけ）

## 更新のしかた
1. `site/` の中を直す（AIに頼むときは「このリポジトリの site/customs.json を直して」）
2. **index.html の `<script>` を変えたら** `python3 tools/update_csp_hash.py` を実行（忘れるとページが動かなくなる）
3. GitHub に保存（コミット）
   - **customs.json を保存すると、足りない読み上げ音声を GitHub が自動で作って `site/voice/` に追加する**（`.github/workflows/voice.yml`、数分かかる）
   - 進み具合は GitHub の「Actions」タブで見られる。緑のチェックになったら完了
4. 音声の自動追加が終わってから、Cloudflare で `site/` の中身を入れ直す
   - Actions の実行結果ページ下の「site」から、音声入りの `site` をまとめてダウンロードできる
   - 音声がまだないカスタムは、端末の声で代わりに読む

手元で音声を作るときは、VOICEVOXアプリを起動して `python3 tools/gen_voice.py site`（ffmpeg が必要：`brew install ffmpeg`）

## 検索・シェア用のページ（自動で作られる）
customs.json を GitHub に保存すると、音声と一緒に下のものも自動で作り直される（手元なら `python3 tools/build_pages.py site`）
- `site/c/<id>/` … カスタムごとのページ（Googleに載る用。読み上げ文・音声・Xシェアボタンつき）
- `site/list/…/` … 新作・期間限定・種類別・味別の一覧、`site/guide/` … 頼み方ガイド
- `site/og/` … Xなどに貼ったときに出る画像（カップの絵＋注文文）
- `site/sitemap.xml`・`site/robots.txt`・`site/p.css`
- index.html の `<!--OG-->` と `<!--LINKS-->` の間も自動で書き換わる（手で直さない）
- **id は英小文字・数字・ハイフンだけ**（ページのアドレスになる。一度公開したら変えない）
- サイトのアドレスを変えたら `tools/build_pages.py` の `SITE_URL` と index.html の `SITE` を直す

## じぶんでつくる（カスタム自作ツール、index.html）
- トップの「じぶんでつくる」→ ドリンク・ホット/アイス・カスタムを選ぶと、カップの絵と読み上げ文がその場でできる
- 選べるドリンクは index.html の `BASE`（定番）＋ customs.json の新作・期間限定。カスタムは `OPTS`
- 作ったカスタムは `/#make=…` のURLでシェアできる（保存はしない。URLの中身はドリンク名とカスタム名だけで、知らない言葉は無視する）
- 読み上げ文はレジで言いやすい順（ミルク→シロップ→ショット→ソース→ホイップ→氷）に自動で並ぶ

## 人気ランキング（worker/、Cloudflare D1）
- お気に入り・飲んだ！が押されると `/api/vote` に数が送られ、`/api/rank` の上位がトップの「みんなの人気」に出る（3件たまるまでは非表示）
- 同じ人が同じ日に何度押しても1回だけ数える。IPアドレスはそのまま保存せず、日付と混ぜて変換したものを2日で消す
- データベースは Cloudflare D1（無料枠）。表は `worker/schema.sql`
- ランキングは Worker で動くので、**この仕組みを入れたあとは GitHub Actions から公開する**（Cloudflare に site を手で入れると /api が動かない）

## 自動公開（GitHub Actions）
- GitHub の Settings → Secrets and variables → Actions に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を入れると、保存するたびに 音声 → ページ → 公開 まで自動で進む
- APIトークンの権限：アカウント「Workers スクリプト：編集」「D1：編集」（テンプレート「Cloudflare Workers を編集する」＋D1編集）
- 初回は D1 データベース `coffeecustom` を自動で作る
- Secrets がないときは公開だけスキップする

## この端末だけの記録（index.html）
- お気に入り・飲んだ！（カップ図鑑）・「前回から追加」の印は、ブラウザの localStorage に保存（サーバーには送らない）
- `/#c=<id>` で開くと、そのカスタムの詳細がすぐ開く（各ページの「アニメと声つきで開く」はこれ）

## ドリンクのアニメーション（barista.js）
- 工程は customs.json の `hot`・フラペチーノか・`color`・`customs` の言葉から自動で決まる（氷／紅茶／抹茶／エスプレッソ → ミルク → ホイップ → ソース・チップ・パウダーなど）
- 知らない言葉のカスタムは「仕上げ（星）」になるだけで止まらない。専用の動きを付けたいときは index.html の `effect()` に言葉を足す（`<script>` を変えるので update_csp_hash.py も実行）
- **barista.js を変えたら**、index.html の `barista.js?v=日付` の日付も変える（古いものがキャッシュに残らないように。ここは `<script>` の外なのでハッシュ更新は不要）

## 新作が出たとき
AIに「スタバの新作を調べて、customs.json に追加案を出して。他サイトの文はコピーせず自分の言葉で」と頼み、確認してから追加。

## 投稿の受け付け（Googleフォーム）
フォームを作って、送信用リンクを `customs.json` の `formUrl` に貼ると「投稿フォームを開く」ボタンが出る。
公開前に、問い合わせ先と投稿の扱い（載せる・消す基準）を書いたページを用意すること。

## 注意
- スタバのロゴや公式写真は使わない
- 「非公式」の表示は消さない
- 読み上げ音声のクレジット（VOICEVOX:冥鳴ひまり／VOICEVOX:玄野武宏）はページ下に必ず残す。声を変えたら表記も変える
- 値段はよく変わるので「有料／無料」だけ書く
- APIキーやパスワードはこのリポジトリに入れない
