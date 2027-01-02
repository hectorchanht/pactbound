# Pactbound

**[繁體中文](README.md) | [English](README.en.md)**

**JadeFall series（玉降系列）**：Pactbound 是 JadeFall 系列之一（系列名在前，遊戲名在後：`JadeFall 系列 — 千契 Pactbound`）。共用 canon、核心怪物／元素、art bible 及 pixel-fx 均存放於系列層級，不在本 repo。

https://pactbound.dawnstudio.app/ 的線上網站檔案；本 repo 即 deploy 來源。

**Pipeline（自 2026-11-30 起，G1）：** Cloudflare Pages 以 git 連接本 repo；每次 push 至 `main` 均自動 deploy。發佈新 build 的步驟：匯出 artifact，將檔案寫入本機 dist mirror，然後以下列指令 push：

    ~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py pactbound <dist-dir> "<message>"

切勿對此項目使用 direct upload（pages-deploy-dir.py 在以 git 連接的項目上會被拒絕）。
Baseline commit = 2026-11-30 線上網站的 byte-identical 快照。

## 測試（GAME FOCUS LOCK + 難度，2026-12-07）

    cd tests && npm i && npx playwright install chromium && node focus-lock.mjs            # repo 內的 index.html
    node tests/focus-lock.mjs --url https://pactbound.dawnstudio.app/                     # 線上網站

鎖定以下行為：(i) 共用的 Dawn focus-lock toggle（`https://dawnstudio.app/lib/dawn-focus-lock/v1/`）位於 arena 頂角
（點擊範圍 44px，icon 22px），點按時切換 icon；(ii) 鎖定期間，arena 之下的內容在回合中不會變大、縮小或捲動
（單一 56px HUD bar，高於 ⚙，故 settings lib 不會把它撐高；log、lesson 及 synergy 句子放在 keeper sheet 內）；
(iii) 回合開始自動鎖定，回合結束解鎖；(iv) 地獄契令 keeper 🩸 ×1.6、intent 數字 ×1.5、己方 🩸 42→36、
duel-1 的 ⚡ 4→3（table 為 index.html 內的 `DIFFS`；`foe(i)` 是 `ENEMIES` 的唯一讀取者）。

## Icon law（conv-1771，2026-12-25）

遊戲畫面（營地、戰鬥、商店、卡包、收藏、牌組、獎勵、結局）**只顯示符號及數字**，另加一個簡短標題。
其文字放在符號的 `aria-label` 及詳情 view 內：營地的 ⓘ、戰鬥中 keeper 的 intent、點按或
長按卡片，以及商店各 tab 下的 ⓘ／table 按鈕。獎勵卡或 discover 卡須先閱讀，再以詳情 view 內的
按鈕簽下。

- 符號來自共用的 Dawn Glyph Lib（`https://dawnstudio.app/lib/dawn-glyph/v1/`），以 `G(id, size)` /
  `gn(id, number)` 繪製。新符號須先加入 lib；不以 emoji 作 icon，亦不設私有 SVG icon。
- 元素及卡包類型 = icon 角上的 badge；稀有度 = 外框（灰色方框、藍色圓角、紫色雙線、金色）。
- 契金只有一個硬幣符號，位於商店每列右端。US$ 價格絕不附硬幣符號，因此兩個
  bundle 使用 `.bundleRow`，而非 `.shopItem`。「US$」是畫面上唯一保留的文字（`data-design-lint="skip"`）：它
  涉及真實金錢，而單獨一個 $ 在香港會被讀作 HK$。
- 凡以符號作外觀的元素，均使用 `say(id, words, html)`，文字便不會遺失。

    node tests/icon-law.mjs        # 4 種語言，320x640；在此 law 之前的 build 上會 fail
    node ~/agent-board/tools/design-lint/lint.js games --only pactbound   # 對線上遊戲執行全 fleet 規則 T33-T35

## 按鈕（conv-676，2026-12-26）

    node tests/buttons.mjs         # 另可用 --url <live>、--shots <dir>、--dump <json> 比對兩個 build
    node tests/first-duel.mjs      # 首局只有兩步引導（出牌、收回合），第二局再教召喚與攻擊；金 = 商店，玉 = 主掣

按鈕只有一個 source：index.html 內標記為 `BUTTONS` 的區塊。按鈕使用 `.btn` 加一個 variant（`primary`、`raised`、
`solid`、`quiet`、`accent`、`danger`；keeper 下一步用 `atk` / `grd` / `sp`）。`.sqbtn`、`.bigbtn`、`.xbtn` 等
只負責大小及位置。以下情況 test 會 fail：在區塊以外為按鈕上色；`<button>` 沒有 `.btn` 而又不是已列名的遊戲元件；
按鈕在 320px 下（淺色及深色）既無可見底色亦無可見邊框。

## 存檔

收藏存於 `pactbound.save`（共用 Dawn Save，另有 `.bak` 及 `.corrupt`）；舊鍵 `yuqian-save-v1` 只讀一次，不改動。`tests/core-logic.mjs` (B) 守住：舊收藏保留、壞檔有備份、儲存被封會告知玩家。
