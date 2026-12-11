# AI日报 · 推文卡片采集引擎（cards/）

## 一句话
**云端**：拉 xmon RSS（355 个 X 号 / 每分钟 / 每条带图文）→ 每条即一条具体推文 → 渲成「推文卡」PNG → 提交媒体仓 + manifest 到 Pages。
**本地**：`pull-cloud.mjs` 纯 HTTP 拉下卡片 PNG + manifest，喂视频流水线。**全程零浏览器、零登录、不访问 x.com。**

## 云端（GitHub Actions）
- `../.github/workflows/cards.yml`：定时跑 `cards-engine.mjs`，推卡到 `MEDIA_REPO`，manifest 到 Pages。
- 命令：`node cards/cards-engine.mjs --feed=<xmon feed> --out=<dir> --date=YYYY-MM-DD --limit=16 [--exclude=关键词,..]`
- 产物：`<dir>/tw-<statusId>.png`(原卡) + `-video.png`(1.26:1) + `.json` + `cards-<date>.json`(清单)。

## 本地（拉取）
`node cards/pull-cloud.mjs --manifest=<cards-<date>.json 的 URL 或本地路径> --out=<runDir>`
→ `<runDir>/卡片/*.png` + `<runDir>/cloud-cards.json`

## 扩展（火力全开时）
`cards-engine.mjs` 目前以 **xmon RSS** 为主源（最准、自带图）。要"多路定位"时，在 `chosen` 之前加：
- 搜索 API 反查 statusId：exa/tavily/brave/you/google-cse/anysearch/feedcoop/serpbase/serply/parallel/keenable/tinyfish/知乎
- 抓取补充图文：firecrawl / r.jina.ai / outcrawl / Apify(twitter-scraper)
- 聚合 RSS 补事件：橘鸦 juya / ai225 / aibase / aihot / unclejoeyao / bilibili-toy / deepseek-watch
所有 provider 只做"定位推文 + 取图文"，渲卡与上图逻辑不变。
