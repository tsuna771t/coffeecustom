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
  - `voice/` … VOICEVOXで作ったレジ読み上げ音声（女性：冥鳴ひまり／男性：玄野武宏）
- `tools/update_csp_hash.py` … index.html を変えたあとに実行する（下を参照）
- `tools/gen_voice.py` … customs.json を変えたあとに実行して、読み上げ音声を作る（下を参照）
- `README.md` … この説明（公開フォルダには入れない）

## customs.json の項目
- `"sizes": ["Tall"]` … 選べるサイズを絞る（新作はTallのみ。書かなければ Short〜Venti、フラペチーノは Short なし）
- `"color": "#e0324b"` … カップの絵の色（書かなければ自動）
- `"flavor"` … strawberry / chocolate / matcha / caramel / vanilla / coffee / tea / whitemocha / citrus / other
- `category` … フラペチーノ / ラテ / ティー / コーヒー
- `"isNew": true` … 新作。終わったら false に戻す
- `"source": "user"` + `"author"` … 投稿（運営がOKしたものだけ）

## 更新のしかた
1. `site/` の中を直す（AIに頼むときは「このリポジトリの site/customs.json を直して」）
2. **index.html の `<script>` を変えたら** `python3 tools/update_csp_hash.py` を実行（忘れるとページが動かなくなる）
3. **customs.json を変えたら** VOICEVOXアプリを起動して `python3 tools/gen_voice.py site` を実行（足りない音声だけ作る。ffmpeg が必要：`brew install ffmpeg`）。音声がまだないカスタムは端末の声で読む
4. GitHub に保存（コミット）
5. Cloudflare で `site/` の中身を入れ直す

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
