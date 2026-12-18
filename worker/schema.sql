-- 人気ランキング用のデータベース（Cloudflare D1）。何度実行しても大丈夫
CREATE TABLE IF NOT EXISTS counts (
  id   TEXT NOT NULL,
  kind TEXT NOT NULL,           -- fav（お気に入り） / drank（飲んだ！）
  n    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (id, kind)
);
-- 同じ人が同じ日に同じボタンを何度押しても1回だけ数えるための記録（2日で消える）
CREATE TABLE IF NOT EXISTS votes (
  h    TEXT NOT NULL,
  id   TEXT NOT NULL,
  kind TEXT NOT NULL,
  day  TEXT NOT NULL,
  PRIMARY KEY (h, id, kind)
);
CREATE INDEX IF NOT EXISTS votes_day ON votes (day);
