#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tech-map LINE 群組情報一鍵同步工具（方案二）
----------------------------------------------------
功能：
1. 自動讀取 inbox/ 內的 LINE 聊天紀錄（.txt/.md/.csv）、Excel（.xlsx/.xlsm）、Word（.docx）、簡報（.pptx）、券商 PDF（.pdf）與截圖（.png/.jpg/.webp）
2. 預先清洗 LINE 雜訊（貼圖、收回、閒聊）並智慧分段
3. 呼叫 Gemini API（google-genai）抽取有具體基本面／產能／法說／營收／客戶情報的個股動態，
   並自動分級標註來源：法說／財報、券商報告、市場／群組傳聞（絕不覆蓋原有基本面欄位）
4. 自動寫入對應的 data/*.json（跨產業個股會同步更新各相關產業），並重建 *.html 內嵌資料與動態時間軸 UI
5. 不在目前 490 檔清單內的高價值提及個股，獨立彙整到 candidates_review.md 供人工審核
6. 已處理檔案自動歸檔到 inbox_done/YYYY-MM-DD/，並可選 --push 自動推送 GitHub Pages

用法：
  python sync_line_updates.py             # 更新本機 data/*.json 與 *.html（不推送 GitHub）
  python sync_line_updates.py --dry-run   # 僅預覽擷取結果，不修改任何檔案
  python sync_line_updates.py --push      # 更新並自動 git commit + git push 部署上線
  python sync_line_updates.py --upgrade-ui-only  # 僅幫 18 頁 HTML 加上「最新動態追蹤」顯示區塊
"""

import argparse
import difflib
import hashlib
import json
import mimetypes
import os
import re
import shutil
import subprocess
import random
import threading
from concurrent.futures import ThreadPoolExecutor
import sys
import time
from datetime import datetime, timedelta, timezone

TW_TZ = timezone(timedelta(hours=8))

def now_tw() -> datetime:
    return datetime.now(TW_TZ)
import zipfile
import ssl
import urllib.parse
import urllib.request
from html.parser import HTMLParser
import xml.etree.ElementTree as ET
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "data"
INBOX_DIR = ROOT_DIR / "inbox"
DONE_DIR = ROOT_DIR / "inbox_done"
LOG_DIR = ROOT_DIR / "sync_logs"
CANDIDATES_JSON = ROOT_DIR / "candidates_review.json"
CANDIDATES_MD = ROOT_DIR / "candidates_review.md"
LATEST_UPDATES_JSON = DATA_DIR / "latest_updates.json"
WATCHLIST_TXT = ROOT_DIR / "my_watchlist.txt"
WATCHLIST_JSON = ROOT_DIR / "watchlist_local.json"  # Wu 2026-12-30：自選股只放本機，不進 data/、不推送公開站
INDUSTRIES_META_JSON = DATA_DIR / "industries_meta.json"
NON_INDUSTRY_JSONS = {"latest_updates.json", "watchlist.json", "industries_meta.json", "ecosystems.json", "market_calendar.json"}
RESERVED_IND_KEYS = {"index", "watchlist", "latest_updates", "industries_meta", "data", "inbox", "new", "other"}
DYNAMIC_IND_COLORS = [
    "#0284c7", "#db2777", "#ea580c", "#16a34a", "#9333ea",
    "#0f766e", "#be123c", "#b45309", "#4338ca", "#0369a1",
    "#65a30d", "#c026d3",
]
MAX_AUTO_ENLIST_PER_RUN = 8
# Wu 2026-12-24 指示：不要自己加產業，他說才加。False 時同步腳本禁止自動建立新產業，
# 不屬於現有產業的個股只留在候選名單（candidates_review）供人工審核，不建產業、不收編。
ALLOW_AUTO_CREATE_INDUSTRY = False
IND_META = {
    "odm": {"l": "伺服器整機 ODM", "color": "#e65100"},
    "mech": {"l": "機殼導軌機構", "color": "#334155"},
    "net": {"l": "網通與交換器", "color": "#0284c7"},
    "fnd": {"l": "晶圓代工", "color": "#1d4ed8"},
    "psu": {"l": "機櫃電源與 BBU", "color": "#9333ea"},
    "cpo": {"l": "矽光子 / 光通訊", "color": "#c2185b"},
    "bot": {"l": "人形機器人", "color": "#0052cc"},
    "fab": {"l": "廠務設備", "color": "#0d9488"},
    "sub": {"l": "基板材料", "color": "#d97706"},
    "mem": {"l": "記憶體", "color": "#6d28d9"},
    "leo": {"l": "低軌衛星", "color": "#0e6e8c"},
    "osat": {"l": "封裝測試", "color": "#e11d48"},
    "pas": {"l": "被動元件", "color": "#b45309"},
    "thm": {"l": "散熱", "color": "#dc2626"},
    "icd": {"l": "IC 設計", "color": "#4f46e5"},
    "mat": {"l": "半導體材料", "color": "#059669"},
    "waf": {"l": "矽晶圓", "color": "#0369a1"},
    "pwr": {"l": "重電電網與能源", "color": "#ca8a04"},
    "conn": {"l": "高速連接線束", "color": "#0891b2"},
    "def": {"l": "無人機軍工", "color": "#3f6212"},
    "edg": {"l": "邊緣AI與資安", "color": "#7c3aed"},
    "ev": {"l": "電動車與自駕", "color": "#15803d"},
    "bio": {"l": "生技醫療", "color": "#10b981"},
    "ship": {"l": "航運海運", "color": "#db2777"},
    "cements": {"l": "水泥建材", "color": "#ea580c"},
    "chem": {"l": "塑膠石化工業", "color": "#16a34a"},
    "prop": {"l": "建材營造房地產", "color": "#0f766e"},
    "sport": {"l": "運動休閒服務", "color": "#be123c"},
    "mach": {"l": "電機機械設備", "color": "#4338ca"},
    "diag": {"l": "醫療檢測／疫情", "color": "#0e7490"},
}

TEXT_EXTS = {".txt", ".md", ".csv"}
PDF_EXTS = {".pdf"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
AUDIO_EXTS = {".mp3", ".m4a", ".wav", ".aac", ".ogg", ".flac", ".opus", ".webm", ".amr", ".3gp"}
MEDIA_EXTS = PDF_EXTS | IMAGE_EXTS | AUDIO_EXTS
IMAGE_BATCH_SIZE = 6
IMAGE_BATCH_MAX_BYTES = 12 * 1024 * 1024
API_PACE_SECONDS = 2.0  # 2026-12-28 限流調整：呼叫間隔 0.5->2 秒，降低每分鐘請求數觸發 429 的機率
OFFICE_EXTS = {".xlsx", ".xlsm", ".docx", ".pptx"}
LEGACY_OFFICE_EXTS = {".xls", ".doc", ".ppt"}
MAX_EXCEL_ROWS_PER_SHEET = 1200
VALID_TIERS = {"法說／財報", "券商報告", "市場／群組傳聞"}
VALID_SENTIMENTS = {"正向", "中性", "留意風險"}
MAX_UPDATES_PER_STOCK = 20
CHUNK_CHAR_LIMIT = 24000  # 2026-12-28 加速：6萬->2.4萬字/段，單次請求更快、逾時率低，配合平行處理
# 2026-12-28 加速：預設先用 Flash-Lite（腳本原有備援模型，速度快、壅塞少），
# 失敗自動降級到原模型 gemini-4-hydrogen。若想切回品質優先，.env 設 GEMINI_PREFER_QUALITY=1，
# 或 GEMINI_MODEL 指定模型（品質模式時排第一）。
FAST_MODEL = "gemini-3.5-flash-lite"
QUALITY_MODEL = "gemini-4-hydrogen"
# 2026-12-29 加速2：檔案／圖片批次／收編改任務池平行，預設 3 路、封頂 4。
# 全域節流閘門控制「請求啟動間隔」與共同冷卻，避免平行造成 429 風暴；
# 若仍常被限流，.env 設 GEMINI_PARALLEL=2 回到舊節奏，=1 完全串行。
PARALLEL_WORKERS = max(1, min(4, int(os.environ.get("GEMINI_PARALLEL", "3"))))
API_MIN_INTERVAL = max(0.0, float(os.environ.get("GEMINI_MIN_INTERVAL", "1.5")))
_STICKY_LOCK = threading.Lock()
_API_GATE_LOCK = threading.Lock()
_API_LAST_START = 0.0
_API_COOLDOWN_UNTIL = 0.0

def _api_gate():
    """全域節流：任一執行緒啟動 Gemini 請求前呼叫，確保啟動間隔與共同冷卻。"""
    global _API_LAST_START
    while True:
        with _API_GATE_LOCK:
            now = time.monotonic()
            wait = max(_API_COOLDOWN_UNTIL - now, _API_LAST_START + API_MIN_INTERVAL - now, 0.0)
            if wait <= 0:
                _API_LAST_START = now
                return
        time.sleep(min(wait, 5.0))

def _api_cooldown(seconds: float):
    """所有模型皆限流／壅塞時設定共同冷卻，其他平行任務一併等待，不各自敲門。"""
    global _API_COOLDOWN_UNTIL
    with _API_GATE_LOCK:
        _API_COOLDOWN_UNTIL = max(_API_COOLDOWN_UNTIL, time.monotonic() + max(0.0, seconds))

def _candidate_models(model_name: str, quality_first: bool = False) -> list:
    fallback_model = os.environ.get("GEMINI_FALLBACK_MODEL", "").strip()
    if quality_first or os.environ.get("GEMINI_PREFER_QUALITY", "").strip() in ("1", "true", "yes"):
        order = [model_name, fallback_model, QUALITY_MODEL, FAST_MODEL]
    else:
        order = [FAST_MODEL, fallback_model, model_name, QUALITY_MODEL]
    out = []
    for m in order:
        if m and m not in out:
            out.append(m)
    return out

def _retry_after_seconds(err) -> float:
    m = re.search(r"retry(?:_delay| after)?[^0-9]{0,20}(\d+(?:\.\d+)?)\s*s", str(err).lower())
    return min(60.0, float(m.group(1))) if m else 0.0

DEFAULT_LINE_DAYS = 3
_STICKY_MODEL = None

# ================= HTML 模板升級（新增「最新動態追蹤」區塊） =================

UPDATES_CSS = """
    /* 最新情報與群組動態追蹤樣式 */
    .updates-box {
      margin-top: 14px;
      background: var(--bg-surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px 16px;
    }
    .updates-box h4 {
      margin: 0 0 10px;
      font-size: 13px;
      font-weight: 800;
      color: var(--ink-1);
      letter-spacing: 0.05em;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .updates-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
    }
    .upd-item {
      background: var(--bg-body);
      border-radius: 10px;
      padding: 10px 12px;
      border-left: 3px solid #94a3b8;
    }
    .upd-item.tier-official { border-left-color: #0d9488; }
    .upd-item.tier-broker { border-left-color: #2563eb; }
    .upd-item.tier-rumor { border-left-color: #d97706; }
    .upd-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 4px;
      font-size: 11.5px;
    }
    .upd-date {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-weight: 700;
      color: var(--ink-2);
    }
    .upd-src {
      font-weight: 800;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 11px;
    }
    .upd-src.tier-official { background: #ccfbf1; color: #0f766e; }
    .upd-src.tier-broker { background: #dbeafe; color: #1d4ed8; }
    .upd-src.tier-rumor { background: #fef3c7; color: #b45309; }
    .upd-sent {
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 6px;
      font-size: 11px;
      background: #f1f5f9;
      color: #475569;
    }
    .upd-sent.pos { background: #dcfce7; color: #15803d; }
    .upd-sent.neg { background: #fee2e2; color: #b91c1c; }
    .upd-by {
      font-weight: 800;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      background: #ede9fe;
      color: #6d28d9;
      border: 1px solid rgba(109, 40, 217, 0.18);
    }
    .upd-title {
      font-size: 13.5px;
      font-weight: 800;
      color: var(--ink-1);
      margin-bottom: 3px;
    }
    .upd-body {
      font-size: 12.8px;
      color: var(--ink-2);
      line-height: 1.55;
      margin: 0;
    }
"""

UPDATES_JS_SNIPPET = """
            const updArr = Array.isArray(c.updates) ? c.updates : [];
            const updBadge = '';
            const updatesHtml = updArr.length ? `
              <div class="updates-box">
                <h4>最新情報與群組動態追蹤 <small style="font-weight:600;color:var(--ink-3);">（共 ${updArr.length} 筆・依時間由新到舊，與基本面架構獨立分層）</small></h4>
                <ul class="updates-list">
                  ${updArr.map(u => {
                    const tCls = u.src === '法說／財報' ? 'tier-official' : (u.src === '券商報告' ? 'tier-broker' : 'tier-rumor');
                    const sCls = u.sent === '正向' ? 'pos' : (u.sent === '留意風險' ? 'neg' : '');
                    return `
                      <li class="upd-item ${tCls}">
                        <div class="upd-meta">
                          <span class="upd-date">${esc(u.date || '')}</span>
                          <span class="upd-src ${tCls}">${esc(u.src || '市場／群組傳聞')}</span>
                          ${u.by ? `<span class="upd-by">${esc(u.by)}</span>` : ''}
                          ${u.sent ? `<span class="upd-sent ${sCls}">${esc(u.sent)}</span>` : ''}
                        </div>
                        <div class="upd-title"${u.date && u.date===window.__TM_LATEST_DATE ? ' style="color:#dc2626"' : ''}>${esc(u.title || '')}</div>
                        <p class="upd-body">${esc(u.summary || '')}</p>
                      </li>
                    `;
                  }).join('')}
                </ul>
              </div>
            ` : '';
"""



TM_DAILY_MERGE_BLOCK = r"""<!-- TM_DAILY_UPDATES_MERGE_START -->
  <script>
    /* 每日更新併入產業頁（Wu 2026-12-29）：即時讀 data/latest_updates.json，
       依代號併入公司卡「最新情報」，去重、依日期新到舊；最新日期標題紅字。
       每日 08:00 更新／手機批次／桌面同步只要更新 latest_updates.json 就自動帶入。 */
    (function () {
      function tmKey() {
        try { if (typeof CURRENT_IND !== 'undefined' && CURRENT_IND) return CURRENT_IND; } catch (e) {}
        try { if (typeof IND_KEY !== 'undefined' && IND_KEY) return IND_KEY; } catch (e) {}
        return null;
      }
      function tmNorm(s) { return String(s || '').replace(/🔴/g, '').replace(/\s+/g, '').trim(); }
      async function tmMergeDaily() {
        try {
          var key = tmKey();
          if (!key || typeof DATA === 'undefined' || !DATA[key] || !Array.isArray(DATA[key].companies)) return;
          var res = await fetch('./data/latest_updates.json?v=' + Date.now(), { cache: 'no-store' });
          if (!res.ok) return;
          var j = await res.json();
          var items = Array.isArray(j) ? j : (j.updates || []);
          if (!items.length) return;
          var maxDate = items.reduce(function (a, x) { return (x.date && x.date > a) ? x.date : a; }, '');
          var first = !window.__TM_LATEST_DATE;
          window.__TM_LATEST_DATE = maxDate;
          var byCode = {};
          items.forEach(function (x) { if (x.code) (byCode[x.code] = byCode[x.code] || []).push(x); });
          var changed = 0;
          DATA[key].companies.forEach(function (c) {
            var add = byCode[c.c];
            if (!add) return;
            if (!Array.isArray(c.updates)) c.updates = [];
            var seen = {};
            c.updates.forEach(function (u) { seen[tmNorm(u.title)] = 1; });
            add.forEach(function (x) {
              if (!seen[tmNorm(x.title)]) {
                c.updates.push({ date: x.date, synced_date: x.synced_date || x.date, src: x.src, by: x.by, sent: x.sent, title: x.title, summary: x.summary });
                seen[tmNorm(x.title)] = 1;
                changed++;
              }
            });
            c.updates.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
          });
          if (!changed && !first) return;
          if (!document.querySelector('.rk-row')) return;
          if (typeof renderRanking === 'function') renderRanking();
          else if (typeof renderList === 'function') renderList();
          var m = (window.location.hash || '').match(/stock=([0-9A-Za-z_-]+)/);
          if (m) {
            if (typeof jumpToCompany === 'function') jumpToCompany(decodeURIComponent(m[1]));
            else if (typeof openStockFromHash === 'function') openStockFromHash();
          }
        } catch (e) { /* 離線或檔案未上傳時靜默退回內嵌情報 */ }
      }
      tmMergeDaily();
      window.addEventListener('load', function () {
        setTimeout(tmMergeDaily, 400);
        setTimeout(tmMergeDaily, 2500);
      });
    })();
  </script>
<!-- TM_DAILY_UPDATES_MERGE_END -->"""

def load_dotenv(env_path: Path):
    """簡易讀取 .env 檔，不需額外安裝 python-dotenv。"""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def upgrade_source_badge_in_html(html_path: Path) -> bool:
    """為既有 index.html 與 18 份產業 HTML 自動補上具體來源標籤（u.by，如中信報告／大摩報告／分析師）顯示支援。"""
    orig = html_path.read_text(encoding="utf-8")
    txt = orig

    # 1. 補上 .upd-by / .daily-by CSS（若尚未有）
    if ".upd-by" not in txt and "</style>" in txt:
        by_css = (
            "    .daily-by, .upd-by { font-weight: 800; padding: 1px 8px; border-radius: 999px; font-size: 11px; "
            "background: #ede9fe; color: #6d28d9; border: 1px solid rgba(109, 40, 217, 0.18); }\n"
            '    html[data-theme="dark"] .daily-by, html[data-theme="dark"] .upd-by { '
            "background: rgba(167, 139, 250, 0.20); color: #ddd6fe; border-color: rgba(167, 139, 250, 0.34); }\n"
        )
        txt = txt.replace("</style>", by_css + "  </style>", 1)

    # 2. 在 daily-src 與 upd-src 標籤後方補上 ${u.by ? ... : ''}
    daily_src_tag = """<span class="daily-src ${tCls}">${esc(u.src || '市場／群組傳聞')}</span>"""
    if daily_src_tag in txt and 'class="daily-by"' not in txt:
        txt = txt.replace(
            daily_src_tag,
            daily_src_tag + """\n                    ${u.by ? `<span class="daily-by">${esc(u.by)}</span>` : ''}""",
            1,
        )

    upd_src_tag = """<span class="upd-src ${tCls}">${esc(u.src || '市場／群組傳聞')}</span>"""
    if upd_src_tag in txt and 'class="upd-by"' not in txt:
        txt = txt.replace(
            upd_src_tag,
            upd_src_tag + """\n                          ${u.by ? `<span class="upd-by">${esc(u.by)}</span>` : ''}""",
        )

    # 3. 讓產業頁搜尋支援搜尋來源券商／分析師名稱
    if "((u.title || '') + (u.summary || ''))" in txt:
        txt = txt.replace("((u.title || '') + (u.summary || ''))", "((u.title || '') + (u.summary || '') + (u.by || ''))")

    if txt != orig:
        html_path.write_text(txt, encoding="utf-8")
        return True
    return False




DAILY_GROUPED_STYLE_BLOCK = """<!-- TECHMAP_DAILY_GROUPED_CSS_START -->
  <style id="techmap-daily-grouped-css">
    /* 今日更新資訊：同股歸類＋單欄單行精簡列 */
    .daily-list {
      border: 1px solid var(--line);
      border-radius: 16px;
      overflow: hidden;
      background: var(--bg-surface);
    }
    .daily-row {
      width: 100%;
      border: 0;
      border-bottom: 1px solid var(--line);
      border-left: 4px solid #94a3b8;
      background: var(--bg-surface);
      padding: 11px 16px;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: nowrap;
      text-align: left;
      cursor: pointer;
      font-family: var(--sans);
      color: var(--ink-1);
      transition: background-color 0.15s;
    }
    .daily-row:last-child { border-bottom: 0; }
    .daily-row:hover { background: var(--bg-body); }
    html[data-theme="dark"] .daily-row:hover { background: var(--bg-elevated); }
    .daily-row.tier-official { border-left-color: #0d9488; }
    .daily-row.tier-broker { border-left-color: #2563eb; }
    .daily-row.tier-rumor { border-left-color: #d97706; }

    .daily-row-stock {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      min-width: 148px;
    }
    .daily-row-stock strong {
      font-size: 15px;
      font-weight: 800;
      color: var(--ink-1);
    }
    .daily-row-stock small {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--ink-3);
    }
    .daily-cnt {
      font-size: 11px;
      font-weight: 800;
      padding: 1px 7px;
      border-radius: 999px;
      background: rgba(230, 81, 0, 0.12);
      color: #c2410c;
    }
    html[data-theme="dark"] .daily-cnt {
      background: rgba(251, 146, 60, 0.18);
      color: #fdba74;
    }

    .daily-row-preview {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
      overflow: hidden;
      white-space: nowrap;
    }
    .daily-row-preview > span {
      flex-shrink: 0;
    }
    .daily-row-title {
      flex: 1 1 auto !important;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--ink-1);
    }
    .daily-row-right {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .daily-chevron {
      font-size: 12px;
      font-weight: 800;
      color: var(--ink-3);
      min-width: 48px;
      text-align: right;
    }

    /* 展開後的單欄同股明細抽屜 */
    .daily-drawer {
      background: var(--bg-body);
      border-bottom: 1px solid var(--line);
      padding: 12px 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .daily-drawer-inds {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--ink-2);
    }
    .daily-sublist {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .daily-subitem {
      background: var(--bg-surface);
      border: 1px solid var(--line);
      border-left: 3px solid #94a3b8;
      border-radius: 12px;
      padding: 11px 14px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .daily-subitem.tier-official { border-left-color: #0d9488; }
    .daily-subitem.tier-broker { border-left-color: #2563eb; }
    .daily-subitem.tier-rumor { border-left-color: #d97706; }
    .daily-submeta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
    }
    .daily-kw {
      font-weight: 800;
      color: #0052cc;
    }
    html[data-theme="dark"] .daily-kw {
      color: #7dd3fc;
    }
    .daily-more-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--bg-subtle);
      color: var(--ink-2);
    }
    @media (max-width: 780px) {
      .daily-row { padding: 10px 12px; gap: 8px; }
      .daily-row-stock { min-width: 0; }
      .daily-row-ind { display: none; }
    }
  </style>
<!-- TECHMAP_DAILY_GROUPED_CSS_END -->"""

DAILY_GROUPED_JS_BLOCK = """/* TECHMAP_DAILY_GROUPED_JS_START */
    let dailyExpandAll = false;
    const dailyOpenCodes = new Set();

    function groupUpdatesByStock(items) {
      const map = new Map();
      items.forEach(u => {
        const code = String(u.code || '').trim() || String(u.name || '');
        if (!map.has(code)) {
          map.set(code, {
            code,
            name: u.name || code,
            items: [],
            indsMap: new Map(),
            sources: [],
            latestDate: '',
            latestSynced: '',
            topTier: 'tier-rumor',
            sent: ''
          });
        }
        const g = map.get(code);
        g.items.push(u);
        const dt = String(u.date || '');
        const sd = String(u.synced_date || dt);
        if (dt > g.latestDate) g.latestDate = dt;
        if (sd > g.latestSynced) g.latestSynced = sd;
        const tCls = u.src === '法說／財報' ? 'tier-official' : (u.src === '券商報告' ? 'tier-broker' : 'tier-rumor');
        if (tCls === 'tier-official' || (tCls === 'tier-broker' && g.topTier !== 'tier-official')) {
          g.topTier = tCls;
        }
        const srcLabel = String(u.by || '').trim() || String(u.src || '').trim();
        if (srcLabel && !g.sources.includes(srcLabel)) g.sources.push(srcLabel);
        if (!g.sent && u.sent) g.sent = u.sent;
        (Array.isArray(u.inds) ? u.inds : []).forEach(x => {
          if (x && x.k && !g.indsMap.has(x.k)) g.indsMap.set(x.k, x);
        });
      });

      const groups = [...map.values()].map(g => {
        g.items.sort((a, b) =>
          String(b.date || '').localeCompare(String(a.date || '')) ||
          String(b.synced_date || '').localeCompare(String(a.synced_date || ''))
        );
        g.inds = [...g.indsMap.values()].sort((a, b) => (b.p || 0) - (a.p || 0));
        return g;
      });

      groups.sort((a, b) =>
        b.latestSynced.localeCompare(a.latestSynced) ||
        b.latestDate.localeCompare(a.latestDate) ||
        b.items.length - a.items.length ||
        a.code.localeCompare(b.code)
      );
      return groups;
    }

    function formatSummaryHighlight(text) {
      return esc(text || '').replace(/(【[^】]{1,12}】)/g, '<span class="daily-kw">$1</span>');
    }

    function ensureDailyExpandTab() {
      const tabs = document.getElementById('dailyTabs');
      if (!tabs || tabs.querySelector('[data-scope="toggle-expand"]')) return;
      const hideBtn = tabs.querySelector('[data-scope="hide"]');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'xref-tab';
      btn.dataset.scope = 'toggle-expand';
      btn.textContent = '展開明細';
      if (hideBtn) tabs.insertBefore(btn, hideBtn);
      else tabs.appendChild(btn);
    }

    function renderDailyUpdates() {
      ensureDailyExpandTab();
      const section = document.getElementById('dailySection');
      const body = document.getElementById('dailyBody');
      const badge = document.getElementById('dailyBadge');
      const sub = document.getElementById('dailySubtitle');
      const todayStr = getLocalTodayStr();
      const weekCut = getDaysAgoStr(6);

      const allItems = Array.isArray(LATEST_UPDATES) ? LATEST_UPDATES : [];
      const todayItems = allItems.filter(u => u.date === todayStr || u.synced_date === todayStr);
      const weekItems = allItems.filter(u => (u.date && u.date >= weekCut) || (u.synced_date && u.synced_date >= weekCut));

      const todayGroups = groupUpdatesByStock(todayItems);
      const weekGroups = groupUpdatesByStock(weekItems);
      const allGroups = groupUpdatesByStock(allItems);

      badge.textContent = todayItems.length ? `今日 ${todayGroups.length} 檔・${todayItems.length} 筆` : '今日 0 筆';
      badge.classList.toggle('empty', todayItems.length === 0);

      const syncNote = LAST_SYNC_TIME ? `最後同步：${LAST_SYNC_TIME}｜` : '';
      sub.textContent = `${todayStr}｜${syncNote}同一檔股票自動歸類成單行，點擊任一檔展開完整法說 Q&A／毛利率／EPS 明細`;

      document.querySelectorAll('#dailyTabs .xref-tab').forEach(btn => {
        const sc = btn.dataset.scope;
        if (sc === 'today') btn.textContent = `今日更新 (${todayGroups.length}檔)`;
        if (sc === 'week') btn.textContent = `近 7 日 (${weekGroups.length}檔)`;
        if (sc === 'all') btn.textContent = `全部最新 (${allGroups.length}檔)`;
        if (sc === 'toggle-expand') {
          btn.textContent = dailyExpandAll ? '收合明細' : '展開明細';
          btn.classList.toggle('on', dailyExpandAll && currentDailyScope !== 'hide');
          return;
        }
        if (sc === 'hide') btn.textContent = currentDailyScope === 'hide' ? '已收合' : '收合';
        btn.classList.toggle('on', sc === currentDailyScope);
      });

      if (currentDailyScope === 'hide') {
        section.classList.add('collapsed');
        body.hidden = true;
        return;
      }

      section.classList.remove('collapsed');
      body.hidden = false;

      const groups = currentDailyScope === 'today' ? todayGroups : (currentDailyScope === 'week' ? weekGroups : allGroups);

      if (!groups.length) {
        const hasOlder = allGroups.length > 0 && currentDailyScope !== 'all';
        body.innerHTML = `
          <div class="daily-empty">
            <span>今日（${esc(todayStr)}）尚無新同步的情報。將 LINE 聊天紀錄 .txt、券商 PDF、Excel、Word 或截圖放入 <code>inbox/</code> 並執行同步，今日更新就會自動顯示在這裡。</span>
            ${hasOlder ? `<button type="button" class="daily-empty-btn" id="btnShowRecentUpdates">查看最近動態（共 ${allGroups.length} 檔・${allItems.length} 筆）→</button>` : ''}
          </div>
        `;
        const quickBtn = document.getElementById('btnShowRecentUpdates');
        if (quickBtn) {
          quickBtn.addEventListener('click', () => {
            currentDailyScope = 'all';
            renderDailyUpdates();
          });
        }
        return;
      }

      body.innerHTML = `
        <div class="daily-list">
          ${groups.slice(0, 80).map(g => {
            const isOpen = dailyExpandAll || dailyOpenCodes.has(g.code);
            const first = g.items[0];
            const shortDate = (g.latestDate || '').length >= 10 ? g.latestDate.slice(5) : (g.latestDate || '');
            const shownSrcs = g.sources.slice(0, 2);
            const extraSrcCnt = g.sources.length - shownSrcs.length;
            const topInd = g.inds[0];

            return `
              <div class="daily-row ${g.topTier}" role="button" tabindex="0" data-daily-code="${esc(g.code)}" aria-expanded="${isOpen}">
                <span class="daily-row-stock">
                  <strong>${esc(g.name)}</strong>
                  <small>${esc(g.code)}</small>
                  ${g.items.length > 1 ? `<span class="daily-cnt">${g.items.length} 筆</span>` : ''}
                </span>
                <span class="daily-row-preview">
                  ${shortDate ? `<span class="daily-date">${esc(shortDate)}</span>` : ''}
                  ${shownSrcs.map(s => `<span class="daily-by">${esc(s)}</span>`).join('')}
                  ${extraSrcCnt > 0 ? `<span class="daily-more-pill">+${extraSrcCnt}</span>` : ''}
                  <span class="daily-row-title">${esc(first.title || '')}</span>
                </span>
                <span class="daily-row-right">
                  ${topInd ? `<a class="xp daily-row-ind" href="${topInd.k}.html#stock=${encodeURIComponent(g.code)}" onclick="event.stopPropagation()"><i style="background:${topInd.color}"></i>${esc(topInd.l)} ↗</a>` : ''}
                  <span class="daily-chevron">${isOpen ? '收合 ▴' : '展開 ▾'}</span>
                </span>
              </div>
              <div class="daily-drawer" ${isOpen ? '' : 'hidden'}>
                ${g.inds.length ? `
                  <div class="daily-drawer-inds">
                    <strong>所屬產業頁面：</strong>
                    ${g.inds.map(x => `<a class="xp" href="${x.k}.html#stock=${encodeURIComponent(g.code)}"><i style="background:${x.color}"></i>${esc(x.l)} <b>${x.p}%</b> ↗</a>`).join('')}
                  </div>
                ` : ''}
                <div class="daily-sublist">
                  ${g.items.map(u => {
                    const tCls = u.src === '法說／財報' ? 'tier-official' : (u.src === '券商報告' ? 'tier-broker' : 'tier-rumor');
                    const sCls = u.sent === '正向' ? 'pos' : (u.sent === '留意風險' ? 'neg' : '');
                    const dateLabel = (u.synced_date && u.synced_date !== u.date)
                      ? `${u.date}（${u.synced_date} 同步）`
                      : (u.date || '');
                    return `
                      <div class="daily-subitem ${tCls}">
                        <div class="daily-submeta">
                          <span class="daily-date">${esc(dateLabel)}</span>
                          <span class="daily-src ${tCls}">${esc(u.src || '市場／群組傳聞')}</span>
                          ${u.by ? `<span class="daily-by">${esc(u.by)}</span>` : ''}
                          ${u.sent ? `<span class="daily-sent ${sCls}">${esc(u.sent)}</span>` : ''}
                        </div>
                        <div class="daily-card-title">${esc(u.title || '')}</div>
                        <p class="daily-card-body">${formatSummaryHighlight(u.summary || '')}</p>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    document.getElementById('dailyTabs').addEventListener('click', e => {
      const btn = e.target.closest('.xref-tab');
      if (!btn) return;
      const next = btn.dataset.scope;
      if (next === 'toggle-expand') {
        if (currentDailyScope === 'hide') currentDailyScope = 'today';
        dailyExpandAll = !dailyExpandAll;
        if (!dailyExpandAll) dailyOpenCodes.clear();
        renderDailyUpdates();
        return;
      }
      currentDailyScope = (currentDailyScope === next && next !== 'hide') ? 'hide' : next;
      renderDailyUpdates();
    });

    document.getElementById('dailyBody').addEventListener('click', e => {
      if (e.target.closest('a')) return;
      const row = e.target.closest('.daily-row[data-daily-code]');
      if (!row) return;
      const code = row.dataset.dailyCode;
      const drawer = row.nextElementSibling;
      if (!drawer || !drawer.classList.contains('daily-drawer')) return;
      const willOpen = drawer.hidden;
      drawer.hidden = !willOpen;
      row.setAttribute('aria-expanded', String(willOpen));
      const chev = row.querySelector('.daily-chevron');
      if (chev) chev.textContent = willOpen ? '收合 ▴' : '展開 ▾';
      if (willOpen) dailyOpenCodes.add(code);
      else dailyOpenCodes.delete(code);
    });

    document.getElementById('dailyBody').addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest('.daily-row[data-daily-code]');
      if (!row) return;
      e.preventDefault();
      row.click();
    });
/* TECHMAP_DAILY_GROUPED_JS_END */"""


def upgrade_daily_grouped_ui_in_index(idx_path: Path) -> bool:
    """將 index.html 的「今日更新資訊」升級為「同股歸類＋單欄單行精簡列（點擊展開明細）」，保留所有既有資料與主題。"""
    if not idx_path.is_file():
        return False
    orig = idx_path.read_text(encoding="utf-8")
    txt = orig

    # 1. 植入或更新單欄單行樣式
    pat_css = re.compile(r"<!-- TECHMAP_DAILY_GROUPED_CSS_START -->.*?<!-- TECHMAP_DAILY_GROUPED_CSS_END -->", re.DOTALL)
    if pat_css.search(txt):
        txt = pat_css.sub(lambda _: DAILY_GROUPED_STYLE_BLOCK, txt, count=1)
    elif "</head>" in txt:
        txt = txt.replace("</head>", DAILY_GROUPED_STYLE_BLOCK + "\n</head>", 1)

    # 2. 替換或更新 renderDailyUpdates() 與事件監聽區塊
    pat_js_marked = re.compile(r"/\* TECHMAP_DAILY_GROUPED_JS_START \*/.*?/\* TECHMAP_DAILY_GROUPED_JS_END \*/", re.DOTALL)
    if pat_js_marked.search(txt):
        txt = pat_js_marked.sub(lambda _: DAILY_GROUPED_JS_BLOCK, txt, count=1)
    else:
        pat_js_orig = re.compile(
            r"function renderDailyUpdates\(\)\s*\{.*?document\.getElementById\('dailyTabs'\)\.addEventListener\('click',\s*e\s*=>\s*\{.*?\}\);",
            re.DOTALL,
        )
        if pat_js_orig.search(txt):
            txt = pat_js_orig.sub(lambda _: DAILY_GROUPED_JS_BLOCK, txt, count=1)

    if txt != orig:
        idx_path.write_text(txt, encoding="utf-8")
        return True
    return False


# 3D v2 真產品渲染（Wu 2026-12-31 批准）：共用 data/tm3d/（deploy workflow 只複製 html+data）three.min.js+techmap-3d-shapes.js+techmap-3d-v2.js，
# 模組名用看得懂的產品短名（不要流水號）。upgrade_html_template 冪等注入，防每日同步洗掉。
TM3D_V2_CONFIG = {'conn': {'old': ['互連 01', '互連 02', '互連 03', '互連 04'], 'stations': [{'shape': 'connAec', 'short': 'AEC銅纜'}, {'shape': 'connBackplane', 'short': 'PCIe背板插槽'}, {'shape': 'connBusbar', 'short': 'Busbar銅排'}, {'shape': 'connEv', 'short': '車用高壓連接器'}]}, 'mech': {'old': ['機構 01', '機構 02', '機構 03', '機構 04'], 'stations': [{'shape': 'mechRail', 'short': '伺服器滑軌'}, {'shape': 'mechChassis', 'short': 'AI伺服器機殼'}, {'shape': 'mechRackSidecar', 'short': '機櫃與Sidecar'}, {'shape': 'mechStamp', 'short': '鈑金導引件'}]}, 'net': {'old': ['網通 01', '網通 02', '網通 03', '網通 04'], 'stations': [{'shape': 'netPorts', 'short': 'OSFP交換器'}, {'shape': 'netSwitchCore', 'short': '交換器核心'}, {'shape': 'netMainboard', 'short': '交換器主板'}, {'shape': 'netEdgeEmc', 'short': '資安EMC設備'}]}, 'odm': {'old': ['整機 01', '整機 02', '整機 03', '整機 04'], 'stations': [{'shape': 'odmRack', 'short': '整機櫃'}, {'shape': 'odmTray', 'short': '液冷托盤'}, {'shape': 'odmBaseboard', 'short': 'GPU主板'}, {'shape': 'odmStorage', 'short': '儲存機架'}]}, 'psu': {'old': ['電源 01', '電源 02', '電源 03', '電源 04'], 'stations': [{'shape': 'psuShelf', 'short': '機櫃電源架'}, {'shape': 'psuBbu', 'short': 'BBU備援抽屜'}, {'shape': 'psuBusbar', 'short': '800V銅排'}, {'shape': 'psuSst', 'short': '固態變壓器'}]}, 'thm': {'old': ['散熱 01', '散熱 02', '散熱 03', '散熱 04'], 'stations': [{'shape': 'thmColdplate', 'short': '微水道冷板'}, {'shape': 'thmManifold', 'short': '分歧管快接頭'}, {'shape': 'thmCdu', 'short': 'CDU冷卻單元'}, {'shape': 'thmFanVc', 'short': '對轉風扇VC'}]}, 'fab': {'old': ['廠務 01', '廠務 02', '廠務 03', '廠務 04'], 'stations': [{'shape': 'fab_ffu', 'short': 'FFU天花板'}, {'shape': 'fab_gaschem', 'short': '氣體櫃VMB'}, {'shape': 'fab_hookup', 'short': '管線橋架'}, {'shape': 'fab_scrubber', 'short': '尾氣處理機'}]}, 'fnd': {'old': ['代工 01', '代工 02', '代工 03', '代工 04'], 'stations': [{'shape': 'fnd_euv', 'short': 'EUV曝光機'}, {'shape': 'fnd_wafer', 'short': '12吋矽晶圓'}, {'shape': 'fnd_gaa', 'short': 'GAA電晶體'}, {'shape': 'fnd_compound', 'short': '化合物晶圓'}]}, 'mem': {'old': ['記憶 01', '記憶 02', '記憶 03', '記憶 04'], 'stations': [{'shape': 'mem_hbm', 'short': 'HBM堆疊'}, {'shape': 'mem_tsv', 'short': 'TSV矽穿孔'}, {'shape': 'mem_basedie', 'short': '邏輯基底晶片'}, {'shape': 'mem_essd', 'short': '企業級eSSD'}]}, 'osat': {'old': ['封測 01', '封測 02', '封測 03', '封測 04'], 'stations': [{'shape': 'osat_cowos', 'short': 'CoWoS封裝'}, {'shape': 'osat_interposer', 'short': '矽中介層'}, {'shape': 'osat_c4', 'short': 'C4覆晶凸塊'}, {'shape': 'osat_probe', 'short': 'MEMS探針卡'}]}, 'sub': {'old': ['基板 01', '基板 02', '基板 03', '基板 04'], 'stations': [{'shape': 'sub_abf', 'short': 'ABF載板'}, {'shape': 'sub_foil', 'short': 'HVLP銅箔卷'}, {'shape': 'sub_glass', 'short': '玻纖布卷'}, {'shape': 'sub_core', 'short': 'BT載板'}]}, 'waf': {'old': ['晶圓 01', '晶圓 02', '晶圓 03', '晶圓 04'], 'stations': [{'shape': 'waf_ingot', 'short': '單晶矽晶圓'}, {'shape': 'waf_epi', 'short': '磊晶晶圓'}, {'shape': 'waf_soi', 'short': 'SOI晶圓'}, {'shape': 'waf_reclaim', 'short': '再生晶圓'}]}, 'bot': {'old': ['關節 01', '關節 02', '關節 03', '關節 04'], 'stations': [{'shape': 'bot_motor', 'short': '無框力矩馬達'}, {'shape': 'bot_screw', 'short': '行星滾柱絲杠'}, {'shape': 'bot_sensor', 'short': '六維力感測器'}, {'shape': 'bot_hand', 'short': '22自由度靈巧手'}]}, 'cpo': {'old': ['光學 01', '光學 02', '光學 03', '光學 04'], 'stations': [{'shape': 'cpo_oe', 'short': '矽光子光學引擎'}, {'shape': 'cpo_fau', 'short': 'FAU光纖陣列'}, {'shape': 'cpo_els', 'short': 'ELS雷射光源盒'}, {'shape': 'cpo_test', 'short': 'BGA封裝與蓋板'}]}, 'icd': {'old': ['晶片 01', '晶片 02', '晶片 03', '晶片 04'], 'stations': [{'shape': 'icd_npu', 'short': 'AI張量運算晶片'}, {'shape': 'icd_serdes', 'short': '224G傳輸晶片'}, {'shape': 'icd_hbmctrl', 'short': 'HBM控制器PHY'}, {'shape': 'icd_pmic', 'short': '多相PMIC電源'}]}, 'mat': {'old': ['材料 01', '材料 02', '材料 03', '材料 04'], 'stations': [{'shape': 'mat_wafer', 'short': '12吋矽晶圓'}, {'shape': 'mat_cmp', 'short': 'CMP鑽石研磨碟'}, {'shape': 'mat_chem', 'short': 'EUV光阻與特氣'}, {'shape': 'mat_carrier', 'short': 'FOUP晶圓載具'}]}, 'pas': {'old': ['被動 01', '被動 02', '被動 03', '被動 04'], 'stations': [{'shape': 'pas_mlcc', 'short': 'MLCC電容陣列'}, {'shape': 'pas_inductor', 'short': 'TLVR功率電感'}, {'shape': 'pas_tantalum', 'short': '鉭質電容陣列'}, {'shape': 'pas_resistor', 'short': '電流感測電阻'}]}, 'def': {'old': ['軍工 01', '軍工 02', '軍工 03', '軍工 04'], 'stations': [{'shape': 'def_uav', 'short': '軍用無人機'}, {'shape': 'def_jet', 'short': '噴射發動機'}, {'shape': 'def_aesa', 'short': 'AESA雷達'}, {'shape': 'def_gcs', 'short': '地面控制站'}]}, 'edg': {'old': ['邊緣 01', '邊緣 02', '邊緣 03', '邊緣 04'], 'stations': [{'shape': 'edg_pc', 'short': '工業電腦'}, {'shape': 'edg_gpu', 'short': 'AI加速卡'}, {'shape': 'edg_pos', 'short': 'POS終端'}, {'shape': 'edg_fw', 'short': '資安閘道'}]}, 'ev': {'old': ['車電 01', '車電 02', '車電 03', '車電 04'], 'stations': [{'shape': 'ev_skate', 'short': '滑板底盤'}, {'shape': 'ev_lidar', 'short': 'LiDAR感測'}, {'shape': 'ev_mmwave', 'short': '毫米波雷達'}, {'shape': 'ev_hud', 'short': 'AR-HUD車燈'}]}, 'leo': {'old': ['天空 01', '天空 02', '天空 03', '地面 04'], 'stations': [{'shape': 'leo_array', 'short': '相位陣列天線'}, {'shape': 'leo_laser', 'short': '星間雷射終端'}, {'shape': 'leo_sat', 'short': '衛星太陽能翼'}, {'shape': 'leo_dish', 'short': '用戶碟盤終端'}]}, 'pwr': {'old': ['電網 01', '電網 02', '電網 03', '電網 04', '電網 05'], 'stations': [{'shape': 'pwr_xfmr', 'short': '電力變壓器'}, {'shape': 'pwr_gis', 'short': 'GIS開關設備'}, {'shape': 'pwr_cable', 'short': '海纜卷盤'}, {'shape': 'pwr_ess', 'short': '儲能櫃'}, {'shape': 'pwr_solar', 'short': '太陽能模組'}]}}

TM_SCENE_STATION_IDS = {"odm": ["rack", "tray", "baseboard", "brand"], "mech": ["rail", "chassis", "rack", "stamp"], "net": ["ports", "asic", "pcb", "edge"], "fnd": ["euv", "wafer", "gaa", "compound"], "psu": ["shelf", "bbu", "busbar", "sst"], "cpo": ["oe", "fau", "els", "test"], "bot": ["motor", "screw", "sensor", "hand"], "fab": ["cleanroom", "gaschem", "hookup", "scrubber"], "sub": ["abf", "foil", "glass", "core"], "mem": ["hbmstack", "tsv", "basedie", "ssd"], "leo": ["payload", "laser", "power", "ground"], "osat": ["topdie", "interposer", "c4bump", "ate"], "pas": ["mlcc", "inductor", "tantalum", "resistor"], "thm": ["coldplate", "manifold", "cdu", "fan"], "icd": ["npu", "serdes", "hbmctrl", "pmic"], "mat": ["wafer", "cmp", "chem", "carrier"], "waf": ["ingot", "epi", "soi", "reclaim"], "pwr": ["xfmr", "gis", "cable", "energy", "solar"], "conn": ["aec", "backplane", "busbar", "evconn"], "def": ["uav", "engine", "radar", "gcs"], "edg": ["edgebox", "gpuacc", "iogw", "secgw"], "ev": ["chassis", "lidar", "radar", "cockpit"]}

def _apply_3d_v2(html_path, txt):
    ind = html_path.stem
    cfg = TM3D_V2_CONFIG.get(ind)
    if not cfg or '"stations"' not in txt:
        return txt
    txt = txt.replace(
        '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>',
        '<script src="data/tm3d/three.min.js"></script>')
    for old_code, stn in zip(cfg["old"], cfg["stations"]):
        txt = txt.replace(f'"code": "{old_code}"', f'"code": "{stn["short"]}"', 1)
    txt = txt.replace("${esc(s.code)} ${esc(s.name.split('（')[0])}", "${esc(s.code)}")
    # 場景版（Wu 2026-12-31 核准 ODM 示範）：每產業真實場景，JS 在 data/tm3d/scenes.js+techmap-scene.js
    import json as _json
    _ids = TM_SCENE_STATION_IDS.get(ind, [])
    _sts = [{"id": _ids[i] if i < len(_ids) else stn["shape"], "short": stn["short"]}
            for i, stn in enumerate(cfg["stations"])]
    conf = _json.dumps({"ind": ind, "stations": _sts}, ensure_ascii=False)
    block = ('<!-- TECHMAP_SCENE_START --><script>window.TM3D_CONFIG=' + conf +
             ';</script><script src="data/tm3d/scenes.js"></script>'
             '<script src="data/tm3d/techmap-scene.js"></script><!-- TECHMAP_SCENE_END -->')
    if "TECHMAP_SCENE_START" in txt:
        txt = re.sub(r"<!-- TECHMAP_SCENE_START -->.*?<!-- TECHMAP_SCENE_END -->", block, txt, flags=re.S)
    elif "TECHMAP_3D_V2_START" in txt:
        txt = re.sub(r"<!-- TECHMAP_3D_V2_START -->.*?<!-- TECHMAP_3D_V2_END -->", block, txt, flags=re.S)
    elif "</body>" in txt:
        txt = txt.replace("</body>", block + "\n</body>", 1)
    return txt


def upgrade_html_template(html_path: Path) -> bool:
    """為產業 HTML 補上最新動態追蹤（updates）與具體來源標籤（u.by）的 CSS 與渲染程式碼（具備冪等性）。"""
    txt = html_path.read_text(encoding="utf-8")
    # 「動態 N」標籤已依 Wu 2026-12-29 要求全面移除：舊頁面殘留也要清掉
    stripped = re.sub(
        r"const updBadge = updArr\.length \? `<span class=\"tag-upd\">動態 \$\{updArr\.length\}</span>` : '';",
        "const updBadge = '';", txt)
    stripped = re.sub(r"[ \t]*html\[data-theme=\"dark\"\] \.tag-upd \{[^}]*\}\r?\n", "", stripped)
    stripped = re.sub(r"[ \t]*\.tag-upd \{[^}]*\}\r?\n", "", stripped)
    # 看不懂的英文代碼標籤（如 ENT）不再顯示：grp 查不到中文名就不渲染標籤（Wu 2026-12-29）
    stripped = stripped.replace(
        "c.grp.map(g => `<span class=\"tag-pill\">${esc(d.groups[g] || g)}</span>`)",
        "c.grp.filter(g => d.groups[g]).map(g => `<span class=\"tag-pill\">${esc(d.groups[g])}</span>`)")
    stripped = stripped.replace(
        "(c.grp || []).map(gk => `<span class=\"tag-pill\">${esc(grpNameMap[gk] || gk)}</span>`)",
        "(c.grp || []).filter(gk => grpNameMap[gk]).map(gk => `<span class=\"tag-pill\">${esc(grpNameMap[gk])}</span>`)")
    # 每日更新併入產業頁（Wu 2026-12-29）：即時讀 latest_updates.json 併入公司卡，最新日期紅字
    stripped = stripped.replace(
        '<div class="upd-title">${esc(u.title || \'\')}</div>',
        '<div class="upd-title"${u.date && u.date===window.__TM_LATEST_DATE ? \' style="color:#dc2626"\' : \'\'}>${esc(u.title || \'\')}</div>')
    if "TM_DAILY_UPDATES_MERGE" not in stripped and "</body>" in stripped:
        stripped = stripped.replace("</body>", TM_DAILY_MERGE_BLOCK + "\n</body>", 1)
    # 外表瑕疵修復（Wu 2026-12-31）：深色導覽膠囊/選取pill白底白字/主題切換貼邊
    if "taste-fix-20261231b" not in stripped and "</head>" in stripped:
        stripped = stripped.replace("</head>", '<style id="taste-fix-20261231b">html[data-theme="dark"]{--bg-pill:#263042}.flt-btn.on{color:var(--bg-body)}.theme-switch{margin-left:8px}.theme-switch.floating{left:auto;right:16px}</style>\n</head>', 1)
    stripped = _apply_3d_v2(html_path, stripped)
    badge_changed = stripped != txt
    if badge_changed:
        txt = stripped
        html_path.write_text(txt, encoding="utf-8")
    if ".updates-box" in txt and "${updatesHtml}" in txt:
        return upgrade_source_badge_in_html(html_path) or badge_changed

    orig = txt
    # 1. 插入 CSS
    if ".updates-box {" not in txt and ".risk-box {" in txt:
        txt = txt.replace(".risk-box {", UPDATES_CSS.lstrip("\n") + "\n    .risk-box {", 1)

    # 2. 讓搜尋列也能搜尋 updates 內容（含來源券商／分析師）
    old_filter = "(c.cu && c.cu.toLowerCase().includes(q)))"
    new_filter = (
        "(c.cu && c.cu.toLowerCase().includes(q)) || "
        "(Array.isArray(c.updates) && c.updates.some(u => ((u.title || '') + (u.summary || '') + (u.by || '')).toLowerCase().includes(q))))"
    )
    if old_filter in txt and "Array.isArray(c.updates)" not in txt:
        txt = txt.replace(old_filter, new_filter, 1)

    # 3. 定義 updBadge 與 updatesHtml
    anchor_risk = "const riskHtml = (Array.isArray(c.risk) && c.risk.length) ? `"
    if "const updatesHtml =" not in txt and anchor_risk in txt:
        txt = txt.replace(anchor_risk, UPDATES_JS_SNIPPET.lstrip("\n") + "            " + anchor_risk, 1)

    # 4. 「動態 N」標籤已依 Wu 2026-12-29 要求移除，不再注入

    # 5. 在 .rk-drawer 底部（.vz-grid 下方）插入 ${updatesHtml}
    drawer_end_old = "${riskHtml}\n                  </div>\n                </div>\n              </div>"
    drawer_end_new = "${riskHtml}\n                  </div>\n                </div>\n                ${updatesHtml}\n              </div>"
    if "${updatesHtml}" not in txt and drawer_end_old in txt:
        txt = txt.replace(drawer_end_old, drawer_end_new, 1)

    changed = False
    if txt != orig:
        html_path.write_text(txt, encoding="utf-8")
        changed = True
    if upgrade_source_badge_in_html(html_path):
        changed = True
    return changed


def upgrade_all_htmls() -> int:
    changed = 0
    for jf in sorted(DATA_DIR.glob("*.json")):
        if jf.name in NON_INDUSTRY_JSONS:
            continue
        hf = ROOT_DIR / f"{jf.stem}.html"
        if hf.is_file() and upgrade_html_template(hf):
            changed += 1
    return changed


# ================= 介面風格主題系統（深炭終端 / 護眼暖岩 / 原版亮色） =================

THEME_HEAD_BLOCK = """<!-- TECHMAP_THEME_HEAD_START -->
  <script>
    (function () {
      try {
        var t = localStorage.getItem('techmap_theme_v1') || 'dark';
        if (t !== 'dark' && t !== 'warm' && t !== 'light') t = 'dark';
        document.documentElement.setAttribute('data-theme', t);
      } catch (e) {
        document.documentElement.setAttribute('data-theme', 'dark');
      }
      window.__tmGetTheme = function () {
        return document.documentElement.getAttribute('data-theme') || 'dark';
      };
      window.__tmStageHex = function (lightHex) {
        var t = window.__tmGetTheme();
        if (t === 'dark') return 0x111722;
        if (t === 'warm') return 0xd5d1c7;
        return lightHex;
      };
    })();
  </script>
  <style id="techmap-theme-css">
    :root {
      --bg-elevated: #ffffff;
      --topbar-bg: rgba(244, 244, 242, 0.86);
    }

    /* 預設：深炭金融終端（低眩光、無純白刺眼反差） */
    html[data-theme="dark"] {
      color-scheme: dark;
      --bg-body: #0f131a;
      --bg-surface: #171d27;
      --bg-elevated: #1f2735;
      --bg-subtle: #263042;
      --ink-1: #e6ecf5;
      --ink-2: #a4b1c6;
      --ink-3: #75839c;
      --line: rgba(226, 232, 240, 0.08);
      --line-strong: rgba(226, 232, 240, 0.16);
      --topbar-bg: rgba(15, 19, 26, 0.86);
      --accent-soft: color-mix(in srgb, var(--accent, #38bdf8) 18%, transparent);
      --shadow-card: 0 12px 34px -10px rgba(0, 0, 0, 0.52), 0 2px 6px -1px rgba(0, 0, 0, 0.30);
      --shadow-hover: 0 20px 44px -12px rgba(0, 0, 0, 0.68), 0 4px 12px -2px rgba(0, 0, 0, 0.40);
    }

    /* 護眼暖岩灰（日間低亮度、零亮白眩光） */
    html[data-theme="warm"] {
      color-scheme: light;
      --bg-body: #d5d1c7;
      --bg-surface: #e3dfd6;
      --bg-elevated: #ece8e0;
      --bg-subtle: #c8c3b7;
      --ink-1: #1f201d;
      --ink-2: #4b4c46;
      --ink-3: #6c6e66;
      --line: rgba(31, 32, 29, 0.10);
      --line-strong: rgba(31, 32, 29, 0.20);
      --topbar-bg: rgba(213, 209, 199, 0.88);
      --shadow-card: 0 10px 28px -10px rgba(30, 26, 18, 0.11), 0 2px 6px -1px rgba(30, 26, 18, 0.05);
      --shadow-hover: 0 16px 36px -12px rgba(30, 26, 18, 0.17), 0 4px 10px -2px rgba(30, 26, 18, 0.08);
    }

    html[data-theme="light"] {
      color-scheme: light;
    }

    body {
      transition: background-color 0.22s ease, color 0.22s ease;
    }

    /* 頂部列風格切換器 */
    .theme-switch {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 999px;
      background: var(--bg-subtle);
      border: 1px solid var(--line-strong);
      flex-shrink: 0;
    }
    .theme-switch.floating {
      position: fixed;
      top: 12px;
      right: 16px;
      z-index: 80;
      box-shadow: var(--shadow-card);
    }
    .theme-switch button {
      border: 0;
      background: transparent;
      color: var(--ink-2);
      font-family: var(--sans);
      font-size: 12px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      cursor: pointer;
      transition: all 0.16s ease;
      line-height: 1.3;
      white-space: nowrap;
    }
    .theme-switch button:hover {
      color: var(--ink-1);
    }
    .theme-switch button.on {
      background: var(--bg-surface);
      color: var(--ink-1);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.16);
    }
    html[data-theme="dark"] .theme-switch button.on {
      background: #e6ecf5;
      color: #0f131a;
    }

    /* 統一頂部列與表單背景變數化 */
    .topbar {
      background: var(--topbar-bg) !important;
      border-bottom-color: var(--line) !important;
    }
    .stat-box, .daily-section, .wl-section, .xref-section, .search-results,
    .ind-card, .wl-list, .wl-row, .vz-col, .updates-box, .wl-xref-bar,
    .wl-caliber, .xp, .chip, .wl-rm-btn, .wl-btn.secondary {
      background: var(--bg-surface);
    }
    .search-input, .wl-input {
      background: var(--bg-elevated);
      color: var(--ink-1);
      border-color: var(--line-strong);
    }
    .search-input::placeholder, .wl-input::placeholder {
      color: var(--ink-3);
    }
    .search-input:focus, .wl-input:focus {
      border-color: #60a5fa;
      box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.16);
    }

    /* 深炭模式專屬微調（全站 index + 18 大產業頁共用） */
    html[data-theme="dark"] .eyebrow {
      color: #fb923c;
      background: rgba(251, 146, 60, 0.14);
    }
    html[data-theme="dark"] .brand-dot {
      box-shadow: 0 0 0 4px rgba(251, 146, 60, 0.18);
    }
    html[data-theme="dark"] .daily-badge {
      background: rgba(251, 146, 60, 0.16);
      color: #fdba74;
    }
    html[data-theme="dark"] .daily-badge.empty {
      background: var(--bg-subtle);
      color: var(--ink-3);
    }
    html[data-theme="dark"] .wl-badge {
      background: rgba(96, 165, 250, 0.16);
      color: #93c5fd;
    }
    html[data-theme="dark"] .xref-tab {
      background: var(--bg-elevated);
      color: var(--ink-2);
      border-color: var(--line-strong);
    }
    html[data-theme="dark"] .xref-tab:hover {
      background: var(--bg-subtle);
      color: var(--ink-1);
    }
    html[data-theme="dark"] .xref-tab.on {
      background: #e6ecf5;
      color: #0f131a;
      border-color: #e6ecf5;
    }
    html[data-theme="dark"] .xref-cnt {
      background: var(--bg-subtle);
      color: #e6ecf5;
      border: 1px solid var(--line-strong);
    }
    html[data-theme="dark"] .xp,
    html[data-theme="dark"] .chip {
      background: var(--bg-elevated);
      color: var(--ink-1);
      border-color: var(--line-strong);
    }
    html[data-theme="dark"] .xp:hover {
      background: #e6ecf5;
      color: #0f131a;
      border-color: #e6ecf5;
    }
    html[data-theme="dark"] .chip:hover {
      border-color: color-mix(in srgb, var(--card-accent, #60a5fa) 75%, #ffffff);
      background: color-mix(in srgb, var(--card-accent, #60a5fa) 18%, var(--bg-elevated));
    }
    html[data-theme="dark"] .ind-badge {
      color: color-mix(in srgb, var(--card-accent, #60a5fa) 66%, #ffffff);
      background: color-mix(in srgb, var(--card-accent, #60a5fa) 20%, transparent);
    }
    html[data-theme="dark"] .chip b,
    html[data-theme="dark"] .card-title a:hover {
      color: color-mix(in srgb, var(--card-accent, #60a5fa) 64%, #ffffff);
    }
    html[data-theme="dark"] .open-btn {
      background: color-mix(in srgb, var(--card-accent, #3b82f6) 86%, #1e293b);
      color: #f8fafc;
    }
    html[data-theme="dark"] .daily-empty-btn,
    html[data-theme="dark"] .wl-btn {
      background: #e6ecf5;
      border-color: #e6ecf5;
      color: #0f131a;
    }
    html[data-theme="dark"] .wl-btn.secondary {
      background: var(--bg-elevated);
      color: var(--ink-1);
      border-color: var(--line-strong);
    }
    html[data-theme="dark"] .wl-btn.secondary:hover {
      background: var(--bg-subtle);
    }
    html[data-theme="dark"] .wl-btn.accent {
      background: #2563eb;
      border-color: #2563eb;
      color: #f8fafc;
    }
    html[data-theme="dark"] .wl-btn.cloud {
      background: linear-gradient(135deg, #2563eb, #7c3aed);
      border-color: transparent;
      color: #f8fafc;
    }
    html[data-theme="dark"] .wl-cloud-rm {
      background: rgba(244, 63, 94, 0.14);
      border-color: rgba(244, 63, 94, 0.34);
      color: #fda4af;
    }
    html[data-theme="dark"] .wl-cloud-rm:hover {
      background: rgba(244, 63, 94, 0.24);
    }
    html[data-theme="dark"] .wl-rm-btn {
      background: var(--bg-elevated);
      color: var(--ink-2);
      border-color: var(--line-strong);
    }
    html[data-theme="dark"] .wl-rm-btn:hover {
      background: rgba(244, 63, 94, 0.18);
      color: #fda4af;
      border-color: rgba(244, 63, 94, 0.36);
    }
    html[data-theme="dark"] .wl-toast {
      background: rgba(20, 184, 166, 0.18);
      color: #5eead4;
    }
    html[data-theme="dark"] .wl-cmd-banner {
      background: rgba(59, 130, 246, 0.13);
      border-color: rgba(96, 165, 250, 0.28);
      color: #dbeafe;
    }
    html[data-theme="dark"] .wl-cmd-banner div[style*="color:#334155"] {
      color: #93c5fd !important;
    }
    html[data-theme="dark"] .wl-cmd-banner code,
    html[data-theme="dark"] code {
      background: var(--bg-elevated);
      border-color: var(--line-strong);
      color: #93c5fd;
    }
    html[data-theme="dark"] .wl-tag.theme {
      background: rgba(96, 165, 250, 0.16);
      color: #93c5fd;
    }
    html[data-theme="dark"] .wl-tag.ai {
      background: rgba(167, 139, 250, 0.18);
      color: #c4b5fd;
    }
    html[data-theme="dark"] .wl-tag.pending {
      background: rgba(245, 158, 11, 0.18);
      color: #fcd34d;
    }
    html[data-theme="dark"] .wl-tag.upd,
    html[data-theme="dark"] .wl-drawer-head b,
    html[data-theme="dark"] .vz-col h4 {
      color: color-mix(in srgb, var(--accent, #60a5fa) 66%, #ffffff);
    }
    html[data-theme="dark"] .vz-summary {
      border-left-color: color-mix(in srgb, var(--accent, #60a5fa) 75%, #ffffff);
    }
    html[data-theme="dark"] .vz-ul li::before {
      color: color-mix(in srgb, var(--accent, #60a5fa) 70%, #ffffff);
    }
    html[data-theme="dark"] .risk-box {
      background: rgba(244, 63, 94, 0.09);
      border-color: rgba(244, 63, 94, 0.26);
    }
    html[data-theme="dark"] .risk-box h5,
    html[data-theme="dark"] .risk-ul li::before {
      color: #fda4af;
    }
    html[data-theme="dark"] .risk-ul {
      color: #fecdd3;
    }
    html[data-theme="dark"] .daily-src.tier-official,
    html[data-theme="dark"] .upd-src.tier-official {
      background: rgba(20, 184, 166, 0.18);
      color: #5eead4;
    }
    html[data-theme="dark"] .daily-src.tier-broker,
    html[data-theme="dark"] .upd-src.tier-broker {
      background: rgba(59, 130, 246, 0.20);
      color: #93c5fd;
    }
    html[data-theme="dark"] .daily-src.tier-rumor,
    html[data-theme="dark"] .upd-src.tier-rumor {
      background: rgba(245, 158, 11, 0.20);
      color: #fcd34d;
    }
    html[data-theme="dark"] .daily-sent,
    html[data-theme="dark"] .upd-sent {
      background: var(--bg-subtle);
      color: var(--ink-2);
    }
    html[data-theme="dark"] .daily-sent.pos,
    html[data-theme="dark"] .upd-sent.pos {
      background: rgba(34, 197, 94, 0.18);
      color: #86efac;
    }
    html[data-theme="dark"] .daily-sent.neg,
    html[data-theme="dark"] .upd-sent.neg {
      background: rgba(244, 63, 94, 0.18);
      color: #fda4af;
    }
    .daily-by, .upd-by {
      font-weight: 800;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      background: #ede9fe;
      color: #6d28d9;
      border: 1px solid rgba(109, 40, 217, 0.18);
    }
    html[data-theme="dark"] .daily-by,
    html[data-theme="dark"] .upd-by {
      background: rgba(167, 139, 250, 0.20);
      color: #ddd6fe;
      border-color: rgba(167, 139, 250, 0.34);
    }

    /* 18 大產業頁專用深炭與 3D 舞台適配 */
    html[data-theme="dark"] .tag-detail {
      background: color-mix(in srgb, var(--accent, #38bdf8) 18%, transparent);
      color: color-mix(in srgb, var(--accent, #38bdf8) 65%, #ffffff);
    }
    html[data-theme="dark"] .tag-pill {
      background: var(--bg-subtle);
      color: var(--ink-2);
    }
    html[data-theme="dark"] .rk-row:hover {
      background: var(--bg-elevated);
    }
    html[data-theme="dark"] .rk-drawer {
      background: var(--bg-body);
    }
    html[data-theme="dark"] .stage-card,
    html[data-theme="dark"] .stage-wrap,
    html[data-theme="dark"] .canvas-wrap,
    html[data-theme="dark"] .stage,
    html[data-theme="dark"] #stage,
    html[data-theme="dark"] #viewport {
      background: radial-gradient(circle at 50% 40%, #1c2434 0%, #10151f 100%);
    }
    html[data-theme="dark"] button.sys-btn,
    html[data-theme="dark"] button.part-btn,
    html[data-theme="dark"] button.ctrl-btn,
    html[data-theme="dark"] button.tab-btn,
    html[data-theme="dark"] button.pill-btn,
    html[data-theme="dark"] .nav-btn,
    html[data-theme="dark"] .back-link {
      background: var(--bg-elevated);
      color: var(--ink-1);
      border-color: var(--line-strong);
    }
    html[data-theme="dark"] button.sys-btn.on,
    html[data-theme="dark"] button.part-btn.on,
    html[data-theme="dark"] button.tab-btn.on,
    html[data-theme="dark"] button.pill-btn.on {
      background: var(--accent, #2563eb);
      color: #f8fafc;
      border-color: transparent;
    }
    html[data-theme="dark"] input[type="search"],
    html[data-theme="dark"] input[type="text"],
    html[data-theme="dark"] select {
      background: var(--bg-elevated);
      color: var(--ink-1);
      border-color: var(--line-strong);
    }

    /* 暖岩模式細微優化 */
    html[data-theme="warm"] .daily-empty-btn,
    html[data-theme="warm"] .xref-tab.on,
    html[data-theme="warm"] .xref-cnt {
      background: #2b2c28;
      color: #f4f2ec;
      border-color: #2b2c28;
    }
    html[data-theme="warm"] .stage-card,
    html[data-theme="warm"] .stage-wrap,
    html[data-theme="warm"] .canvas-wrap,
    html[data-theme="warm"] .stage,
    html[data-theme="warm"] #stage,
    html[data-theme="warm"] #viewport {
      background: radial-gradient(circle at 50% 40%, #dfdbd1 0%, #ccc7bc 100%);
    }

    /* 深色細捲軸 */
    html[data-theme="dark"] ::-webkit-scrollbar { width: 9px; height: 9px; }
    html[data-theme="dark"] ::-webkit-scrollbar-track { background: #0f131a; }
    html[data-theme="dark"] ::-webkit-scrollbar-thumb { background: #2b3547; border-radius: 999px; }
    html[data-theme="dark"] ::-webkit-scrollbar-thumb:hover { background: #3b4961; }
  </style>
<!-- TECHMAP_THEME_HEAD_END -->"""

THEME_SWITCH_HTML = (
    '<!-- TECHMAP_THEME_SWITCH_START -->'
    '<div class="theme-switch" id="themeSwitch" role="group" aria-label="切換介面風格">'
    '<button type="button" data-theme="dark" title="深炭終端（預設低眩光）">深炭</button>'
    '<button type="button" data-theme="warm" title="護眼暖岩灰">暖岩</button>'
    '<button type="button" data-theme="light" title="原版亮色">淺色</button>'
    '</div>'
    '<!-- TECHMAP_THEME_SWITCH_END -->'
)

THEME_JS_BLOCK = """<!-- TECHMAP_THEME_JS_START -->
  <script>
    (function () {
      var KEY = 'techmap_theme_v1';
      function applyTheme(t) {
        if (t !== 'dark' && t !== 'warm' && t !== 'light') t = 'dark';
        document.documentElement.setAttribute('data-theme', t);
        try { localStorage.setItem(KEY, t); } catch (e) {}
        document.querySelectorAll('#themeSwitch button').forEach(function (btn) {
          btn.classList.toggle('on', btn.getAttribute('data-theme') === t);
        });
        window.dispatchEvent(new CustomEvent('techmap-theme-change', { detail: { theme: t } }));
      }
      var cur = document.documentElement.getAttribute('data-theme') || 'dark';
      var sw = document.getElementById('themeSwitch');
      if (!sw) {
        sw = document.createElement('div');
        sw.id = 'themeSwitch';
        sw.className = 'theme-switch floating';
        sw.setAttribute('role', 'group');
        sw.setAttribute('aria-label', '切換介面風格');
        sw.innerHTML = '<button type="button" data-theme="dark">深炭</button><button type="button" data-theme="warm">暖岩</button><button type="button" data-theme="light">淺色</button>';
        document.body.appendChild(sw);
      }
      sw.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-theme]');
        if (!btn) return;
        applyTheme(btn.getAttribute('data-theme'));
      });
      applyTheme(cur);
    })();
  </script>
<!-- TECHMAP_THEME_JS_END -->"""


def _normalize_light_surfaces_in_orig_style(html_txt: str) -> str:
    """只針對頁面原始 <style> 區塊，把寫死的純白底色轉為 var(--bg-surface) 與 var(--topbar-bg)，淺色模式仍完全等價。"""
    def _repl_style(m):
        tag_open, body, tag_close = m.group(1), m.group(2), m.group(3)
        if 'id="techmap-theme-css"' in tag_open:
            return m.group(0)
        body = re.sub(r"(background(?:-color)?\s*:\s*)#fff(?:fff)?(\s*;)", r"\1var(--bg-surface)\2", body, flags=re.I)
        body = re.sub(r"(background(?:-color)?\s*:\s*)rgba\(\s*244\s*,\s*244\s*,\s*242\s*,\s*0\.\d+\s*\)(\s*;)", r"\1var(--topbar-bg)\2", body, flags=re.I)
        body = re.sub(r"(background(?:-color)?\s*:\s*)rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*0\.[789]\d*\s*\)(\s*;)", r"\1var(--topbar-bg)\2", body, flags=re.I)
        return tag_open + body + tag_close

    return re.sub(r"(<style\b[^>]*>)(.*?)(</style>)", _repl_style, html_txt, flags=re.DOTALL | re.I)


def _hook_threejs_light_bg(html_txt: str) -> str:
    """若產業頁 Three.js 明確設定亮白色場景背景，改為連動 window.__tmStageHex 並即時監聽風格切換。"""
    if "__tmStageHex(" in html_txt:
        return html_txt

    def _repl_bg(m):
        prefix, hex_val, suffix = m.group(1), m.group(2), m.group(3)
        return f"{prefix}window.__tmStageHex({hex_val}){suffix}"

    # 僅攔截淺色十六進位背景（0xd/e/f 開頭），保留本來就深色的 3D 場景不動
    new_txt = re.sub(
        r"(scene\.background\s*=\s*new\s+THREE\.Color\(\s*)(0x[defDEF][0-9a-fA-F]{5})(\s*\))",
        _repl_bg,
        html_txt,
    )
    new_txt = re.sub(
        r"(renderer\.setClearColor\(\s*)(0x[defDEF][0-9a-fA-F]{5})(\s*(?:,|\)))",
        _repl_bg,
        new_txt,
    )
    if new_txt != html_txt and "techmap-theme-change" not in new_txt:
        # 在第一個 scene.background = new THREE.Color(window.__tmStageHex(...)) 後掛上即時監聽
        new_txt = re.sub(
            r"(scene\.background\s*=\s*new\s+THREE\.Color\(window\.__tmStageHex\((0x[0-9a-fA-F]{6})\)\)\s*;)",
            r"\1\n    window.addEventListener('techmap-theme-change', function(){ if (typeof scene !== 'undefined' && scene && scene.background && scene.background.setHex) scene.background.setHex(window.__tmStageHex(\2)); });",
            new_txt,
            count=1,
        )
    return new_txt


def apply_theme_to_html(html_path: Path) -> bool:
    """為單一 HTML（index.html 或任一產業頁）植入 3 模式低眩光風格引擎（具備冪等性，不破壞任何既有資料）。"""
    orig = html_path.read_text(encoding="utf-8")
    txt = _normalize_light_surfaces_in_orig_style(orig)

    # 1. 植入 / 更新 <head> 主題樣式與防閃白腳本
    pat_head = re.compile(r"<!-- TECHMAP_THEME_HEAD_START -->.*?<!-- TECHMAP_THEME_HEAD_END -->", re.DOTALL)
    if pat_head.search(txt):
        txt = pat_head.sub(lambda _: THEME_HEAD_BLOCK, txt, count=1)
    elif "</head>" in txt:
        txt = txt.replace("</head>", THEME_HEAD_BLOCK + "\n</head>", 1)

    # 2. 植入 / 更新頂部列風格切換器
    pat_sw = re.compile(r"<!-- TECHMAP_THEME_SWITCH_START -->.*?<!-- TECHMAP_THEME_SWITCH_END -->", re.DOTALL)
    if pat_sw.search(txt):
        txt = pat_sw.sub(lambda _: THEME_SWITCH_HTML, txt, count=1)
    else:
        # 優先放在 <div class="topbar-inner"> 內部尾端（</header> 前的最後一個 </div>）
        m_hdr = re.search(r"(<header\b[^>]*class=\"[^\"]*topbar[^\"]*\"[^>]*>.*?)(\s*</div>\s*</header>)", txt, re.DOTALL)
        if m_hdr:
            txt = txt[:m_hdr.start(2)] + "\n      " + THEME_SWITCH_HTML + txt[m_hdr.start(2):]

    # 3. 若為產業 3D 頁且 Three.js 有設亮色場景背景，加上主題連動
    if html_path.name != "index.html":
        txt = _hook_threejs_light_bg(txt)

    # 4. 植入 / 更新 </body> 前的切換器事件腳本
    pat_js = re.compile(r"<!-- TECHMAP_THEME_JS_START -->.*?<!-- TECHMAP_THEME_JS_END -->", re.DOTALL)
    if pat_js.search(txt):
        txt = pat_js.sub(lambda _: THEME_JS_BLOCK, txt, count=1)
    elif "</body>" in txt:
        txt = txt.replace("</body>", THEME_JS_BLOCK + "\n</body>", 1)

    if txt != orig:
        html_path.write_text(txt, encoding="utf-8")
        return True
    return False


def apply_theme_all() -> int:
    """套用 3 模式低眩光風格到首頁 index.html 與全部 18 份產業 HTML。"""
    changed = 0
    targets = []
    idx_f = ROOT_DIR / "index.html"
    if idx_f.is_file():
        targets.append(idx_f)
    for jf in sorted(DATA_DIR.glob("*.json")):
        if jf.name in NON_INDUSTRY_JSONS:
            continue
        hf = ROOT_DIR / f"{jf.stem}.html"
        if hf.is_file():
            targets.append(hf)
    for hf in targets:
        if apply_theme_to_html(hf):
            changed += 1
    return changed




# ================= 動態產業管理與互動 3D 產業網頁自動生成器 =================

def load_ind_meta() -> dict:
    """合併內建 19 大產業與 data/industries_meta.json 中的自訂／自動生成產業設定。"""
    if INDUSTRIES_META_JSON.is_file():
        try:
            custom = json.loads(INDUSTRIES_META_JSON.read_text(encoding="utf-8"))
            if isinstance(custom, dict):
                for k, v in custom.items():
                    if isinstance(v, dict) and v.get("l"):
                        IND_META[k] = {
                            "l": str(v["l"]).strip(),
                            "color": str(v.get("color") or "#0284c7").strip(),
                        }
        except Exception:
            pass
    # 同時掃描 data/*.json，若檔案內自帶 label/color 亦自動補進 IND_META
    if DATA_DIR.is_dir():
        for jf in sorted(DATA_DIR.glob("*.json")):
            if jf.name in NON_INDUSTRY_JSONS:
                continue
            k = jf.stem
            if k not in IND_META:
                try:
                    obj = json.loads(jf.read_text(encoding="utf-8"))
                    lbl = str(obj.get("label") or obj.get("title") or k).split("：")[0].strip()[:12]
                    clr = str(obj.get("color") or pick_next_industry_color()).strip()
                    IND_META[k] = {"l": lbl or k, "color": clr}
                except Exception:
                    IND_META[k] = {"l": k, "color": pick_next_industry_color()}
    return IND_META


def save_ind_meta_entry(ind_key: str, label: str, color: str):
    IND_META[ind_key] = {"l": label, "color": color}
    custom = {}
    if INDUSTRIES_META_JSON.is_file():
        try:
            custom = json.loads(INDUSTRIES_META_JSON.read_text(encoding="utf-8"))
            if not isinstance(custom, dict):
                custom = {}
        except Exception:
            custom = {}
    custom[ind_key] = {"l": label, "color": color}
    INDUSTRIES_META_JSON.write_text(json.dumps(custom, ensure_ascii=False, indent=2), encoding="utf-8")


def pick_next_industry_color() -> str:
    used = {v.get("color", "").lower() for v in IND_META.values()}
    for c in DYNAMIC_IND_COLORS:
        if c.lower() not in used:
            return c
    return DYNAMIC_IND_COLORS[len(IND_META) % len(DYNAMIC_IND_COLORS)]


def sanitize_industry_key(raw_key: str, label: str = "") -> str:
    k = re.sub(r"[^a-z0-9]+", "", str(raw_key or "").lower())[:8]
    if len(k) < 2 or k in RESERVED_IND_KEYS:
        h = hashlib.md5((label or raw_key or "ind").encode("utf-8")).hexdigest()[:4]
        k = f"ind{h}"
    return k


def _as_str_list(v) -> list:
    """next/risk 必須是字串陣列；AI 偶爾回單一字串，直接存會讓產業頁 renderRanking 炸掉整頁空白（2026-12-29 蔚華科 cpo/fab）。"""
    if isinstance(v, list):
        return [str(x).strip() for x in v if str(x).strip()]
    if isinstance(v, str) and v.strip():
        return [v.strip()]
    return []

def format_existing_industries_guide(jsons: dict) -> str:
    load_ind_meta()
    lines = []
    for k in jsons.keys():
        meta = IND_META.get(k, {"l": k})
        lines.append(f"- {k}：{meta['l']}")
    return "\n".join(lines)


def generate_industry_html(ind_key: str, data_obj: dict) -> Path:
    """為生技醫療（bio）及任何自動生成的新產業建立完整互動 3D 結構＋3 欄深度法說卡＋三模式低眩光主題網頁。"""
    load_ind_meta()
    meta = IND_META.get(ind_key, {"l": data_obj.get("label") or ind_key, "color": data_obj.get("color") or "#0284c7"})
    accent = str(data_obj.get("color") or meta.get("color") or "#0284c7").strip()
    label = str(data_obj.get("label") or meta.get("l") or ind_key).strip()
    title_txt = str(data_obj.get("title") or f"{label}：產業結構與台股受惠指標").strip()
    eyebrow_txt = str(data_obj.get("eyebrow") or f"2026–2028 {label}產業追蹤").strip()
    data_json_str = json.dumps(data_obj, ensure_ascii=False)
    _nav_links = ['<a href="index.html">總覽</a>', '<a href="ecosystems.html">🔗 供應鏈＆集團</a>']
    for _k, _m in IND_META.items():
        _nav_links.append(f'<a class="{"active" if _k == ind_key else ""}" href="{_k}.html">{_m["l"]}</a>')
    ind_nav_html = ('<style>.tm-indnav{display:flex;gap:2px;overflow-x:auto;max-width:1320px;margin:0 auto;padding:0 24px 10px;scrollbar-width:thin}'
                    '.tm-indnav a{flex:0 0 auto;text-decoration:none;font-size:13.5px;font-weight:600;padding:7px 14px;border-radius:999px;color:var(--ink-2,#4b4f58);background:var(--bg-pill,#e6e6e4);border:1px solid var(--line,rgba(20,21,24,.08))}'
                    '.tm-indnav a.active{background:var(--accent,#2563eb);color:#fff}</style>'
                    '<div class="tm-indnav" role="navigation" aria-label="切換產業主題">' + ''.join(_nav_links) + '</div>')

    html_content = f"""<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{label}｜{title_txt}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+TC:wght@400;500;700;900&family=Noto+Serif+TC:wght@700;900&display=swap" rel="stylesheet">
  <style>
    :root {{
      --bg-body: #f4f4f2;
      --bg-surface: #ffffff;
      --bg-subtle: #ebebea;
      --ink-1: #141518;
      --ink-2: #4b4f58;
      --ink-3: #838894;
      --line: rgba(20, 21, 24, 0.08);
      --line-strong: rgba(20, 21, 24, 0.16);
      --accent: {accent};
      --accent-soft: color-mix(in srgb, {accent} 12%, transparent);
      --shadow-card: 0 12px 36px -10px rgba(20, 21, 24, 0.06), 0 2px 6px -1px rgba(20, 21, 24, 0.04);
      --sans: "Inter", "Noto Sans TC", -apple-system, BlinkMacSystemFont, sans-serif;
      --serif: "Noto Serif TC", Georgia, serif;
    }}
    * {{ box-sizing: border-box; }}
    [hidden] {{ display: none !important; }}
    body {{
      margin: 0;
      background: var(--bg-body);
      color: var(--ink-1);
      font-family: var(--sans);
      font-size: 15px;
      line-height: 1.65;
      -webkit-font-smoothing: antialiased;
    }}
    .topbar {{
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(244, 244, 242, 0.86);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border-bottom: 1px solid var(--line);
    }}
    .topbar-inner {{
      max-width: 1320px;
      margin: 0 auto;
      padding: 13px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
    }}
    .brand {{
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-weight: 800;
      font-size: 15.5px;
      color: var(--ink-1);
      text-decoration: none;
    }}
    .brand-dot {{
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 0 4px var(--accent-soft);
    }}
    .back-link {{
      text-decoration: none;
      font-size: 13px;
      font-weight: 700;
      color: var(--ink-1);
      background: var(--bg-surface);
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      padding: 6px 14px;
      transition: all 0.16s;
    }}
    .back-link:hover {{ border-color: var(--accent); }}
    .container {{
      max-width: 1320px;
      margin: 0 auto;
      padding: 28px 24px 80px;
    }}
    .hero {{
      margin-bottom: 22px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 20px;
      flex-wrap: wrap;
    }}
    .eyebrow {{
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.12em;
      color: var(--accent);
      background: var(--accent-soft);
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 10px;
    }}
    h1 {{
      font-family: var(--serif);
      font-weight: 900;
      font-size: clamp(26px, 3.6vw, 40px);
      line-height: 1.2;
      margin: 0 0 8px;
    }}
    .hero p {{
      margin: 0;
      color: var(--ink-2);
      max-width: 740px;
      font-size: 15px;
    }}
    .kpi-row {{
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }}
    .kpi-box {{
      background: var(--bg-surface);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 11px 16px;
      box-shadow: var(--shadow-card);
    }}
    .kpi-box small {{ display: block; font-size: 11.5px; color: var(--ink-3); font-weight: 600; }}
    .kpi-box b {{ font-family: var(--serif); font-size: 18px; font-weight: 900; color: var(--ink-1); }}

    .stage-card {{
      background: var(--bg-surface);
      border: 1px solid var(--line-strong);
      border-radius: 24px;
      overflow: hidden;
      margin-bottom: 22px;
      box-shadow: var(--shadow-card);
    }}
    .stage-canvas {{
      width: 100%;
      height: 310px;
      position: relative;
      cursor: grab;
    }}
    .stage-canvas:active {{ cursor: grabbing; }}
    .stage-hint {{
      position: absolute;
      left: 14px;
      bottom: 12px;
      font-size: 12px;
      font-weight: 700;
      color: var(--ink-2);
      background: var(--topbar-bg, rgba(15, 19, 26, 0.72));
      backdrop-filter: blur(8px);
      padding: 4px 12px;
      border-radius: 999px;
      border: 1px solid var(--line);
      pointer-events: none;
    }}
    .stage-bar {{
      padding: 14px 18px;
      border-top: 1px solid var(--line);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: var(--bg-surface);
    }}
    .grp-btns {{
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }}
    .sys-btn {{
      border: 1px solid var(--line-strong);
      background: var(--bg-body);
      color: var(--ink-1);
      font-family: var(--sans);
      font-size: 12.5px;
      font-weight: 700;
      padding: 6px 13px;
      border-radius: 999px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.16s;
    }}
    .sys-btn i {{ width: 8px; height: 8px; border-radius: 50%; display: inline-block; }}
    .sys-btn.on {{
      background: var(--accent);
      color: #fff;
      border-color: transparent;
    }}
    .grp-desc {{
      font-size: 13px;
      color: var(--ink-2);
    }}

    .panel {{
      background: var(--bg-surface);
      border: 1px solid var(--line-strong);
      border-radius: 24px;
      padding: 20px 22px;
      box-shadow: var(--shadow-card);
    }}
    .panel-head {{
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 14px;
    }}
    .panel-head h2 {{
      font-family: var(--serif);
      font-size: 20px;
      font-weight: 900;
      margin: 0;
    }}
    .search-input {{
      width: 340px;
      max-width: 100%;
      border: 1px solid var(--line-strong);
      background: var(--bg-body);
      border-radius: 999px;
      padding: 8px 16px;
      font-family: var(--sans);
      font-size: 13.5px;
      color: var(--ink-1);
      outline: none;
    }}
    .rk-row {{
      width: 100%;
      border: 0;
      border-bottom: 1px solid var(--line);
      background: transparent;
      padding: 12px 8px;
      display: grid;
      grid-template-columns: 32px minmax(220px, 310px) 1fr 84px;
      gap: 12px;
      align-items: center;
      text-align: left;
      cursor: pointer;
      font-family: var(--sans);
      color: var(--ink-1);
      transition: background-color 0.15s;
    }}
    .rk-row:hover {{ background: var(--bg-body); border-radius: 10px; }}
    .rk-row.hit {{ background: var(--accent-soft); border-radius: 10px; }}
    .rk-no {{ font-family: var(--serif); font-weight: 700; color: var(--ink-3); text-align: right; font-size: 14px; }}
    .rk-name {{ font-weight: 800; font-size: 15px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }}
    .rk-name small {{ font-weight: 500; color: var(--ink-3); font-size: 13px; }}
    .tag-pill {{
      font-size: 11px;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 6px;
      background: var(--bg-subtle);
      color: var(--ink-2);
    }}
    .tag-detail {{
      font-size: 11px;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent);
    }}
    .rk-bar {{
      position: relative;
      height: 12px;
      background: var(--bg-subtle);
      border-radius: 999px;
      overflow: hidden;
    }}
    .rk-fill {{
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--accent), color-mix(in srgb, var(--accent) 68%, #ffffff));
    }}
    .rk-pct {{
      font-family: var(--serif);
      font-weight: 900;
      font-size: 15px;
      text-align: right;
      color: var(--ink-1);
    }}
    .rk-drawer {{
      background: var(--bg-body);
      border-bottom: 1px solid var(--line);
      border-radius: 14px;
      padding: 16px 18px;
      margin: 4px 0 10px;
    }}
    .drawer-head {{
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      margin-bottom: 12px;
      font-size: 13px;
      color: var(--ink-2);
    }}
    .drawer-head b {{ font-family: var(--serif); font-size: 21px; color: var(--accent); }}
    .vz-grid {{
      display: grid;
      grid-template-columns: 1fr 1.25fr 1fr;
      gap: 14px;
    }}
    .vz-col {{
      background: var(--bg-surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }}
    .vz-col h4 {{
      margin: 0;
      font-size: 13px;
      font-weight: 800;
      color: var(--accent);
      letter-spacing: 0.05em;
    }}
    .vz-tiles {{ display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }}
    .vz-tile {{ background: var(--bg-body); border-radius: 10px; padding: 9px 11px; }}
    .vz-tile small {{ display: block; font-size: 11.5px; color: var(--ink-3); }}
    .vz-tile b {{ display: block; font-family: var(--serif); font-size: 16px; color: var(--ink-1); margin: 2px 0; }}
    .vz-tile span {{ display: block; font-size: 11.8px; color: var(--ink-2); line-height: 1.4; }}
    .vz-summary {{
      margin: 0;
      font-size: 13px;
      color: var(--ink-2);
      line-height: 1.6;
      padding: 9px 12px;
      background: var(--bg-body);
      border-radius: 10px;
      border-left: 3px solid var(--accent);
    }}
    .vz-mixbar {{ display: flex; height: 11px; border-radius: 999px; overflow: hidden; background: var(--bg-subtle); }}
    .vz-mixleg {{ list-style: none; margin: 7px 0 0; padding: 0; display: grid; gap: 4px; font-size: 12.5px; }}
    .vz-mixleg li {{ display: flex; justify-content: space-between; gap: 8px; color: var(--ink-2); }}
    .vz-mixleg i {{ display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 6px; }}
    .vz-ul {{ list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; font-size: 13px; color: var(--ink-2); }}
    .vz-ul li {{ position: relative; padding-left: 13px; line-height: 1.55; }}
    .vz-ul li::before {{ content: "•"; position: absolute; left: 0; color: var(--accent); font-weight: 900; }}
    .vz-ul strong {{ color: var(--ink-1); }}
    .updates-box {{
      margin-top: 14px;
      background: var(--bg-surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px 16px;
    }}
    .updates-box h4 {{ margin: 0 0 10px; font-size: 13px; font-weight: 800; color: var(--ink-1); }}
    .updates-list {{ list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }}
    .upd-item {{
      background: var(--bg-body);
      border-radius: 10px;
      padding: 10px 12px;
      border-left: 3px solid #94a3b8;
    }}
    .upd-item.tier-official {{ border-left-color: #0d9488; }}
    .upd-item.tier-broker {{ border-left-color: #2563eb; }}
    .upd-item.tier-rumor {{ border-left-color: #d97706; }}
    .upd-meta {{ display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 4px; font-size: 11.5px; }}
    .upd-date {{ font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 700; color: var(--ink-2); }}
    .upd-src {{ font-weight: 800; padding: 1px 7px; border-radius: 999px; font-size: 11px; }}
    .upd-src.tier-official {{ background: #ccfbf1; color: #0f766e; }}
    .upd-src.tier-broker {{ background: #dbeafe; color: #1d4ed8; }}
    .upd-src.tier-rumor {{ background: #fef3c7; color: #b45309; }}
    .upd-by {{ font-weight: 800; padding: 1px 8px; border-radius: 999px; font-size: 11px; background: #ede9fe; color: #6d28d9; border: 1px solid rgba(109, 40, 217, 0.18); }}
    .upd-sent {{ font-weight: 700; padding: 1px 6px; border-radius: 6px; font-size: 11px; background: #f1f5f9; color: #475569; }}
    .upd-sent.pos {{ background: #dcfce7; color: #15803d; }}
    .upd-sent.neg {{ background: #fee2e2; color: #b91c1c; }}
    .upd-title {{ font-size: 13.5px; font-weight: 800; color: var(--ink-1); margin-bottom: 3px; }}
    .upd-body {{ font-size: 12.8px; color: var(--ink-2); line-height: 1.55; margin: 0; }}
    .risk-box {{
      margin-top: 4px;
      background: #fff5f5;
      border: 1px solid rgba(190, 18, 60, 0.16);
      border-radius: 10px;
      padding: 10px 12px;
    }}
    .risk-box h5 {{ margin: 0 0 6px; font-size: 12px; font-weight: 800; color: #be123c; }}
    .risk-ul {{ list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: 12.5px; color: #7f1d1d; }}
    .risk-ul li {{ position: relative; padding-left: 12px; line-height: 1.5; }}
    .risk-ul li::before {{ content: "!"; position: absolute; left: 0; font-weight: 900; color: #be123c; }}
    .xp {{
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      font-weight: 700;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--bg-surface);
      border: 1px solid var(--line-strong);
      color: var(--ink-1);
    }}
    .xp i {{ width: 7px; height: 7px; border-radius: 50%; display: inline-block; }}
    @media (max-width: 980px) {{
      .vz-grid {{ grid-template-columns: 1fr; }}
      .rk-row {{ grid-template-columns: 26px 1fr 70px; }}
      .rk-bar {{ display: none; }}
    }}
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <a class="back-link" href="index.html">← 回總覽首頁</a>
        <a class="brand" href="{ind_key}.html">
          <span class="brand-dot" aria-hidden="true"></span>
          <span>{label}｜互動 3D 結構與台股純度</span>
        </a>
      </div>
    </div>
    {ind_nav_html}
  </header>

  <main class="container">
    <section class="hero">
      <div>
        <div class="eyebrow" id="heroEyebrow">{eyebrow_txt}</div>
        <h1 id="heroTitle">{title_txt}</h1>
        <p id="heroDesc"></p>
      </div>
      <div class="kpi-row" id="kpiRow"></div>
    </section>

    <section class="stage-card">
      <div class="stage-bar">
        <div class="grp-btns" id="grpBtns"></div>
        <div class="grp-desc" id="grpDesc"></div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 id="listHeading">台股純度排行與深度法說研究卡</h2>
        <input type="search" id="stockSearch" class="search-input" placeholder="搜尋代號、名稱、產品、客戶或券商報告...">
      </div>
      <div id="stockList"></div>
    </section>
  </main>

  <script>
    const IND_KEY = {json.dumps(ind_key, ensure_ascii=False)};
    const DATA = {{ {ind_key}: {data_json_str} }};
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const PALETTE = ['{accent}', '#0284c7', '#f59e0b', '#8b5cf6', '#94a3b8'];

    let activeGrp = 'all';
    let sceneObj = null;
    let meshesByGrp = {{}};

    function getDataObj() {{
      return DATA[IND_KEY] || {{ companies: [], groups: [], kpis: [] }};
    }}

    function renderHeaderAndGroups() {{
      const d = getDataObj();
      document.getElementById('heroEyebrow').textContent = d.eyebrow || '';
      document.getElementById('heroTitle').textContent = d.title || '';
      document.getElementById('heroDesc').textContent = d.desc || '';
      document.getElementById('kpiRow').innerHTML = (d.kpis || []).map(k =>
        `<div class="kpi-box"><small>${{esc(k.label)}}</small><b>${{esc(k.val)}}</b></div>`
      ).join('');

      const groups = Array.isArray(d.groups) && d.groups.length
        ? d.groups
        : [{{ k: 'core', l: '核心受惠族群', color: '{accent}', desc: '本產業核心台股標的' }}];

      const btns = [
        `<button type="button" class="sys-btn ${{activeGrp === 'all' ? 'on' : ''}}" data-grp="all">全部標的 (${{(d.companies || []).length}})</button>`
      ].concat(groups.map(g => {{
        const cnt = (d.companies || []).filter(c => Array.isArray(c.grp) && c.grp.includes(g.k)).length;
        return `<button type="button" class="sys-btn ${{activeGrp === g.k ? 'on' : ''}}" data-grp="${{esc(g.k)}}"><i style="background:${{g.color || '{accent}'}}"></i>${{esc(g.l)}} (${{cnt}})</button>`;
      }}));
      document.getElementById('grpBtns').innerHTML = btns.join('');
      const hitG = groups.find(g => g.k === activeGrp);
      document.getElementById('grpDesc').textContent = hitG ? (hitG.desc || '') : `共收錄 ${{(d.companies || []).length}} 檔台股，點擊任一列展開 3 欄深度研究卡`;
      highlight3DGroup(activeGrp);
    }}

    function renderList() {{
      const d = getDataObj();
      const q = (document.getElementById('stockSearch').value || '').trim().toLowerCase();
      const groups = Array.isArray(d.groups) ? d.groups : [];
      const grpNameMap = Object.fromEntries(groups.map(g => [g.k, g.l]));

      let list = [...(d.companies || [])].sort((a, b) => (Number(b.p) || 0) - (Number(a.p) || 0));
      if (activeGrp !== 'all') {{
        list = list.filter(c => Array.isArray(c.grp) && c.grp.includes(activeGrp));
      }}
      if (q) {{
        list = list.filter(c =>
          (c.c && String(c.c).toLowerCase().includes(q)) ||
          (c.n && String(c.n).toLowerCase().includes(q)) ||
          (c.d && String(c.d).toLowerCase().includes(q)) ||
          (c.cu && String(c.cu).toLowerCase().includes(q)) ||
          (Array.isArray(c.updates) && c.updates.some(u => ((u.title || '') + (u.summary || '') + (u.by || '')).toLowerCase().includes(q)))
        );
      }}

      document.getElementById('listHeading').textContent = `台股純度排行與深度研究卡（顯示 ${{list.length}} 檔）`;
      const container = document.getElementById('stockList');
      if (!list.length) {{
        container.innerHTML = '<div style="padding:20px;color:var(--ink-3);text-align:center;">查無符合條件之個股</div>';
        return;
      }}

      container.innerHTML = list.map((c, idx) => {{
        const grpBadges = (c.grp || []).filter(gk => grpNameMap[gk]).map(gk => `<span class="tag-pill">${{esc(grpNameMap[gk])}}</span>`).join('');
        const xrefArr = Array.isArray(c.xref) ? c.xref : [];
        const xrefBadge = xrefArr.length > 1 ? `<span class="tag-detail">跨 ${{xrefArr.length}} 產業</span>` : '';
        const updArr = Array.isArray(c.updates) ? c.updates : [];
        const updBadge = '';
        const mixArr = Array.isArray(c.mix) ? c.mix : [];
        const mixSum = mixArr.reduce((acc, m) => acc + (Number(m[1]) || 0), 0) || 1;
        const tilesArr = Array.isArray(c.tiles) ? c.tiles : [];
        const nextArr = Array.isArray(c.next) ? c.next : [];
        const riskArr = Array.isArray(c.risk) ? c.risk : [];

        const riskHtml = riskArr.length ? `
          <div class="risk-box">
            <h5>潛在風險與檢驗點</h5>
            <ul class="risk-ul">${{riskArr.map(r => `<li>${{esc(r)}}</li>`).join('')}}</ul>
          </div>
        ` : '';

        const updatesHtml = updArr.length ? `
          <div class="updates-box">
            <h4>最新情報與群組動態追蹤 <small style="font-weight:600;color:var(--ink-3);">（共 ${{updArr.length}} 筆・依時間由新到舊）</small></h4>
            <ul class="updates-list">
              ${{updArr.map(u => {{
                const tCls = u.src === '法說／財報' ? 'tier-official' : (u.src === '券商報告' ? 'tier-broker' : 'tier-rumor');
                const sCls = u.sent === '正向' ? 'pos' : (u.sent === '留意風險' ? 'neg' : '');
                return `
                  <li class="upd-item ${{tCls}}">
                    <div class="upd-meta">
                      <span class="upd-date">${{esc(u.date || '')}}</span>
                      <span class="upd-src ${{tCls}}">${{esc(u.src || '市場／群組傳聞')}}</span>
                      ${{u.by ? `<span class="upd-by">${{esc(u.by)}}</span>` : ''}}
                      ${{u.sent ? `<span class="upd-sent ${{sCls}}">${{esc(u.sent)}}</span>` : ''}}
                    </div>
                    <div class="upd-title"${{u.date && u.date===window.__TM_LATEST_DATE ? ' style="color:#dc2626"' : ''}}>${{esc(u.title || '')}}</div>
                    <p class="upd-body">${{esc(u.summary || '')}}</p>
                  </li>
                `;
              }}).join('')}}
            </ul>
          </div>
        ` : '';

        return `
          <button type="button" class="rk-row" data-code="${{esc(c.c)}}" aria-expanded="false">
            <span class="rk-no">${{idx + 1}}</span>
            <span class="rk-name">
              <span>${{esc(c.n)}}</span>
              <small>${{esc(c.c)}}・${{esc(c.m || '台股')}}</small>
              ${{grpBadges}}
              ${{xrefBadge}}
              ${{updBadge}}
            </span>
            <span class="rk-bar"><span class="rk-fill" style="display:block;width:${{Math.min(100, Math.max(4, Number(c.p) || 0))}}%"></span></span>
            <span class="rk-pct">${{c.p}}%</span>
          </button>
          <div class="rk-drawer" hidden>
            <div class="drawer-head">
              <b>${{c.p}}%</b>
              <span>${{esc(c.per || '')}}</span>
              ${{xrefArr.length ? xrefArr.map(xr => `<a class="xp" href="${{xr.k}}.html#stock=${{encodeURIComponent(c.c)}}"><i style="background:${{xr.color}}"></i>${{esc(xr.l)}} ${{xr.p}}% ↗</a>`).join('') : ''}}
            </div>
            <div class="vz-grid">
              <div class="vz-col">
                <h4>產品定位、護城河與全球產能</h4>
                <ul class="vz-ul">
                  <li><strong>關鍵產品與規格：</strong>${{esc(c.d || '—')}}</li>
                  <li><strong>核心客戶群：</strong>${{esc(c.cu || '—')}}</li>
                  ${{c.moat ? `<li><strong>技術護城河：</strong>${{esc(c.moat)}}</li>` : ''}}
                  ${{c.cap ? `<li><strong>產能與營運基地：</strong>${{esc(c.cap)}}</li>` : ''}}
                </ul>
              </div>
              <div class="vz-col">
                <h4>最新法說深度解析與營收結構</h4>
                ${{tilesArr.length ? `
                  <div class="vz-tiles">
                    ${{tilesArr.map(tl => `<div class="vz-tile"><small>${{esc(tl.l)}}</small><b>${{esc(tl.v)}}</b><span>${{esc(tl.s)}}</span></div>`).join('')}}
                  </div>
                ` : ''}}
                ${{c.w ? `<p class="vz-summary"><strong>研究重點：</strong>${{esc(c.w)}}</p>` : ''}}
                ${{mixArr.length ? `
                  <div>
                    <div style="font-size:12px;font-weight:700;color:var(--ink-3);margin-bottom:5px;">合併營收／業務組合（%）</div>
                    <div class="vz-mixbar">
                      ${{mixArr.map((m, mi) => `<i style="display:block;height:100%;width:${{((Number(m[1]) || 0) / mixSum * 100).toFixed(1)}}%;background:${{PALETTE[mi % PALETTE.length]}}"></i>`).join('')}}
                    </div>
                    <ul class="vz-mixleg">
                      ${{mixArr.map((m, mi) => `<li><span><i style="background:${{PALETTE[mi % PALETTE.length]}}"></i>${{esc(m[0])}}</span><b>${{m[1]}}%</b></li>`).join('')}}
                    </ul>
                  </div>
                ` : ''}}
              </div>
              <div class="vz-col">
                <h4>2027–2028 催化劑與風險檢驗</h4>
                <ul class="vz-ul">
                  ${{nextArr.map(nx => `<li>${{esc(nx)}}</li>`).join('')}}
                </ul>
                ${{riskHtml}}
              </div>
            </div>
            ${{updatesHtml}}
          </div>
        `;
      }}).join('');
    }}

    function init3DStage() {{
      const el = document.getElementById('stage');
      if (!el || typeof THREE === 'undefined') return;
      const d = getDataObj();
      const groups = Array.isArray(d.groups) && d.groups.length
        ? d.groups
        : [{{ k: 'core', l: '核心族群', color: '{accent}' }}];

      const scene = new THREE.Scene();
      sceneObj = scene;
      scene.background = new THREE.Color(window.__tmStageHex ? window.__tmStageHex(0xf4f4f2) : 0x111722);
      window.addEventListener('techmap-theme-change', () => {{
        if (scene.background && window.__tmStageHex) scene.background.setHex(window.__tmStageHex(0xf4f4f2));
      }});

      const camera = new THREE.PerspectiveCamera(42, el.clientWidth / el.clientHeight, 0.1, 100);
      camera.position.set(0, 4.4, 9.2);
      camera.lookAt(0, 0, 0);

      const renderer = new THREE.WebGLRenderer({{ antialias: true }});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(el.clientWidth, el.clientHeight);
      el.insertBefore(renderer.domElement, el.firstChild);

      scene.add(new THREE.AmbientLight(0xffffff, 0.72));
      const dir = new THREE.DirectionalLight(0xffffff, 0.9);
      dir.position.set(6, 10, 7);
      scene.add(dir);

      const pivot = new THREE.Group();
      scene.add(pivot);

      const baseGeo = new THREE.CylinderGeometry(4.3, 4.5, 0.22, 48);
      const baseMat = new THREE.MeshStandardMaterial({{ color: 0x1e293b, roughness: 0.65, metalness: 0.25 }});
      const baseMesh = new THREE.Mesh(baseGeo, baseMat);
      baseMesh.position.y = -0.8;
      pivot.add(baseMesh);

      const n = groups.length;
      const radius = n === 1 ? 0 : 2.55;
      const clickables = [];
      meshesByGrp = {{}};

      groups.forEach((g, i) => {{
        const angle = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const cnt = (d.companies || []).filter(c => Array.isArray(c.grp) && c.grp.includes(g.k)).length;
        const h = 0.8 + Math.min(2.2, cnt * 0.16);
        const col = new THREE.Color(g.color || '{accent}');

        const mat = new THREE.MeshStandardMaterial({{
          color: col,
          roughness: 0.35,
          metalness: 0.2,
          transparent: true,
          opacity: 0.92,
        }});
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.35, h, 1.35), mat);
        mesh.position.set(x, -0.68 + h / 2, z);
        mesh.userData = {{ grpKey: g.k }};
        pivot.add(mesh);
        clickables.push(mesh);
        meshesByGrp[g.k] = mesh;
      }});

      let dragging = false, prevX = 0, prevY = 0;
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = {{ x: 0, y: 0 }};

      renderer.domElement.addEventListener('pointerdown', e => {{
        dragging = true;
        prevX = e.clientX;
        prevY = e.clientY;
        downPos = {{ x: e.clientX, y: e.clientY }};
      }});
      window.addEventListener('pointermove', e => {{
        if (!dragging) return;
        pivot.rotation.y += (e.clientX - prevX) * 0.008;
        pivot.rotation.x = Math.max(-0.45, Math.min(0.45, pivot.rotation.x + (e.clientY - prevY) * 0.005));
        prevX = e.clientX;
        prevY = e.clientY;
      }});
      window.addEventListener('pointerup', e => {{
        if (!dragging) return;
        dragging = false;
        if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 5) {{
          const rect = renderer.domElement.getBoundingClientRect();
          pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointer, camera);
          const hits = raycaster.intersectObjects(clickables);
          if (hits.length) {{
            const gk = hits[0].object.userData.grpKey;
            activeGrp = (activeGrp === gk) ? 'all' : gk;
            renderHeaderAndGroups();
            renderList();
          }}
        }}
      }});

      window.addEventListener('resize', () => {{
        if (!el.clientWidth || !el.clientHeight) return;
        camera.aspect = el.clientWidth / el.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(el.clientWidth, el.clientHeight);
      }});

      function animate() {{
        requestAnimationFrame(animate);
        renderer.render(scene, camera);
      }}
      animate();
    }}

    function highlight3DGroup(gk) {{
      Object.entries(meshesByGrp).forEach(([k, mesh]) => {{
        const selected = (gk === 'all' || gk === k);
        mesh.material.opacity = selected ? 0.94 : 0.22;
        mesh.scale.setScalar(gk === k ? 1.12 : 1.0);
      }});
    }}

    document.getElementById('grpBtns').addEventListener('click', e => {{
      const btn = e.target.closest('.sys-btn[data-grp]');
      if (!btn) return;
      activeGrp = btn.dataset.grp;
      renderHeaderAndGroups();
      renderList();
    }});

    document.getElementById('stockSearch').addEventListener('input', renderList);

    document.getElementById('stockList').addEventListener('click', e => {{
      const row = e.target.closest('.rk-row[data-code]');
      if (!row) return;
      const drawer = row.nextElementSibling;
      if (!drawer || !drawer.classList.contains('rk-drawer')) return;
      const open = drawer.hidden;
      drawer.hidden = !open;
      row.setAttribute('aria-expanded', String(open));
    }});

    function openStockFromHash() {{
      const m = (window.location.hash || '').match(/stock=([0-9A-Za-z_-]+)/);
      if (!m) return;
      const code = decodeURIComponent(m[1]);
      const row = document.querySelector(`.rk-row[data-code="${{CSS.escape(code)}}"]`);
      if (row) {{
        const drawer = row.nextElementSibling;
        if (drawer) drawer.hidden = false;
        row.setAttribute('aria-expanded', 'true');
        row.classList.add('hit');
        row.scrollIntoView({{ behavior: 'smooth', block: 'center' }});
      }}
    }}

    async function syncFromJson() {{
      try {{
        const res = await fetch(`./data/${{IND_KEY}}.json?v=${{Date.now()}}`, {{ cache: 'no-store' }});
        if (res.ok) {{
          const latest = await res.json();
          if (latest && Array.isArray(latest.companies)) {{
            DATA[IND_KEY] = latest;
            renderHeaderAndGroups();
            renderList();
            openStockFromHash();
          }}
        }}
      }} catch (e) {{}}
    }}

    renderHeaderAndGroups();
    renderList();
    openStockFromHash();
    window.addEventListener('hashchange', openStockFromHash);
    syncFromJson();
  </script>
<!-- TM_DAILY_UPDATES_MERGE_START -->
  <script>
    /* 每日更新併入產業頁（Wu 2026-12-29）：即時讀 data/latest_updates.json，
       依代號併入公司卡「最新情報」，去重、依日期新到舊；最新日期標題紅字。
       每日 08:00 更新／手機批次／桌面同步只要更新 latest_updates.json 就自動帶入。 */
    (function () {{
      function tmKey() {{
        try {{ if (typeof CURRENT_IND !== 'undefined' && CURRENT_IND) return CURRENT_IND; }} catch (e) {{}}
        try {{ if (typeof IND_KEY !== 'undefined' && IND_KEY) return IND_KEY; }} catch (e) {{}}
        return null;
      }}
      function tmNorm(s) {{ return String(s || '').replace(/🔴/g, '').replace(/\\s+/g, '').trim(); }}
      async function tmMergeDaily() {{
        try {{
          var key = tmKey();
          if (!key || typeof DATA === 'undefined' || !DATA[key] || !Array.isArray(DATA[key].companies)) return;
          var res = await fetch('./data/latest_updates.json?v=' + Date.now(), {{ cache: 'no-store' }});
          if (!res.ok) return;
          var j = await res.json();
          var items = Array.isArray(j) ? j : (j.updates || []);
          if (!items.length) return;
          var maxDate = items.reduce(function (a, x) {{ return (x.date && x.date > a) ? x.date : a; }}, '');
          var first = !window.__TM_LATEST_DATE;
          window.__TM_LATEST_DATE = maxDate;
          var byCode = {{}};
          items.forEach(function (x) {{ if (x.code) (byCode[x.code] = byCode[x.code] || []).push(x); }});
          var changed = 0;
          DATA[key].companies.forEach(function (c) {{
            var add = byCode[c.c];
            if (!add) return;
            if (!Array.isArray(c.updates)) c.updates = [];
            var seen = {{}};
            c.updates.forEach(function (u) {{ seen[tmNorm(u.title)] = 1; }});
            add.forEach(function (x) {{
              if (!seen[tmNorm(x.title)]) {{
                c.updates.push({{ date: x.date, synced_date: x.synced_date || x.date, src: x.src, by: x.by, sent: x.sent, title: x.title, summary: x.summary }});
                seen[tmNorm(x.title)] = 1;
                changed++;
              }}
            }});
            c.updates.sort(function (a, b) {{ return String(b.date || '').localeCompare(String(a.date || '')); }});
          }});
          if (!changed && !first) return;
          if (!document.querySelector('.rk-row')) return;
          if (typeof renderRanking === 'function') renderRanking();
          else if (typeof renderList === 'function') renderList();
          var m = (window.location.hash || '').match(/stock=([0-9A-Za-z_-]+)/);
          if (m) {{
            if (typeof jumpToCompany === 'function') jumpToCompany(decodeURIComponent(m[1]));
            else if (typeof openStockFromHash === 'function') openStockFromHash();
          }}
        }} catch (e) {{ /* 離線或檔案未上傳時靜默退回內嵌情報 */ }}
      }}
      tmMergeDaily();
      window.addEventListener('load', function () {{
        setTimeout(tmMergeDaily, 400);
        setTimeout(tmMergeDaily, 2500);
      }});
    }})();
  </script>
<!-- TM_DAILY_UPDATES_MERGE_END -->
</body>
</html>
"""
    out_path = ROOT_DIR / f"{ind_key}.html"
    out_path.write_text(html_content, encoding="utf-8")
    apply_theme_to_html(out_path)
    return out_path


# PQC 次分類（Wu 2026-12-30 批准）：邊緣AI與資安頁固定保留 pqc 分類與標記公司，
# 分類中文名對照 pqc = PQC 後量子密碼；同步重建時自動補回，不被舊資料洗掉。
PQC_EDG_CODES = {"6590", "7765", "3147", "3029", "6214", "5403", "3704", "6416", "6245"}

# Wu 2026-12-31：edg 新增 QKD 量子金鑰分發次分類，與 PQC 分開。
# 查證（2026-12-31）：edg 站內公司無自有 QKD 產品/專案公開證據
# （中華資安母公司中華電信有 QKD 實驗，本公司為 PQC 服務，不標）；
# 有證據者中華電2412/鴻海2317/光聖6442/華通2313/昇達科3491 不在 edg。
QKD_EDG_CODES = set()


def _ensure_qkd_group(ind_key: str, data_obj: dict) -> None:
    if ind_key != "edg" or not isinstance(data_obj, dict):
        return
    groups = data_obj.get("groups")
    if isinstance(groups, dict) and "qkd" not in groups:
        rebuilt = {}
        for k, v in groups.items():
            rebuilt[k] = v
            if k == "pqc":
                rebuilt["qkd"] = "QKD 量子金鑰分發"
        rebuilt.setdefault("qkd", "QKD 量子金鑰分發")
        data_obj["groups"] = rebuilt
    for co in data_obj.get("companies", []) or []:
        if str(co.get("c")) in QKD_EDG_CODES and isinstance(co.get("grp"), list) and "qkd" not in co["grp"]:
            co["grp"].append("qkd")


def _ensure_pqc_group(ind_key: str, data_obj: dict) -> None:
    if ind_key != "edg" or not isinstance(data_obj, dict):
        return
    groups = data_obj.get("groups")
    if isinstance(groups, dict) and "pqc" not in groups:
        rebuilt = {}
        for k, v in groups.items():
            rebuilt[k] = v
            if k == "sec":
                rebuilt["pqc"] = "PQC 後量子密碼"
        rebuilt.setdefault("pqc", "PQC 後量子密碼")
        data_obj["groups"] = rebuilt
    for co in data_obj.get("companies", []) or []:
        if str(co.get("c")) in PQC_EDG_CODES and isinstance(co.get("grp"), list) and "pqc" not in co["grp"]:
            co["grp"].append("pqc")


# Wu 2026-12-30：sport/ship/cements/chem/mach/prop 六產業次分類拆分固定保留，
# 標題/eyebrow/desc/KPI 同步修正（拿掉「AI 自動建置」），同步重建不被舊資料洗掉。
SIX_INDUSTRY_FIXES = {
    "sport": {"title": "運動休閒服務：成鞋代工、自行車與健身場館",
              "eyebrow": "2026–2028 成鞋訂單、自行車庫存與健身展店週期",
              "groups": [("shoes", "成鞋代工與鞋材"), ("bike", "自行車與碳纖運動器材"),
                         ("gymequip", "健身器材"), ("gym", "健身場館"), ("leisure", "休閒娛樂與遊艇")],
              "map": {"9802": "shoes", "6768": "shoes", "9910": "shoes", "6890": "shoes", "6965": "shoes",
                      "9904": "shoes", "9938": "shoes", "9921": "bike", "9914": "bike", "8467": "bike",
                      "1736": "gymequip", "1598": "gymequip", "2762": "gym", "8462": "gym",
                      "1432": "leisure", "8478": "leisure"}},
    "ship": {"title": "航運海運：貨櫃、散裝、航空與物流承攬",
             "eyebrow": "2026–2028 全球運價、長約與船隊交付週期",
             "groups": [("container", "貨櫃航運"), ("bulk", "散裝航運"),
                        ("airline", "航空客貨運"), ("logistics", "物流承攬與港埠")],
             "map": {"2603": "container", "2615": "container", "2609": "container",
                     "2637": "bulk", "2606": "bulk", "2605": "bulk", "5608": "bulk", "2617": "bulk",
                     "2612": "bulk", "6757": "airline", "2646": "airline", "2610": "airline",
                     "2618": "airline", "2636": "logistics", "2607": "logistics"}},
    "cements": {"title": "水泥建材：水泥混凝土、鋼鐵鋼材與鋼構工程",
                "eyebrow": "2026–2028 基建內需、鋼價與低碳轉型週期",
                "groups": [("cement", "水泥與預拌混凝土"), ("steel", "鋼鐵鋼材"),
                           ("specialsteel", "特殊合金鋼"), ("steelstructure", "鋼構工程")],
                "map": {"2504": "cement", "1108": "cement", "1109": "cement", "1104": "cement",
                        "1101": "cement", "1102": "cement", "2014": "steel", "2002": "steel",
                        "2015": "steel", "2006": "steel", "2027": "steel", "1584": "specialsteel",
                        "5009": "specialsteel", "2211": "steelstructure", "9958": "steelstructure"}},
    "chem": {"title": "塑膠石化工業：基礎原料、半導體特化與電池材料",
             "eyebrow": "2026–2028 基礎石化利差與高值化特化轉型週期",
             "groups": [("basic", "基礎石化原料與塑化加工"), ("specialty", "半導體與電子特化材料"),
                        ("battery", "電池材料與觸媒"), ("fertilizer", "肥料化工與複合材料")],
             "map": {"6505": "basic", "1301": "basic", "1326": "basic", "1303": "basic",
                     "1710": "basic", "1718": "basic", "4772": "specialty", "4770": "specialty",
                     "5234": "specialty", "4755": "specialty", "1717": "specialty", "4722": "specialty",
                     "4720": "specialty", "4721": "battery", "4739": "battery", "4763": "fertilizer",
                     "1722": "fertilizer", "1708": "fertilizer", "8942": "fertilizer"}},
    "mach": {"title": "電機機械設備：工具機、傳動氣動與專用機械",
             "eyebrow": "2026–2028 智慧製造、去中化與設備升級週期",
             "groups": [("machinetool", "工具機與沖床設備"), ("transmission", "傳動氣動與自動化元件"),
                        ("powertool", "氣動電動手工具"), ("specialmachine", "專用機械與整機"),
                        ("motor", "馬達機電與電池")],
             "map": {"1530": "machinetool", "1583": "machinetool", "1540": "machinetool",
                     "4533": "machinetool", "7795": "machinetool", "1528": "machinetool",
                     "1590": "transmission", "2049": "transmission", "1526": "transmission",
                     "1586": "transmission", "1517": "transmission", "1527": "powertool",
                     "1515": "powertool", "1570": "powertool", "1558": "specialmachine",
                     "1580": "specialmachine", "1541": "specialmachine", "4503": "specialmachine",
                     "1504": "motor", "1537": "motor"}},
    "prop": {"title": "建材營造房地產：住宅商辦開發、都更與營造承攬",
             "eyebrow": "2026–2028 房市管制、交屋認列與都更開發週期",
             "groups": [("commercial", "商辦都更與整棟處分"), ("residential", "住宅開發推案"),
                        ("construction", "營造工程承攬")],
             "map": {"2548": "commercial", "2520": "commercial", "2542": "commercial",
                     "5522": "residential", "5534": "residential", "2501": "residential",
                     "2524": "residential", "2545": "residential", "2530": "residential",
                     "5531": "residential", "9946": "residential", "2538": "residential",
                     "2540": "residential", "2535": "construction", "2546": "construction",
                     "2597": "construction", "2515": "construction", "2511": "construction"}},
}

def _ensure_industry_groups(ind_key: str, data_obj: dict) -> None:
    fix = SIX_INDUSTRY_FIXES.get(ind_key)
    if not fix or not isinstance(data_obj, dict):
        return
    data_obj["title"] = fix["title"]
    data_obj["eyebrow"] = fix["eyebrow"]
    data_obj["kpis"] = [{"label": "主力與新切入發展", "val": "公司卡逐家標明"},
                        {"label": "核心追蹤重點", "val": "毛利率／資本支出／營收YoY"}]
    colors = ["#be123c", "#0369a1", "#7c3aed", "#db2777", "#0f766e"]
    old = {g.get("k"): g for g in data_obj.get("groups", []) if isinstance(g, dict)}
    data_obj["groups"] = [
        {"k": k, "l": label, "color": (old.get(k) or {}).get("color") or colors[i % len(colors)],
         "desc": (old.get(k) or {}).get("desc") or label}
        for i, (k, label) in enumerate(fix["groups"])
    ]
    for co in data_obj.get("companies", []) or []:
        grp = fix["map"].get(str(co.get("c")))
        if grp:
            co["grp"] = [grp]

def embed_json_into_html(ind_key: str, data_obj: dict) -> bool:
    """把更新後的 data/{ind_key}.json 同步回寫到 {ind_key}.html 內的 const DATA 區塊。"""
    _ensure_pqc_group(ind_key, data_obj)
    _ensure_qkd_group(ind_key, data_obj)
    _ensure_industry_groups(ind_key, data_obj)
    hf = ROOT_DIR / f"{ind_key}.html"
    if not hf.is_file():
        generate_industry_html(ind_key, data_obj)
        return True
    upgrade_html_template(hf)
    htxt = hf.read_text(encoding="utf-8")
    pat = re.compile(rf"(const DATA = \{{\s*{re.escape(ind_key)}:\s*)(\{{.*?\}})(\s*\}};)", re.DOTALL)
    m = pat.search(htxt)
    if not m:
        print(f"  [警告] {hf.name} 找不到 const DATA 區塊，略過內嵌同步")
        return False
    new_json_str = json.dumps(data_obj, ensure_ascii=False)
    new_htxt = htxt[:m.start(2)] + new_json_str + htxt[m.end(2):]
    hf.write_text(new_htxt, encoding="utf-8")
    return True

def _build_index_industries_array(jsons: dict) -> list[dict]:
    """依目前 data/*.json 動態重建首頁 index.html 的 INDUSTRIES 清單（支援 19+ 大產業與動態生成新產業）。"""
    load_ind_meta()
    # 優先保留內建順序，再接續新生成的產業
    ordered_keys = [k for k in IND_META.keys() if k in jsons] + [k for k in sorted(jsons.keys()) if k not in IND_META]
    arr = []
    for ind_key in ordered_keys:
        obj = jsons[ind_key]
        _ensure_industry_groups(ind_key, obj)
        meta = IND_META.get(ind_key, {"l": obj.get("label") or ind_key, "color": obj.get("color") or "#0284c7"})
        comps = sorted(obj.get("companies", []), key=lambda x: float(x.get("p") or 0), reverse=True)
        kpis_raw = obj.get("kpis") if isinstance(obj.get("kpis"), list) else []
        kpis = [{"label": str(kp.get("label", "")), "val": str(kp.get("val", ""))} for kp in kpis_raw[:2]]
        if len(kpis) < 2:
            kpis = [
                {"label": "收錄核心台股", "val": f"{len(comps)} 檔"},
                {"label": "產業更新模式", "val": "AI 自動追蹤"},
            ]
        arr.append({
            "key": ind_key,
            "label": str(obj.get("label") or meta["l"]),
            "color": str(obj.get("color") or meta["color"]),
            "eyebrow": str(obj.get("eyebrow") or f"2026–2028 {meta['l']}產業追蹤"),
            "title": str(obj.get("title") or f"{meta['l']}：產業結構與台股指標"),
            "desc": str(obj.get("desc") or f"彙整 {meta['l']} 產業核心受惠台股、最新法說重點與報告追蹤。"),
            "kpis": kpis,
            "count": len(comps),
            "top": [{"c": str(x["c"]), "n": str(x["n"]), "p": x.get("p", 0)} for x in comps[:4]],
            "all_stocks": [
                {"c": str(x["c"]), "n": str(x["n"]), "p": x.get("p", 0), "d": str(x.get("d", "")), "cu": str(x.get("cu", ""))}
                for x in comps
            ],
        })
    return arr



# ================= 供應鏈×集團圖譜同步（Wu 2026-12-30） =================
# 圖譜納入每日更新：每次 sync_index_html 後自動重建 ecosystems 個股索引，
# 新收編公司自動進索引（主力/新切入、毛利率/資本支出/營收YoY tiles 一併帶入），
# 供應鏈/集團的 curated 成員不自動增刪，只重算計數與反查，updated_at 更新。
# auto tier = 自動歸類・未驗證（頁面明示），verified/core = 人工查證。

_ECO_GENERIC_TILES = {"純度區間／口徑", "跨產業版圖", "核心定位", "市場別", "追蹤重點", "產業定位"}


def _eco_pick_tiles(cp: dict) -> list:
    tiles = [t for t in (cp.get("tiles") or []) if isinstance(t, dict) and t.get("l")]
    keep = []
    for t in tiles:
        label = str(t["l"])
        if label in _ECO_GENERIC_TILES or label.endswith("純度"):
            continue
        keep.append({"l": label, "v": str(t.get("v", "")), "s": str(t.get("s", ""))})
    pri = [t for t in keep if any(k in t["l"] for k in ("毛利率", "YoY", "資本支出", "營收"))]
    rest = [t for t in keep if t not in pri]
    return (pri + rest)[:4]


def sync_ecosystems(jsons: dict) -> int:
    """重建 data/ecosystems.json 個股索引並內嵌回 ecosystems.html。回傳索引檔數，失敗回 0 不中斷主流程。"""
    eco_path = DATA_DIR / "ecosystems.json"
    html_path = ROOT_DIR / "ecosystems.html"
    if not eco_path.is_file() or not html_path.is_file():
        return 0
    try:
        load_ind_meta()
        eco = json.loads(eco_path.read_text(encoding="utf-8"))
        site = {}
        for ind_key, obj in jsons.items():
            for cp in obj.get("companies", []):
                code = str(cp.get("c", "")).strip()
                if code:
                    site.setdefault(code, []).append((ind_key, cp))
        upd_by_code = {}
        if LATEST_UPDATES_JSON.is_file():
            lu = json.loads(LATEST_UPDATES_JSON.read_text(encoding="utf-8"))
            for u in lu.get("updates", []):
                upd_by_code.setdefault(str(u.get("code", "")).strip(), []).append(u)
            for v in upd_by_code.values():
                v.sort(key=lambda x: (x.get("date") or "", x.get("synced_date") or ""), reverse=True)

        def _latest(code):
            ups = upd_by_code.get(code, [])
            if not ups:
                return 0, None
            u = ups[0]
            return len(ups), {"date": u.get("date", ""), "title": u.get("title", ""), "sent": u.get("sent", "")}

        index = {}
        # 站外關聯條目保留（集團/供應鏈成員但不在產業頁者），不因重建消失
        for code, rec in (eco.get("stock_index") or {}).items():
            if code not in site and isinstance(rec, dict):
                rec = dict(rec)
                rec["in_site"] = False
                rec["inds"] = []
                rec.setdefault("w", "")
                rec.setdefault("next", [])
                rec.setdefault("tiles", [])
                rec["chains"] = []
                rec["groups"] = []
                rec["updates_cnt"], rec["latest_update"] = _latest(code)
                index[code] = rec
        for code, entries in site.items():
            entries = sorted(entries, key=lambda x: float(x[1].get("p") or 0), reverse=True)
            primary = entries[0][1]
            inds = []
            for ind_key, cp in entries:
                meta = IND_META.get(ind_key, {"l": ind_key, "color": "#475569"})
                inds.append({"k": ind_key, "l": meta["l"], "color": meta["color"], "p": cp.get("p", 0)})
            cnt, latest = _latest(code)
            index[code] = {
                "c": code, "n": primary.get("n", code), "m": primary.get("m", ""),
                "in_site": True, "inds": inds,
                "d": primary.get("d", ""), "cu": primary.get("cu", ""),
                "w": primary.get("w", ""),
                "next": [str(x) for x in (primary.get("next") or [])][:3],
                "tiles": _eco_pick_tiles(primary),
                "updates_cnt": cnt, "latest_update": latest,
                "chains": [], "groups": [],
            }
        # 集團/供應鏈成員若不在索引（站外新成員），補 stub 條目避免卡片只顯示代號
        for g in eco.get("groups", []):
            for mb in g.get("members", []):
                code = str(mb.get("c", "")).strip()
                if code and code not in index:
                    cnt, latest = _latest(code)
                    index[code] = {"c": code, "n": mb.get("n", code), "m": "",
                                   "in_site": False, "inds": [], "d": mb.get("rel", ""), "cu": "",
                                   "w": "", "next": [], "tiles": [],
                                   "updates_cnt": cnt, "latest_update": latest,
                                   "chains": [], "groups": []}
        for ch in eco.get("supply_chains", []):
            core = verified = auto = 0
            for lay in ch.get("layers", []):
                for it in lay.get("items", []):
                    tier = it.get("tier", "auto")
                    if tier == "core":
                        core += 1
                    elif tier == "verified":
                        verified += 1
                    else:
                        auto += 1
                    rec = index.get(str(it.get("c", "")).strip())
                    if rec is not None and not any(x["id"] == ch["id"] for x in rec["chains"]):
                        rec["chains"].append({"id": ch["id"], "name": ch["name"],
                                               "color": ch["color"], "layer": lay["name"], "tier": tier})
            ch["core_count"], ch["verified_count"], ch["auto_count"] = core, verified, auto
            ch["total_count"] = core + verified + auto
        for g in eco.get("groups", []):
            g["count"] = len(g.get("members", []))
            for mb in g.get("members", []):
                rec = index.get(str(mb.get("c", "")).strip())
                if rec is not None and not any(x["id"] == g["id"] for x in rec["groups"]):
                    rec["groups"].append({"id": g["id"], "name": g["name"], "color": g["color"],
                                           "role": mb.get("role", "assoc"), "rel": mb.get("rel", "")})
        eco["stock_index"] = dict(sorted(index.items()))
        eco["updated_at"] = now_tw().strftime("%Y-%m-%d %H:%M")
        eco_path.write_text(json.dumps(eco, ensure_ascii=False, indent=1), encoding="utf-8")
        htxt = html_path.read_text(encoding="utf-8")
        pat = re.compile(r"(/\*ECOSYSTEMS_DATA_START\*/)(.*?)(/\*ECOSYSTEMS_DATA_END\*/)", re.DOTALL)
        if pat.search(htxt):
            htxt = pat.sub(lambda m: m.group(1) + json.dumps(eco, ensure_ascii=False) + m.group(3),
                           htxt, count=1)
            html_path.write_text(htxt, encoding="utf-8")
        return len(index)
    except Exception as e:
        print(f"  [警告] 圖譜同步失敗（不影響主流程）：{e}")
        return 0


def sync_index_html(jsons: dict, watchlist_obj: dict = None) -> int:
    """從全部產業 JSON 彙整所有個股 updates 與產業總覽，同步寫入 data/latest_updates.json 與 index.html。"""
    load_ind_meta()
    merged = {}
    for ind_key, obj in jsons.items():
        meta = IND_META.get(ind_key, {"l": ind_key, "color": "#475569"})
        for cp in obj.get("companies", []):
            code = str(cp.get("c", "")).strip()
            name = str(cp.get("n", "")).strip()
            purity = cp.get("p", 0)
            for u in cp.get("updates", []):
                dt = str(u.get("date", "")).strip()
                title = str(u.get("title", "")).strip()
                summary = str(u.get("summary", "")).strip()
                if not title or not summary:
                    continue
                dedup_id = f"{code}|{_norm_content(title)}|{_norm_content(summary)[:60]}"
                if dedup_id not in merged:
                    merged[dedup_id] = {
                        "code": code,
                        "name": name,
                        "date": dt,
                        "synced_date": str(u.get("synced_date") or dt).strip(),
                        "src": u.get("src", "市場／群組傳聞"),
                        "by": _clean_by(u.get("by", "")),
                        "sent": u.get("sent", "中性"),
                        "title": title,
                        "summary": summary,
                        "inds": [],
                    }
                else:
                    sd = str(u.get("synced_date") or dt).strip()
                    if sd > merged[dedup_id]["synced_date"]:
                        merged[dedup_id]["synced_date"] = sd
                if not any(x["k"] == ind_key for x in merged[dedup_id]["inds"]):
                    merged[dedup_id]["inds"].append({
                        "k": ind_key,
                        "l": meta["l"],
                        "color": meta["color"],
                        "p": purity,
                    })

    if watchlist_obj and isinstance(watchlist_obj.get("companies"), list):
        for cp in watchlist_obj["companies"]:
            code = str(cp.get("c", "")).strip()
            name = str(cp.get("n", "")).strip()
            for u in cp.get("updates", []):
                dt = str(u.get("date", "")).strip()
                title = str(u.get("title", "")).strip()
                summary = str(u.get("summary", "")).strip()
                if not title or not summary:
                    continue
                dedup_id = f"{code}|{_norm_content(title)}|{_norm_content(summary)[:60]}"
                if dedup_id not in merged:
                    merged[dedup_id] = {
                        "code": code,
                        "name": name,
                        "date": dt,
                        "synced_date": str(u.get("synced_date") or dt).strip(),
                        "src": u.get("src", "市場／群組傳聞"),
                        "by": _clean_by(u.get("by", "")),
                        "sent": u.get("sent", "中性"),
                        "title": title,
                        "summary": summary,
                        "inds": cp.get("xref", []) if cp.get("xref") else [],
                    }
                else:
                    sd = str(u.get("synced_date") or dt).strip()
                    if sd > merged[dedup_id]["synced_date"]:
                        merged[dedup_id]["synced_date"] = sd

    # 2026-12-29: 保留既有 latest_updates 筆（手機批次等不在產業 JSON 的資料），避免重建時消失
    if LATEST_UPDATES_JSON.is_file():
        try:
            _prev = json.loads(LATEST_UPDATES_JSON.read_text(encoding="utf-8"))
            for _u in _prev.get("updates", []):
                _code = str(_u.get("code", "")).strip()
                _title = str(_u.get("title", "")).strip()
                _summary = str(_u.get("summary", "")).strip()
                if not _title or not _summary:
                    continue
                _dedup_id = f"{_code}|{_norm_content(_title)}|{_norm_content(_summary)[:60]}"
                if _dedup_id not in merged:
                    merged[_dedup_id] = _clean_update_entry(_u)
        except Exception:
            pass

    feed = [_clean_update_entry(x) for x in merged.values() if not _is_new_category_announcement(x)]
    for item in feed:
        item["inds"].sort(key=lambda x: x["p"], reverse=True)
    feed.sort(key=lambda x: (x.get("synced_date") or x.get("date") or "", x.get("date") or "", x.get("code") or ""), reverse=True)
    # 2026-12-29 Wu: 最新資料全部保留，不截斷（原 feed[:200] 會丟掉舊筆）

    sync_ts = now_tw().strftime("%Y-%m-%d %H:%M")
    payload = {
        "last_sync": sync_ts,
        "count": len(feed),
        "updates": feed,
    }
    LATEST_UPDATES_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    idx_path = ROOT_DIR / "index.html"
    if idx_path.is_file():
        upgrade_source_badge_in_html(idx_path)
        upgrade_daily_grouped_ui_in_index(idx_path)
        htxt = idx_path.read_text(encoding="utf-8")
        pat_upd = re.compile(r"(/\*LATEST_UPDATES_START\*/)(.*?)(/\*LATEST_UPDATES_END\*/)", re.DOTALL)
        pat_ts = re.compile(r"(/\*LAST_SYNC_START\*/)(.*?)(/\*LAST_SYNC_END\*/)", re.DOTALL)
        if pat_upd.search(htxt):
            feed_json = json.dumps(feed, ensure_ascii=False)
            htxt = pat_upd.sub(lambda m: m.group(1) + feed_json + m.group(3), htxt, count=1)
        if pat_ts.search(htxt):
            ts_json = json.dumps(sync_ts, ensure_ascii=False)
            htxt = pat_ts.sub(lambda m: m.group(1) + ts_json + m.group(3), htxt, count=1)

        # 動態更新 index.html 內的 const INDUSTRIES 陣列與產業數量標題（支援新增生技醫療與自動生成新分類）
        ind_arr = _build_index_industries_array(jsons)
        n_ind = len(ind_arr)
        pat_inds = re.compile(r"(const INDUSTRIES = )(\[\{.*?\}\])(;)", re.DOTALL)
        if pat_inds.search(htxt) and ind_arr:
            inds_json = json.dumps(ind_arr, ensure_ascii=False)
            htxt = pat_inds.sub(lambda m: m.group(1) + inds_json + m.group(3), htxt, count=1)
        htxt = re.sub(r'(<b id="statInd">)\d+\s*大產業(</b>)', rf'\g<1>{n_ind} 大產業\g<2>', htxt)
        htxt = re.sub(r'(<h1>)\d+\s*大(?:科技)?產業 3D 結構與台股純度(</h1>)', rf'\g<1>{n_ind} 大產業 3D 結構與台股純度\g<2>', htxt)
        htxt = re.sub(r'(硬體結構與台股供應鏈｜)\d+\s*大產業獨立站', rf'\g<1>{n_ind} 大產業獨立站', htxt)
        htxt = re.sub(r'(<title>硬體結構與台股供應鏈｜)\d+\s*大(?:科技)?產業總覽與跨產業重疊矩陣(</title>)', rf'\g<1>{n_ind} 大產業總覽與跨產業重疊矩陣\g<2>', htxt)
        # Wu 2026-12-29：首頁 hero 介紹段（全面串聯…交叉佈局…）整段不要，同步時若舊版帶回來自動清除
        htxt = re.sub(r'\s*<p>全面串聯[^<]*</p>', '', htxt)
        # Wu 2026-12-29：法說下拉標題列要明顯（按鈕樣式在 head 的 .hero-calls > summary CSS），
        # 同步/每日更新若把 summary 寫回舊 inline style，自動正規化回按鈕版
        htxt = re.sub(r'<summary[^>]*>(🎙 法說會時間[^<]*?)\s*▾?</summary>',
                      r'<summary>\g<1><span class="calls-hint">點開看</span></summary>', htxt)
        # Wu 2026-12-29：今日更新資訊同法說下拉，預設收合的明顯按鈕；
        # 舊版結構若被帶回來，自動包回 details 並補共用按鈕 CSS
        if ".daily-details > summary" not in htxt:
            for _a, _b in [
                (".hero-calls > summary {", ".hero-calls > summary, .daily-details > summary {"),
                (".hero-calls > summary::-webkit-details-marker { display: none; }",
                 ".hero-calls > summary::-webkit-details-marker, .daily-details > summary::-webkit-details-marker { display: none; }"),
                (".hero-calls > summary:hover {", ".hero-calls > summary:hover, .daily-details > summary:hover {"),
                (".hero-calls > summary:active { transform: scale(0.99); }",
                 ".hero-calls > summary:active, .daily-details > summary:active { transform: scale(0.99); }"),
                (".hero-calls > summary::after {", ".hero-calls > summary::after, .daily-details > summary::after {"),
                (".hero-calls[open] > summary::after { transform: rotate(180deg); }",
                 ".hero-calls[open] > summary::after, .daily-details[open] > summary::after { transform: rotate(180deg); }"),
                (".hero-calls > summary .calls-hint {",
                 ".hero-calls > summary .calls-hint, .daily-details > summary .calls-hint {"),
            ]:
                htxt = htxt.replace(_a, _b, 1)
            htxt = htxt.replace(
                ".hero-calls > summary .calls-hint, .daily-details > summary .calls-hint {",
                ".daily-details[open] > summary { margin-bottom: 14px; }\n    .hero-calls > summary .calls-hint, .daily-details > summary .calls-hint {",
                1)
        if '<details class="daily-details">' not in htxt:
            htxt, _n = re.subn(
                r'(<section class="daily-section" id="dailySection">)\s*<div class="daily-head">\s*<div>\s*'
                r'<div class="daily-title-row">\s*<h2>今日更新資訊</h2>\s*'
                r'(<span class="daily-badge[^"]*" id="dailyBadge">[^<]*</span>)\s*</div>\s*(<p id="dailySubtitle">)',
                r'\g<1>\n      <details class="daily-details">\n'
                r'        <summary>📰 今日更新資訊\g<2><span class="calls-hint">點開看</span></summary>\n'
                r'      <div class="daily-head">\n        <div>\n          \g<3>',
                htxt, count=1)
            if _n:
                htxt = htxt.replace(
                    '      <div id="dailyBody"></div>\n    </section>',
                    '      <div id="dailyBody"></div>\n      </details>\n    </section>', 1)

        # Wu 2026-12-29：兩個下拉按鈕上下兩行同寬齊頭，舊版 CSS 若被帶回來自動補對齊區塊
        if "兩個下拉按鈕上下兩行同寬齊頭" not in htxt:
            htxt = htxt.replace(
                "    .daily-details[open] > summary { margin-bottom: 14px; }",
                "    .daily-details[open] > summary { margin-bottom: 14px; }\n"
                "    /* 兩個下拉按鈕上下兩行同寬齊頭（Wu 2026-12-29） */\n"
                "    .container > .hero { margin-bottom: 14px; }\n"
                "    .hero > div { flex: 1 1 100%; min-width: 0; }\n"
                "    .hero-calls { width: 100%; max-width: none !important; margin: 14px 0 0 !important; box-sizing: border-box; }\n"
                "    .hero-calls > summary, .daily-details > summary { box-sizing: border-box; min-height: 58px; }\n"
                "    section#dailySection.daily-section { background: transparent !important; border: none !important; box-shadow: none !important; padding: 0 !important; border-radius: 0 !important; overflow: visible !important; }\n"
                "    section#dailySection.daily-section::before { display: none !important; content: none !important; }\n"
                "    .daily-details { width: 100%; box-sizing: border-box; margin: 0; }\n"
                "    .daily-details > summary { margin: 0; }\n"
                "    .daily-details[open] > summary { margin: 0 0 14px; }\n"
                "    .daily-details[open] > .daily-head, .daily-details[open] > #dailyBody { background: var(--bg-surface); border-left: 1px solid var(--line-strong); border-right: 1px solid var(--line-strong); padding-left: 24px; padding-right: 24px; }\n"
                "    .daily-details[open] > .daily-head { border-top: 1px solid var(--line-strong); border-radius: 14px 14px 0 0; padding-top: 18px; margin-bottom: 0; }\n"
                "    .daily-details[open] > #dailyBody { border-bottom: 1px solid var(--line-strong); border-radius: 0 0 14px 14px; padding-top: 14px; padding-bottom: 20px; }",
                1)

        # Wu 2026-12-29 截圖確認：今日更新外層白框仍在——弱覆寫被後面的原 .daily-section 定義蓋掉，
        # 一律換成高權重 section#dailySection + !important，舊版帶回弱覆寫也自動修
        htxt = htxt.replace(
            "    .daily-section { background: transparent; border: none; box-shadow: none; padding: 0; border-radius: 0; overflow: visible; }\n"
            "    .daily-section::before { display: none; }",
            "    section#dailySection.daily-section { background: transparent !important; border: none !important; box-shadow: none !important; padding: 0 !important; border-radius: 0 !important; overflow: visible !important; }\n"
            "    section#dailySection.daily-section::before { display: none !important; content: none !important; }\n"
            "    .daily-details { width: 100%; box-sizing: border-box; margin: 0; }")
        if "section#dailySection.daily-section" not in htxt and ".daily-details > summary { margin: 0; }" in htxt:
            htxt = htxt.replace(
                "    .daily-details > summary { margin: 0; }",
                "    section#dailySection.daily-section { background: transparent !important; border: none !important; box-shadow: none !important; padding: 0 !important; border-radius: 0 !important; overflow: visible !important; }\n"
                "    section#dailySection.daily-section::before { display: none !important; content: none !important; }\n"
                "    .daily-details { width: 100%; box-sizing: border-box; margin: 0; }\n"
                "    .daily-details > summary { margin: 0; }", 1)

        # Wu 2026-12-29：跨產業重疊核心股矩陣欄位整欄不要（資料保留、只拿掉首頁顯示）
        htxt = re.sub(r'\n    <!-- 跨產業重疊核心股矩陣（預設縮合） -->.*?</section>\n', '\n', htxt, count=1, flags=re.DOTALL)
        if "矩陣欄位已移除" not in htxt:
            htxt = htxt.replace(
                "      const sec = document.getElementById('xrefSection');\n",
                "      const sec = document.getElementById('xrefSection');\n"
                "      if (!grid || !sec) return; // 矩陣欄位已移除（Wu 2026-12-29），資料保留不顯示\n", 1)
            htxt = htxt.replace(
                "    document.getElementById('xrefTabs').addEventListener('click', e => {",
                "    document.getElementById('xrefTabs')?.addEventListener('click', e => {", 1)

        # Wu 2026-12-30：「AI 最新數據研究」標籤（自選股不在庫內、AI 補齊研究卡
        # source=ai_researched）直接刪除不顯示；舊版或改名版被帶回都自動拿掉
        htxt = htxt.replace(
            '`<span class="wl-tag ai">AI 最新數據研究</span>`', "''")
        htxt = htxt.replace(
            "`<span class=\"wl-tag ai\">庫外・AI補齊研究卡${c.researched_at ? ' ' + esc(c.researched_at) : ''}</span>`",
            "''")

        # Wu 2026-12-30：首頁「純度說明與分級篩選」區塊用小字就好——
        # 標題/說明/篩選按鈕縮小、整體高度壓縮，內容不刪；舊版大字被帶回自動換小字版
        for _old, _new in [
            ('<section id="puritySection" style="margin:24px 0">',
             '<section id="puritySection" style="margin:14px 0">'),
            ('#puritySection .pur-box{border:1px solid var(--line-strong);border-radius:14px;padding:16px 18px;background:var(--bg-surface)}',
             '#puritySection .pur-box{border:1px solid var(--line-strong);border-radius:10px;padding:10px 14px;background:var(--bg-surface)}'),
            ('#puritySection h2{margin:0 0 8px}',
             '#puritySection h2{margin:0 0 4px;font-size:16px}'),
            ('#puritySection p{margin:6px 0;color:var(--ink-2)}',
             '#puritySection p{margin:3px 0;color:var(--ink-2);font-size:12.5px;line-height:1.55}\n        #puritySection .pur-tag{font-size:10px;padding:0 6px}'),
            ('#puritySection .pur-filter{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 4px}',
             '#puritySection .pur-filter{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 2px}'),
            ('#puritySection .pur-btn{min-height:40px;padding:8px 14px;border-radius:999px;border:1px solid var(--line-strong);background:transparent;color:inherit;cursor:pointer;font-size:15px}',
             '#puritySection .pur-btn{min-height:30px;padding:4px 10px;border-radius:999px;border:1px solid var(--line-strong);background:transparent;color:inherit;cursor:pointer;font-size:12.5px}'),
            ('<p id="purFilterNote" style="font-size:13px">',
             '<p id="purFilterNote" style="font-size:11.5px">'),
        ]:
            htxt = htxt.replace(_old, _new)

        # Wu 2026-12-30：首頁產業卡片太大、一畫面只有兩個——改緊湊版
        # （桌面一排 3-4 個、手機一排 1 個，資訊保留）；舊版被帶回自動補上
        if "ind-compact-20261230" not in htxt and "</head>" in htxt:
            htxt = htxt.replace("</head>", '<style id="ind-compact-20261230">\n/* Wu 2026-12-30：首頁產業卡片改緊湊，一畫面多看幾個產業，資訊保留 */\n#indGrid{grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}\n#indGrid .ind-card{padding:14px;border-radius:16px;gap:10px}\n#indGrid .card-top{gap:6px}\n#indGrid .ind-badge{font-size:11px;padding:2px 9px;gap:5px}\n#indGrid .count-pill{font-size:11px;padding:2px 8px}\n#indGrid .card-title{font-size:17px;margin:6px 0 4px;line-height:1.25}\n#indGrid .card-desc{font-size:12.5px;line-height:1.5;-webkit-line-clamp:2}\n#indGrid .kpi-mini{gap:6px}\n#indGrid .kpi-mini div{padding:6px 9px;border-radius:9px}\n#indGrid .kpi-mini small{font-size:10.5px}\n#indGrid .kpi-mini b{font-size:13.5px;margin-top:1px}\n#indGrid .chip-row{gap:4px}\n#indGrid .chip{font-size:11.5px;padding:2px 8px;gap:4px;min-height:0}\n#indGrid .card-foot{padding-top:8px}\n#indGrid .open-btn{font-size:12.5px;padding:5px 12px;min-height:0}\n@media (max-width:640px){\n  #indGrid{grid-template-columns:1fr;gap:10px}\n  #indGrid .ind-card{padding:12px;border-radius:14px}\n}\n</style>\n' + "</head>", 1)
        htxt = htxt.replace(
            '<div style="font-size:12px;font-weight:700;color:var(--ink-3);margin-bottom:6px;">高純度代表個股（點擊直達展開深度研究卡）</div>',
            '<div style="font-size:11px;font-weight:700;color:var(--ink-3);margin-bottom:4px;">高純度代表個股（點擊直達展開深度研究卡）</div>')
        htxt = htxt.replace(
            '<span style="font-size:12.5px;color:var(--ink-3);">${esc(ind.eyebrow)}</span>',
            '<span style="font-size:11.5px;color:var(--ink-3);">${esc(ind.eyebrow)}</span>')

        # Wu 2026-12-30：自選股只放本機，公開首頁不顯示（舊版被帶回自動拿掉）
        htxt = _strip_watchlist_from_index(htxt)
        idx_path.write_text(htxt, encoding="utf-8")

    # Wu 2026-12-30：供應鏈×集團圖譜納入每日更新，新收編公司自動進索引
    _eco_cnt = sync_ecosystems(jsons)
    if _eco_cnt:
        print(f"  [圖譜同步] ecosystems 索引 {_eco_cnt} 檔")
    return len(feed)


# ================= 自選股管理與 AI 連網深度研究 =================

_TWSE_MASTER_CACHE = None

class _IsinTableParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.td, self.r, self.rows, self.b = False, [], [], []

    def handle_starttag(self, t, a):
        if t == "tr":
            self.r = []
        elif t == "td":
            self.td, self.b = True, []

    def handle_endtag(self, t):
        if t == "td":
            self.td = False
            self.r.append("".join(self.b).strip())
        elif t == "tr" and self.r:
            self.rows.append(self.r)

    def handle_data(self, d):
        if self.td:
            self.b.append(d)


def lookup_twse_official(code: str) -> tuple[str, str]:
    """向證交所官方 ISIN 清冊查核上市／上櫃／興櫃正式簡稱與市場別（失敗時靜默退回空值）。"""
    global _TWSE_MASTER_CACHE
    if _TWSE_MASTER_CACHE is None:
        _TWSE_MASTER_CACHE = {}
        urls = {
            "上市": "https://isin.twse.com.tw/isin/C_public.jsp?strMode=2",
            "上櫃": "https://isin.twse.com.tw/isin/C_public.jsp?strMode=4",
            "興櫃": "https://isin.twse.com.tw/isin/C_public.jsp?strMode=5",
        }
        ctx = ssl._create_unverified_context()
        for mkt, u in urls.items():
            try:
                req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
                raw = urllib.request.urlopen(req, timeout=20, context=ctx).read().decode("cp950", errors="replace")
                p = _IsinTableParser()
                p.feed(raw)
                for r in p.rows:
                    if len(r) < 5:
                        continue
                    pts = re.split(r"[\u3000\s]+", r[0].strip(), maxsplit=1)
                    if len(pts) == 2 and re.fullmatch(r"\d{4,6}", pts[0]) and pts[0] not in _TWSE_MASTER_CACHE:
                        _TWSE_MASTER_CACHE[pts[0]] = (pts[1].strip(), mkt)
            except Exception:
                continue
    return _TWSE_MASTER_CACHE.get(code, ("", ""))


def _norm_company_name(name: str) -> str:
    s = re.sub(r"[\s\-*＊・\.()（）股份有限公司]+", "", str(name or "")).strip().lower()
    if s.endswith("科技") and len(s) >= 4:
        s = s[:-1]  # 例如「蔚華科技」→「蔚華科」
    return s


def lookup_twse_by_name(name: str) -> tuple[str, str, str]:
    """當文件或 AI 只抓到公司名稱（如 蔚華科／蔚華科技）卻漏填代號時，反查證交所官方清冊補回 (code, official_name, market)。"""
    raw = str(name or "").strip()
    if not raw:
        return ("", "", "")
    if _TWSE_MASTER_CACHE is None:
        lookup_twse_official("2330")
    if not _TWSE_MASTER_CACHE:
        return ("", "", "")
    for code, (off_name, mkt) in _TWSE_MASTER_CACHE.items():
        if off_name == raw:
            return (code, off_name, mkt)
    target = _norm_company_name(raw)
    if len(target) >= 2:
        for code, (off_name, mkt) in _TWSE_MASTER_CACHE.items():
            if _norm_company_name(off_name) == target:
                return (code, off_name, mkt)
    return ("", "", "")


def parse_watch_codes_from_args(raw_tokens: list[str]) -> list[str]:
    codes = []
    for tk in raw_tokens:
        for part in re.split(r"[\s,，、;；]+", str(tk or "").strip()):
            c = re.sub(r"\.(?:TW|TE)$", "", part.strip(), flags=re.I)
            if re.fullmatch(r"\d{4,6}", c) and c not in codes:
                codes.append(c)
    return codes


def load_watchlist_txt() -> list[str]:
    if not WATCHLIST_TXT.is_file():
        return []
    codes = []
    for line in read_text_auto(WATCHLIST_TXT).splitlines():
        s = line.split("#", 1)[0].strip()
        if not s:
            continue
        for c in parse_watch_codes_from_args([s]):
            if c not in codes:
                codes.append(c)
    return codes


def save_watchlist_txt(codes: list[str], name_map: dict = None):
    name_map = name_map or {}
    lines = [
        "# 我的自選股清單（一行一檔台股代號，# 開頭為註解）",
        "# 編輯存檔後，雙擊「新增自選股並研究.bat」或執行 python sync_line_updates.py --sync-watch 即可自動補齊最新研究卡",
        "",
    ]
    for c in codes:
        nm = name_map.get(c, "")
        lines.append(f"{c}  # {nm}" if nm else c)
    WATCHLIST_TXT.write_text("\n".join(lines) + "\n", encoding="utf-8")


def load_watchlist_json() -> dict:
    _src = WATCHLIST_JSON if WATCHLIST_JSON.is_file() else (DATA_DIR / "watchlist.json")
    if _src.is_file():
        try:
            obj = json.loads(_src.read_text(encoding="utf-8"))
            if isinstance(obj, dict) and isinstance(obj.get("companies"), list):
                return obj
        except Exception:
            pass
    return {"updated_at": "", "companies": []}


def _strip_watchlist_from_index(htxt: str) -> str:
    """Wu 2026-12-30：自選股只放本機，公開站不顯示。舊版區塊/資料被帶回時自動拿掉。"""
    htxt = re.sub(r'\s*<section class="wl-section" id="watchlistSection">.*?</section>\n', '\n', htxt, count=1, flags=re.DOTALL)
    htxt = htxt.replace('    <!-- 我的自選股追蹤 -->\n', '')
    htxt = re.sub(r'<!-- WL_OPTION1_JS_START -->.*?<!-- WL_OPTION1_JS_END -->\n', '', htxt, count=1, flags=re.DOTALL)
    htxt = re.sub(r'let WATCHLIST_DATA = /\*WATCHLIST_START\*/.*?/\*WATCHLIST_END\*/;',
                  'let WATCHLIST_DATA = []; // 自選股已改本機保存（Wu 2026-12-30），公開站不顯示', htxt, count=1, flags=re.DOTALL)
    htxt = re.sub(r'let WATCHLIST_UPDATED_AT = /\*WATCHLIST_TIME_START\*/.*?/\*WATCHLIST_TIME_END\*/;',
                  'let WATCHLIST_UPDATED_AT = "";', htxt, count=1, flags=re.DOTALL)
    htxt = re.sub(r'      try \{\n        const wRes = await fetch\(`\./data/watchlist\.json.*?\n      \} catch \(e\) \{\}\n', '', htxt, count=1, flags=re.DOTALL)
    if "if (!sec) return; // 自選股區塊已移除" not in htxt:
        htxt = htxt.replace(
            "    function renderWatchlist() {\n      const sec = document.getElementById('watchlistSection');",
            "    function renderWatchlist() {\n      const sec = document.getElementById('watchlistSection');\n      if (!sec) return; // 自選股區塊已移除（本機保存）", 1)
    for _el in ('wlAddBtn', 'wlInput', 'wlTabs', 'wlList'):
        htxt = htxt.replace(f"document.getElementById('{_el}').addEventListener",
                            f"document.getElementById('{_el}')?.addEventListener")
    return htxt


def save_watchlist_and_inject_index(wl_obj: dict):
    # Wu 2026-12-30：自選股只存本機 watchlist_local.json，不寫 data/watchlist.json、不注入公開首頁
    sync_ts = now_tw().strftime("%Y-%m-%d %H:%M")
    wl_obj["updated_at"] = sync_ts
    WATCHLIST_JSON.write_text(json.dumps(wl_obj, ensure_ascii=False, indent=2), encoding="utf-8")

    idx_path = ROOT_DIR / "index.html"
    if idx_path.is_file():
        htxt = _strip_watchlist_from_index(idx_path.read_text(encoding="utf-8"))
        repo_info = detect_github_repo_from_git()
        if repo_info:
            pat_repo = re.compile(r"(/\*GITHUB_REPO_START\*/)(.*?)(/\*GITHUB_REPO_END\*/)", re.DOTALL)
            if pat_repo.search(htxt):
                htxt = pat_repo.sub(lambda m: m.group(1) + json.dumps(repo_info, ensure_ascii=False) + m.group(3), htxt, count=1)
        idx_path.write_text(htxt, encoding="utf-8")


def build_watchlist_card_from_db(code: str, jsons: dict, existing_updates: list = None):
    """若該股已在 18 大產業 490 檔清單內，直接彙整其最完整研究卡與跨產業連結（零 API 費用）。"""
    matches = []
    for ind_key, obj in jsons.items():
        for cp in obj.get("companies", []):
            if str(cp.get("c", "")).strip() == code:
                matches.append((ind_key, cp))
    if not matches:
        return None

    matches.sort(key=lambda x: x[1].get("p", 0), reverse=True)
    top_ind, base = matches[0]
    meta_top = IND_META.get(top_ind, {"l": top_ind, "color": "#0052cc"})

    xref = []
    all_upd = {}
    for ind_key, cp in matches:
        m = IND_META.get(ind_key, {"l": ind_key, "color": "#475569"})
        xref.append({"k": ind_key, "l": m["l"], "color": m["color"], "p": cp.get("p", 0)})
        for u in cp.get("updates", []):
            k = make_dedup_key(u.get("date", ""), u.get("title", ""), u.get("by", ""))
            if k not in all_upd:
                all_upd[k] = dict(u)
    for u in (existing_updates or []):
        k = make_dedup_key(u.get("date", ""), u.get("title", ""), u.get("by", ""))
        if k not in all_upd:
            all_upd[k] = dict(u)
    merged_updates = sorted(all_upd.values(), key=lambda x: x.get("date", ""), reverse=True)[:MAX_UPDATES_PER_STOCK]

    return {
        "c": code,
        "n": base.get("n", code),
        "m": base.get("m", "台股"),
        "theme": meta_top["l"],
        "p": base.get("p", 0),
        "per": base.get("per", ""),
        "d": base.get("d", ""),
        "cu": base.get("cu", ""),
        "moat": base.get("moat", ""),
        "cap": base.get("cap", ""),
        "tiles": base.get("tiles", []),
        "w": base.get("w", ""),
        "mix": base.get("mix", []),
        "next": _as_str_list(base.get("next")),
        "risk": _as_str_list(base.get("risk")),
        "xref": xref,
        "updates": merged_updates,
        "source": "in_db",
    }



# Wu 2026-12-30 產業內容規則：每家公司主力發展或新切入發展要特別寫清楚，
# 並寫毛利率、資本支出、營收 YoY；新切入業務/新客戶等變化特別標明。
# 有資料才寫、數字標來源期間、未揭露不編造。每日更新與同步生成內容都照此。
CONTENT_RULE = (
    "產業內容規則（Wu 2026-12-30）：每家公司必須特別寫清楚主力發展或新切入的發展，"
    "並盡量寫明毛利率、資本支出、營收 YoY（標明期間與來源，如 2026前三季毛利率、2026/11營收YoY）；"
    "新切入的業務、新客戶、擴產投產、併購或合作等有變化的事項要特別標明為變化；"
    "有資料才寫，未揭露不編造、不估算，禁止用「追蹤法說會與每月營收變化」等套話充數。"
)

WATCHLIST_RESEARCH_SYSTEM = """你是專業台股產業與基本面研究分析師，負責為使用者加入自選股的新標的，透過即時網路搜尋取得截至今日最新的財報、月營收、法說會與產業地位，產出與 tech-map 18 大產業完全相同規格的結構化研究卡。

嚴格規則：
1. 全面使用「繁體中文」，絕對不可出現簡體字。
2. 優先引用最新一季財報、最新法說會與近期月營收／產能／客戶等真實公開資訊，嚴禁憑空捏造不存在的客戶或數據。
3. 必須輸出嚴格合法的單一 JSON 物件，欄位名稱與型別必須完全符合指定格式，不可多加註解或非 JSON 文字。
4. 產業內容規則：每家公司特別寫清楚主力發展或新切入的發展，並寫毛利率、資本支出、營收YoY（標期間來源）；新切入業務/新客戶等變化特別標明；有資料才寫，未揭露不編造，禁止套話。"""

WATCHLIST_CARD_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "n": {"type": "STRING", "description": "台股官方簡稱"},
        "m": {"type": "STRING", "description": "市場別：上市、上櫃或興櫃"},
        "theme": {"type": "STRING", "description": "4～10字所屬核心產業／題材分類"},
        "p": {"type": "NUMBER", "description": "核心主營業務占合併營收百分比（0～100）"},
        "per": {"type": "STRING", "description": "數據口徑與最新基準期"},
        "d": {"type": "STRING", "description": "關鍵產品與技術規格（40～100字）"},
        "cu": {"type": "STRING", "description": "核心客戶群或主要終端市場（20～70字）"},
        "moat": {"type": "STRING", "description": "核心技術護城河與產業競爭優勢（40～110字）"},
        "cap": {"type": "STRING", "description": "全球產能與製造基地佈局（30～100字）"},
        "tiles": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "l": {"type": "STRING"},
                    "v": {"type": "STRING"},
                    "s": {"type": "STRING"},
                },
                "required": ["l", "v", "s"],
            },
        },
        "w": {"type": "STRING", "description": "深度摘要（70～160字）：主力/新切入發展＋毛利率、資本支出、營收YoY（標期間），變化特別標明，未揭露不編"},
        "mix": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "label": {"type": "STRING"},
                    "pct": {"type": "NUMBER"},
                },
                "required": ["label", "pct"],
            },
        },
        "next": {"type": "ARRAY", "items": {"type": "STRING"}},
        "risk": {"type": "ARRAY", "items": {"type": "STRING"}},
        "assigned_industry": {"type": "STRING", "description": "若符合現有產業清單，填其英文代碼（如 ai, bio, ev）；若皆不適合則填 NEW"},
        "new_industry_key": {"type": "STRING", "description": "僅當 assigned_industry 為 NEW 時填寫 2～6 碼小寫英文代碼（如 ship, fin, aero, stl, chem, food, ret）"},
        "new_industry_label": {"type": "STRING", "description": "僅當 assigned_industry 為 NEW 時填寫 4～8 字繁中產業名稱（如 航運海運、金融金控、觀光餐飲）"},
        "new_industry_eyebrow": {"type": "STRING", "description": "新產業簡短副標（如 2026–2028 全球運價與船隊週期）"},
        "new_industry_title": {"type": "STRING", "description": "新產業主標題（如 航運海運：遠洋貨櫃、散裝與航空物流）"},
        "new_industry_desc": {"type": "STRING", "description": "新產業 40～90 字繁中簡介"},
        "group_key": {"type": "STRING", "description": "該股在所屬產業中的次族群英文代碼（如 drug, cell, core）"},
        "group_label": {"type": "STRING", "description": "該股次族群 4～8 字繁中名稱"},
    },
    "required": ["n", "m", "theme", "p", "per", "d", "cu", "moat", "cap", "tiles", "w", "mix", "next", "risk"],
}


def _extract_first_json_object(raw_text: str) -> dict:
    s = (raw_text or "").strip()
    m_fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", s, re.DOTALL)
    if m_fence:
        return json.loads(m_fence.group(1))
    start = s.find("{")
    if start == -1:
        raise ValueError("回傳內容未包含 JSON 物件")
    depth, in_str, esc_next = 0, False, False
    for idx in range(start, len(s)):
        ch = s[idx]
        if esc_next:
            esc_next = False
            continue
        if ch == "\\" and in_str:
            esc_next = True
            continue
        if ch == '"':
            in_str = not in_str
        elif not in_str:
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return json.loads(s[start : idx + 1])
    raise ValueError("JSON 括號未閉合")


def _normalize_researched_card(code: str, raw: dict, official_name: str, official_mkt: str, today_str: str, existing_updates: list = None) -> dict:
    mix_norm = []
    for item in (raw.get("mix") or []):
        if isinstance(item, dict) and item.get("label"):
            val = round(float(item.get("pct", 0)), 1)
            mix_norm.append([str(item["label"]).strip(), int(val) if val == int(val) else val])
        elif isinstance(item, (list, tuple)) and len(item) >= 2:
            val = round(float(item[1]), 1)
            mix_norm.append([str(item[0]).strip(), int(val) if val == int(val) else val])
    if not mix_norm:
        mix_norm = [["主要本業", 100]]

    tiles_norm = []
    for tl in (raw.get("tiles") or [])[:4]:
        if isinstance(tl, dict):
            tiles_norm.append({
                "l": str(tl.get("l", "")).strip(),
                "v": str(tl.get("v", "")).strip(),
                "s": str(tl.get("s", "")).strip(),
            })

    p_val = raw.get("p", 0)
    try:
        p_val = round(float(p_val), 1)
        if p_val == int(p_val):
            p_val = int(p_val)
    except Exception:
        p_val = 0

    return {
        "c": code,
        "n": official_name or str(raw.get("n") or code).strip(),
        "m": official_mkt or str(raw.get("m") or "上市").strip(),
        "theme": str(raw.get("theme") or "自選追蹤").strip(),
        "p": p_val,
        "per": str(raw.get("per") or f"{today_str} AI 最新公開資料彙整").strip(),
        "d": str(raw.get("d") or "").strip(),
        "cu": str(raw.get("cu") or "").strip(),
        "moat": str(raw.get("moat") or "").strip(),
        "cap": str(raw.get("cap") or "").strip(),
        "tiles": tiles_norm,
        "w": str(raw.get("w") or "").strip(),
        "mix": mix_norm,
        "next": _as_str_list(raw.get("next")),
        "risk": _as_str_list(raw.get("risk")),
        "xref": [],
        "updates": list(existing_updates or []),
        "source": "ai_researched",
        "researched_at": today_str,
        "_classify": {
            "assigned_industry": str(raw.get("assigned_industry") or "").strip().lower(),
            "new_industry_key": str(raw.get("new_industry_key") or "").strip().lower(),
            "new_industry_label": str(raw.get("new_industry_label") or "").strip(),
            "new_industry_eyebrow": str(raw.get("new_industry_eyebrow") or "").strip(),
            "new_industry_title": str(raw.get("new_industry_title") or "").strip(),
            "new_industry_desc": str(raw.get("new_industry_desc") or "").strip(),
            "group_key": str(raw.get("group_key") or "core").strip().lower(),
            "group_label": str(raw.get("group_label") or "核心受惠股").strip(),
        },
    }


def _http_get_text(url: str, timeout: int = 12, encoding: str = "utf-8") -> str:
    ctx = ssl._create_unverified_context()
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept-Language": "zh-TW,zh;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.read().decode(encoding, errors="replace")


def fetch_free_live_stock_context(code: str, official_name: str, official_mkt: str) -> str:
    """完全免費、免 API Key：向證交所／櫃買中心公開 API 與 Google 新聞 RSS 抓最新月營收與法說新聞。
    2026-12-29 加速2：月營收／基本資料／新聞三路平行抓取（原本逐路串行、每路逾時 12 秒）。"""

    def _revenue_section():
        if official_mkt == "上櫃":
            rev_urls = [("上櫃", "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O")]
        elif official_mkt == "上市":
            rev_urls = [("上市", "https://openapi.twse.com.tw/v1/opendata/t187ap05_L")]
        else:
            rev_urls = [
                ("上市", "https://openapi.twse.com.tw/v1/opendata/t187ap05_L"),
                ("上櫃", "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O"),
            ]
        for mkt_lbl, url in rev_urls:
            try:
                data = json.loads(_http_get_text(url, timeout=8))
                if isinstance(data, list):
                    for row in data:
                        row_code = str(row.get("公司代號") or row.get("SecuritiesCompanyCode") or "").strip()
                        if row_code == code:
                            ym = row.get("資料年月") or row.get("Date") or ""
                            rev_cur = row.get("營業收入-當月營收") or row.get("MonthlyRevenue") or ""
                            yoy = row.get("營業收入-去年同月增減(%)") or row.get("YoY") or ""
                            mom = row.get("營業收入-上月比較增減(%)") or row.get("MoM") or ""
                            cum_rev = row.get("累計營業收入-當月累計營收") or ""
                            cum_yoy = row.get("累計營業收入-前期比較增減(%)") or ""
                            ind_cat = row.get("產業別") or ""
                            note = row.get("備註") or ""
                            out = [
                                f"【證交所／櫃買官方最新月營收（{mkt_lbl}）】",
                                f"- 資料年月：{ym}｜產業別：{ind_cat}",
                                f"- 當月營收（千元）：{rev_cur}｜月增：{mom}%｜年增：{yoy}%",
                                f"- 累計營收（千元）：{cum_rev}｜累計年增：{cum_yoy}%",
                            ]
                            if note and note != "-":
                                out.append(f"- 官方營收變動說明：{note}")
                            return "\n".join(out)
            except Exception:
                continue
        return ""

    def _info_section():
        if official_mkt == "上櫃":
            info_urls = ["https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O"]
        elif official_mkt == "上市":
            info_urls = ["https://openapi.twse.com.tw/v1/opendata/t187ap03_L"]
        else:
            info_urls = [
                "https://openapi.twse.com.tw/v1/opendata/t187ap03_L",
                "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O",
            ]
        for url in info_urls:
            try:
                data = json.loads(_http_get_text(url, timeout=8))
                if isinstance(data, list):
                    for row in data:
                        row_code = str(row.get("公司代號") or row.get("SecuritiesCompanyCode") or "").strip()
                        if row_code == code:
                            cname = row.get("公司名稱") or ""
                            biz = row.get("主要經營業務") or ""
                            cap = row.get("實收資本額") or ""
                            addr = row.get("住址") or ""
                            return (
                                f"【官方公司基本資料】\n- 全稱：{cname}｜實收資本額：{cap}\n- 地址：{addr}"
                                + (f"\n- 主要業務：{biz}" if biz else "")
                            )
            except Exception:
                continue
        return ""

    def _news_section():
        clean_name = re.sub(r"[\*\-創]+$", "", official_name or "").strip()
        queries = [f"{code} {clean_name} 法說 營收 產品", f"{code} {clean_name}"] if clean_name else [f"{code} 台股"]
        seen_titles = set()
        news_items = []
        for q in queries:
            if len(news_items) >= 14:
                break
            try:
                rss_url = (
                    "https://news.google.com/rss/search?q="
                    + urllib.parse.quote(q)
                    + "&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
                )
                xml_raw = _http_get_text(rss_url, timeout=8)
                root = ET.fromstring(xml_raw)
                for item in root.iter("item"):
                    title = (item.findtext("title") or "").strip()
                    pub = (item.findtext("pubDate") or "").strip()
                    if not title or title in seen_titles:
                        continue
                    seen_titles.add(title)
                    news_items.append(f"- [{pub[:16]}] {title}")
                    if len(news_items) >= 14:
                        break
            except Exception:
                continue
        if news_items:
            return "【最新台灣財經新聞與法說動態（Google News 即時擷取）】\n" + "\n".join(news_items)
        return ""

    with ThreadPoolExecutor(max_workers=3) as ex:
        sections = [s for s in ex.map(lambda fn: fn(), [_revenue_section, _info_section, _news_section]) if s]
    return "\n\n".join(sections)



def research_stock_with_gemini(client, model_name: str, code: str, official_name: str, official_mkt: str,
                               today_str: str, existing_updates: list = None,
                               extra_context: str = "", available_industries_text: str = "") -> dict:
    """結合免費官方公開數據＋即時新聞 RSS 與 Gemini API 結構化輸出，為清單外自選股建立完整 3 欄研究卡（100% 相容免費方案）。"""
    from google.genai import types

    hint = f"{code} {official_name}（{official_mkt}）" if official_name else f"台股代號 {code}"
    live_ctx = fetch_free_live_stock_context(code, official_name, official_mkt)
    if live_ctx:
        print(f"    已透過免費公開來源抓到即時基本面／新聞資料（{len(live_ctx):,} 字），交由 Gemini 深度整理...")
    else:
        print("    （公開即時新聞無回傳，將以 Gemini 模型知識整理最新基本面）")

    extra_block = f"\n【剛收到的最新研究報告／群組情報素材（務必吸收整合）】\n{extra_context}\n" if extra_context else ""
    ind_block = ""
    if available_industries_text:
        ind_block = (
            "\n【請同時判定產業歸屬】\n"
            "以下是網站現有的產業分類清單：\n"
            f"{available_industries_text}\n"
            "- 若該公司明確屬於上述任一現有產業（例如生技新藥/醫材→bio、AI/伺服器→ai、電動車→ev 等），請在 assigned_industry 填入對應英文代碼（如 bio），並填寫該產業內合適的 group_key / group_label。\n"
            "- 若該公司屬於完全不同的產業（如航運、金融、鋼鐵、食品、零售、觀光、營建、塑化、紡織等），請將 assigned_industry 填為 \"NEW\"，並提供 new_industry_key（2～6 碼小寫英文如 ship / fin / stl / food / ret / prop）、new_industry_label（4～8 字繁中產業名）、new_industry_eyebrow、new_industry_title、new_industry_desc 與 group_key / group_label。\n"
        )

    prompt = f"""今日日期：{today_str}
研究標的：{hint}

以下是剛剛從台灣證交所／櫃買中心公開資料與台灣財經新聞即時抓到的最新素材：
{live_ctx or '（無額外即時素材，請依據公開財報與產業資料整理）'}

請結合以上最新素材與你的台股產業分析能力，為「{hint}」產出與 tech-map 18 大產業完全相同規格的繁體中文研究卡（嚴禁簡體字，嚴禁捏造未公開數字）：
- n: 官方簡稱（優先用 {official_name or '公司簡稱'}）
- m: 市場別（{official_mkt or '上市／上櫃／興櫃'}）
- theme: 4～10 字所屬核心產業分類（例如 細胞治療生技、貨櫃海運、特用化學）
- p: 核心主營業務占合併營收百分比（數字 0～100；生技研發期公司可填核心研發產品線占比如 90 或 100）
- per: 最新數據基準期與口徑說明（例如「{today_str} 最新月營收與法說會重點核對」）
- d: 主力發展與關鍵產品、主力藥品／技術規格（40～100 字），新切入業務特別標明
- cu: 核心客戶群、合作夥伴或主要目標市場（20～70 字）
- moat: 核心技術護城河與競爭優勢（40～110 字）
- cap: 產能、GMP 廠區或全球營運基地佈局（30～100 字）
- tiles: 剛好 4 格核心量化指標卡片，優先放毛利率（標期間）、營收YoY（標月份與累計）、資本支出／擴產（有揭露才放，未揭露不編）與 EPS／產能亮點
- w: 最新法說／財報與營運現況深度摘要（70～160 字），開頭寫主力發展或新切入發展，並含毛利率、資本支出、營收YoY（標期間來源），變化特別標明
- mix: 合併營收或核心產品線結構（2～4 項，加總約 100%）
- next: 3 條，第一條以「主力發展：」開頭寫清主力/新切入發展，其餘寫新客戶/擴產投產等變化與 2027–2028 里程碑；禁止套話
- risk: 2～3 條潛在風險與檢驗點

{extra_block}{ind_block}"""

    # 免費方案呼叫 Gemini 內建 google_search Grounding 會立即回傳 429 RESOURCE_EXHAUSTED，
    # 故預設改用上方免費官方 API ＋ Google News RSS 即時資料搭配結構化 JSON 輸出（100% 免費可用）。
    # 若已啟用付費帳單並設定 GEMINI_USE_SEARCH_GROUNDING=true，才會優先嘗試 Grounding，遇 429 亦會自動降級。
    use_search = os.environ.get("GEMINI_USE_SEARCH_GROUNDING", "").strip().lower() in ("1", "true", "yes")
    candidate_models = _candidate_models(model_name, quality_first=True)  # 研究卡品質優先，壅塞才降級

    last_err = None
    for m_idx, cur_model in enumerate(candidate_models):
        retry_waits = [2, 0]  # 加速：壅塞立即切模型，不在同一模型久等
        for attempt, wait_sec in enumerate(retry_waits, 1):
            try:
                if use_search:
                    cfg = types.GenerateContentConfig(
                        system_instruction=WATCHLIST_RESEARCH_SYSTEM,
                        temperature=0.2,
                        tools=[types.Tool(google_search=types.GoogleSearch())],
                    )
                else:
                    cfg = types.GenerateContentConfig(
                        system_instruction=WATCHLIST_RESEARCH_SYSTEM,
                        temperature=0.2,
                        response_mime_type="application/json",
                        response_schema=WATCHLIST_CARD_SCHEMA,
                    )
                _api_gate()
                resp = client.models.generate_content(
                    model=cur_model,
                    contents=prompt,
                    config=cfg,
                )
                parsed = _extract_first_json_object(resp.text or "")
                return _normalize_researched_card(code, parsed, official_name, official_mkt, today_str, existing_updates)
            except Exception as e:
                last_err = e
                err_s = str(e).lower()
                if use_search and ("429" in err_s or "resource_exhausted" in err_s or "tool" in err_s or "google_search" in err_s or "invalid_argument" in err_s):
                    print("    [提示] Google Search Grounding 需付費額度或受限，自動切換為「免費即時新聞＋結構化 JSON 模式」...")
                    use_search = False
                    continue
                if "404" in err_s or "not_found" in err_s or "429" in err_s or "resource_exhausted" in err_s:
                    print(f"    [切換備援] 模型 {cur_model} 額度受限或不可用，改試下一個模型...")
                    break
                if "503" in err_s or "unavailable" in err_s or "overloaded" in err_s or "high demand" in err_s:
                    print(f"    [切換備援] 模型 {cur_model} 壅塞（503），不等待直接改試下一個模型...")
                    break
                if wait_sec > 0:
                    print(f"    [重試 {attempt}/{len(retry_waits)}] 模型 {cur_model} 暫時異常：{e}，{wait_sec} 秒後重試...")
                    time.sleep(wait_sec)

    raise RuntimeError(f"AI 研究自選股 {code} 失敗：{last_err}")


def sync_watchlist_pipeline(jsons: dict, today_str: str, add_codes: list[str] = None,
                            remove_codes: list[str] = None, force_refresh: bool = False,
                            client=None, model_name: str = "") -> tuple[dict, bool]:
    """同步 my_watchlist.txt、data/watchlist.json 與 index.html 自選股看板。"""
    wl_obj = load_watchlist_json()
    existing_map = {str(cp.get("c", "")).strip(): cp for cp in wl_obj.get("companies", []) if cp.get("c")}

    ordered_codes = load_watchlist_txt()
    for c in existing_map.keys():
        if c not in ordered_codes:
            ordered_codes.append(c)

    changed = False
    for c in (add_codes or []):
        if c not in ordered_codes:
            ordered_codes.append(c)
            changed = True

    rm_set = set(remove_codes or [])
    if rm_set:
        before = len(ordered_codes)
        ordered_codes = [c for c in ordered_codes if c not in rm_set]
        if len(ordered_codes) != before:
            changed = True

    new_companies = []
    name_map = {}

    for code in ordered_codes:
        old_cp = existing_map.get(code)
        old_updates = old_cp.get("updates", []) if old_cp else []

        db_card = build_watchlist_card_from_db(code, jsons, existing_updates=old_updates)
        if db_card is not None:
            if old_cp != db_card:
                changed = True
            new_companies.append(db_card)
            name_map[code] = db_card["n"]
            if old_cp is None:
                print(f"  [自選庫內連動] {code} {db_card['n']}（直接帶入 {db_card['theme']} 完整研究卡，免耗 API）")
            continue

        if old_cp is not None and not force_refresh:
            new_companies.append(old_cp)
            name_map[code] = old_cp.get("n", "")
            continue

        if client is None:
            print(f"  [略過] {code} 尚未有研究資料，需設定 GEMINI_API_KEY 後執行 AI 自動研究。")
            continue

        off_name, off_mkt = lookup_twse_official(code)
        label_txt = f"{code} {off_name} ({off_mkt})" if off_name else code
        print(f"  [AI 連網研究] 正在為自選股 {label_txt} 蒐集截至 {today_str} 的最新財報、法說與產業資料...")
        card = research_stock_with_gemini(client, model_name, code, off_name, off_mkt, today_str, existing_updates=old_updates)
        card.pop("_classify", None)
        new_companies.append(card)
        name_map[code] = card["n"]
        changed = True
        print(f"    -> 完成！{card['c']} {card['n']}（{card['theme']}｜核心占比 {card['p']}%）")

    wl_obj["companies"] = new_companies
    if changed or (add_codes or remove_codes or force_refresh):
        save_watchlist_txt(ordered_codes, name_map)
        save_watchlist_and_inject_index(wl_obj)
    return wl_obj, changed




# ================= LINE 文本清洗與智慧分段 =================

LINE_NOISE_PATTERNS = [
    re.compile(r"^\[?(貼圖|照片|圖片|影片|語音訊息|檔案|相簿|聯絡資訊|位置資訊|禮物|Sticker|Photo|Video|Voice message|File)\]?$", re.I),
    re.compile(r"已收回訊息|已加入聊天|已退出聊天|邀請.+加入|已將.+設為公告|通話時間|未接來電|開始群組通話"),
    re.compile(r"^[\s\+\-\!\?\.\,\~\。\，\！\？\^\_\*\(\)\[\]👍👌🙏❤️🔥🚀💪😂🤣😭😍👏✅❌]+$"),
    re.compile(r"^(早安|午安|晚安|收到|感謝|謝謝|謝謝分享|感謝分享|讚|讚啦|推|推推|辛苦了|加油|了解|知道了|ok|okay|thx|thanks|good|\+1|哈哈+|笑死|真的嗎|太強了|好猛)$", re.I),
]
LINE_DATE_RE = re.compile(r"^(?:20\d{2}[/\-.]\d{1,2}[/\-.]\d{1,2}|\d{4}年\d{1,2}月\d{1,2}日)")
LINE_DATE_HEADER_RE = re.compile(
    r"^(?:(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})|(20\d{2})年(\d{1,2})月(\d{1,2})日)"
    r"(?:\s*(?:[\(（][^\)）]{1,10}[\)）]|星期[一二三四五六日天]|週[一二三四五六日天]|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*))?\s*$",
    re.I,
)


def parse_line_date_header(line: str):
    """僅辨識 LINE 聊天匯出檔獨立日期標頭行（如 2026/12/17（四）、2026.12.17 星期四），回傳 YYYY-MM-DD 或 None。"""
    s = line.strip()
    if not s or len(s) > 36:
        return None
    m = LINE_DATE_HEADER_RE.match(s)
    if not m:
        return None
    y = int(m.group(1) or m.group(4))
    mo = int(m.group(2) or m.group(5))
    d = int(m.group(3) or m.group(6))
    try:
        return datetime(y, mo, d).strftime("%Y-%m-%d")
    except ValueError:
        return None


def filter_line_recent_days(raw: str, days: int, today_str: str) -> tuple[str, dict]:
    """若文本為含日期標頭的 LINE 聊天匯出檔，自動僅保留近 N 天對話，避免數百萬字歷史紀錄耗時與耗盡免費額度。"""
    if not days or days <= 0:
        return raw, {"filtered": False, "reason": "all"}

    lines = raw.splitlines()
    date_headers = []
    for idx, line in enumerate(lines):
        dt = parse_line_date_header(line)
        if dt:
            date_headers.append((idx, dt))

    # 非 LINE 聊天紀錄（無日期標頭或僅有一筆以下日期）直接保留全文，不誤刪券商筆記
    distinct_dates = sorted({dt for _, dt in date_headers})
    if len(distinct_dates) < 2:
        return raw, {"filtered": False, "reason": "not_line_chat", "dates": distinct_dates}

    today_dt = datetime.strptime(today_str, "%Y-%m-%d")
    cutoff_str = (today_dt - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    latest_in_file = distinct_dates[-1]

    kept = []
    keep_cur = False
    kept_dates = set()
    for line in lines:
        dt = parse_line_date_header(line)
        if dt is not None:
            keep_cur = dt >= cutoff_str
            if keep_cur:
                kept_dates.add(dt)
                kept.append(line)
            continue
        if keep_cur:
            kept.append(line)

    return "\n".join(kept), {
        "filtered": True,
        "days": days,
        "cutoff": cutoff_str,
        "earliest_in_file": distinct_dates[0],
        "latest_in_file": latest_in_file,
        "total_days_in_file": len(distinct_dates),
        "kept_days": len(kept_dates),
    }


def read_text_auto(path: Path) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp950", "big5"):
        try:
            return path.read_text(encoding=enc)
        except UnicodeDecodeError:
            continue
    return path.read_text(encoding="utf-8", errors="replace")

# ================= Office 文件零套件解析（.xlsx / .docx / .pptx） =================

def _local_tag(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _excel_col_to_idx(ref: str) -> int:
    m = re.match(r"([A-Za-z]+)", ref or "")
    if not m:
        return 0
    idx = 0
    for ch in m.group(1).upper():
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def _fmt_excel_number(raw_val: str) -> str:
    try:
        num = float(raw_val)
    except (ValueError, TypeError):
        return str(raw_val or "").strip()
    if abs(num - round(num)) < 1e-9 and abs(num) < 1e12:
        return str(int(round(num)))
    return f"{num:.4f}".rstrip("0").rstrip(".")


def _excel_serial_to_date(raw_val: str) -> str:
    try:
        serial = float(raw_val)
        if 1 <= serial <= 2958465:
            dt = datetime(1899, 12, 30) + timedelta(days=int(serial))
            return dt.strftime("%Y-%m-%d")
    except Exception:
        pass
    return _fmt_excel_number(raw_val)


def _get_xlsx_date_style_indices(zf: zipfile.ZipFile) -> set[int]:
    """從 xl/styles.xml 辨識日期格式儲存格樣式索引，自動將 Excel 序列數字轉回 YYYY-MM-DD。"""
    date_styles = set()
    if "xl/styles.xml" not in zf.namelist():
        return date_styles
    try:
        root = ET.fromstring(zf.read("xl/styles.xml"))
    except Exception:
        return date_styles

    builtin_date_ids = set(range(14, 23)) | {27, 28, 29, 30, 31, 36, 45, 46, 47, 50, 51, 52, 53, 54, 57, 58}
    custom_date_ids = set()
    for el in root.iter():
        if _local_tag(el.tag) == "numFmt":
            try:
                nid = int(el.attrib.get("numFmtId", "-1"))
            except ValueError:
                continue
            fmt = re.sub(r'"[^"]*"|\[[^\]]*\]', "", el.attrib.get("formatCode", "")).lower()
            if any(tok in fmt for tok in ("yy", "mm", "dd", "年", "月", "日")) and "#" not in fmt and "0.0" not in fmt:
                custom_date_ids.add(nid)

    all_date_ids = builtin_date_ids | custom_date_ids
    for el in root.iter():
        if _local_tag(el.tag) == "cellXfs":
            xf_idx = 0
            for child in el:
                if _local_tag(child.tag) == "xf":
                    try:
                        nid = int(child.attrib.get("numFmtId", "0"))
                    except ValueError:
                        nid = 0
                    if nid in all_date_ids:
                        date_styles.add(xf_idx)
                    xf_idx += 1
            break
    return date_styles


def read_xlsx_text(path: Path) -> str:
    """純標準函式庫讀取 .xlsx / .xlsm 各工作表（支援公式快取值、日期、中文共享字串與對齊欄位）。"""
    with zipfile.ZipFile(path, "r") as zf:
        names = set(zf.namelist())
        shared_strings = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root:
                if _local_tag(si.tag) == "si":
                    parts = [t.text or "" for t in si.iter() if _local_tag(t.tag) == "t"]
                    shared_strings.append("".join(parts))

        date_styles = _get_xlsx_date_style_indices(zf)

        rels = {}
        if "xl/_rels/workbook.xml.rels" in names:
            r_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
            for rel in r_root:
                if _local_tag(rel.tag) == "Relationship":
                    rid = rel.attrib.get("Id", "")
                    tgt = rel.attrib.get("Target", "").lstrip("/")
                    if not tgt.startswith("xl/"):
                        tgt = "xl/" + tgt
                    rels[rid] = tgt

        sheets = []
        if "xl/workbook.xml" in names:
            wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
            for el in wb_root.iter():
                if _local_tag(el.tag) == "sheet":
                    sname = el.attrib.get("name", "Sheet")
                    rid = ""
                    for k, v in el.attrib.items():
                        if k.endswith("}id") or k == "id":
                            rid = v
                            break
                    target = rels.get(rid)
                    if target and target in names:
                        sheets.append((sname, target))
        if not sheets:
            for nm in sorted(n for n in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)):
                sheets.append((Path(nm).stem, nm))

        out_blocks = []
        for sname, spath in sheets:
            s_root = ET.fromstring(zf.read(spath))
            rows_text = []
            truncated = False
            for el in s_root.iter():
                if _local_tag(el.tag) != "row":
                    continue
                row_cells = {}
                max_col = -1
                seq_col = 0
                for c in el:
                    if _local_tag(c.tag) != "c":
                        continue
                    ref = c.attrib.get("r", "")
                    col_idx = _excel_col_to_idx(ref) if ref else seq_col
                    seq_col = col_idx + 1
                    ctype = c.attrib.get("t", "")
                    style_idx = int(c.attrib["s"]) if c.attrib.get("s", "").isdigit() else -1

                    val = ""
                    if ctype == "inlineStr":
                        val = "".join(t.text or "" for t in c.iter() if _local_tag(t.tag) == "t")
                    else:
                        v_el = next((ch for ch in c if _local_tag(ch.tag) == "v"), None)
                        raw_v = (v_el.text or "").strip() if v_el is not None else ""
                        if not raw_v:
                            continue
                        if ctype == "s":
                            try:
                                val = shared_strings[int(raw_v)]
                            except (ValueError, IndexError):
                                val = raw_v
                        elif ctype == "b":
                            val = "TRUE" if raw_v == "1" else "FALSE"
                        elif ctype in ("str", "e"):
                            val = raw_v
                        else:
                            val = _excel_serial_to_date(raw_v) if style_idx in date_styles else _fmt_excel_number(raw_v)

                    val = re.sub(r"[\r\n\t]+", " ", str(val)).strip()
                    if val:
                        row_cells[col_idx] = val
                        if col_idx > max_col:
                            max_col = col_idx

                if not row_cells:
                    continue
                if max_col > 60:
                    vals = [row_cells[k] for k in sorted(row_cells.keys())]
                else:
                    vals = [row_cells.get(i, "") for i in range(max_col + 1)]
                rows_text.append(" | ".join(vals).rstrip(" |"))
                if len(rows_text) >= MAX_EXCEL_ROWS_PER_SHEET:
                    truncated = True
                    break

            if rows_text:
                block = f"=== Excel 工作表：{sname} ===\n" + "\n".join(rows_text)
                if truncated:
                    block += f"\n（此工作表超過 {MAX_EXCEL_ROWS_PER_SHEET} 列，僅取前 {MAX_EXCEL_ROWS_PER_SHEET} 列分析）"
                out_blocks.append(block)
        return "\n\n".join(out_blocks)


def _extract_w_paragraph(p_el) -> str:
    parts = []
    for node in p_el.iter():
        lt = _local_tag(node.tag)
        if lt == "t" and node.text:
            parts.append(node.text)
        elif lt == "tab":
            parts.append("\t")
        elif lt in ("br", "cr"):
            parts.append("\n")
    return "".join(parts).strip()


def read_docx_text(path: Path) -> str:
    """純標準函式庫讀取 .docx 內文段落與研究表格（保留原有閱讀順序）。"""
    with zipfile.ZipFile(path, "r") as zf:
        if "word/document.xml" not in zf.namelist():
            return ""
        root = ET.fromstring(zf.read("word/document.xml"))
        body = next((el for el in root.iter() if _local_tag(el.tag) == "body"), root)
        lines = []
        for child in body:
            lt = _local_tag(child.tag)
            if lt == "p":
                txt = _extract_w_paragraph(child)
                if txt:
                    lines.append(txt)
            elif lt == "tbl":
                for tr in child:
                    if _local_tag(tr.tag) != "tr":
                        continue
                    cells = []
                    for tc in tr:
                        if _local_tag(tc.tag) != "tc":
                            continue
                        p_texts = [_extract_w_paragraph(p) for p in tc if _local_tag(p.tag) == "p"]
                        cell_str = " ".join(x for x in p_texts if x).replace("\n", " ").strip()
                        cells.append(cell_str)
                    if any(cells):
                        lines.append(" | ".join(cells).rstrip(" |"))
        return "\n".join(lines)


def read_pptx_text(path: Path) -> str:
    """純標準函式庫讀取 .pptx 各頁投影片文字與表格。"""
    with zipfile.ZipFile(path, "r") as zf:
        slide_names = [n for n in zf.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)]
        slide_names.sort(key=lambda s: int(re.search(r"slide(\d+)\.xml$", s).group(1)))
        blocks = []
        for idx, sn in enumerate(slide_names, 1):
            root = ET.fromstring(zf.read(sn))
            slines = []
            for p in root.iter():
                if _local_tag(p.tag) == "p":
                    txt = "".join(t.text or "" for t in p.iter() if _local_tag(t.tag) == "t").strip()
                    if txt:
                        slines.append(txt)
            if slines:
                blocks.append(f"--- 投影片 第 {idx} 頁 ---\n" + "\n".join(slines))
        return "\n\n".join(blocks)


def read_office_document(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in (".xlsx", ".xlsm"):
        return read_xlsx_text(path)
    if ext == ".docx":
        return read_docx_text(path)
    if ext == ".pptx":
        return read_pptx_text(path)
    return ""



def clean_line_text(raw: str) -> str:
    """剔除 LINE 聊天匯出檔中的貼圖、系統通知、無意義短回覆與重複訊息。"""
    cleaned = []
    seen_recent = set()
    for line in raw.splitlines():
        s = line.strip()
        if not s:
            continue
        # 保留日期標頭行，讓 AI 準確對齊每則訊息日期
        if LINE_DATE_RE.match(s):
            cleaned.append(s)
            continue
        # 拆解 LINE tab 格式：時間 \t 發言者 \t 內容
        parts = line.split("\t")
        msg_body = parts[2].strip() if len(parts) >= 3 else s
        if any(p.search(msg_body) for p in LINE_NOISE_PATTERNS):
            continue
        # 加速前置篩選：3 字以內且不含數字/英數代號的短句（閒聊附和）不送 API；含數字一律保留避免漏情報
        if len(msg_body) <= 3 and not re.search(r"[0-9A-Za-z]", msg_body):
            continue
        # 去除完全相同的重複轉貼（保留日期與有意義長文一次）
        if len(msg_body) >= 12:
            h = hashlib.md5(re.sub(r"[\s\W_]+", "", msg_body).lower().encode("utf-8")).hexdigest()
            if h in seen_recent:
                continue
            seen_recent.add(h)
        cleaned.append(s)
    return "\n".join(cleaned)


def chunk_text(text: str, max_chars: int = CHUNK_CHAR_LIMIT) -> list[str]:
    """依行與日期切段，避免單次請求過長。"""
    if len(text) <= max_chars:
        return [text] if text.strip() else []
    chunks, buf, buf_len = [], [], 0
    current_date = ""
    for line in text.splitlines():
        if LINE_DATE_RE.match(line):
            current_date = line
        if buf_len + len(line) + 1 > max_chars and buf:
            chunks.append("\n".join(buf))
            buf = [current_date] if current_date else []
            buf_len = len(current_date)
        buf.append(line)
        buf_len += len(line) + 1
    if buf:
        chunks.append("\n".join(buf))
    return chunks


# ================= 載入全站 18 大產業清冊 =================

def load_roster():
    """從 data/*.json 讀取全部產業（含生技醫療與自動生成新產業）個股清冊與名稱對照。"""
    load_ind_meta()
    jsons = {}
    code_to_info = {}  # code -> {"name": ..., "industries": [...]}
    name_to_code = {}
    for jf in sorted(DATA_DIR.glob("*.json")):
        if jf.name in NON_INDUSTRY_JSONS or ".backup" in jf.name:
            continue
        key = jf.stem
        try:
            obj = json.loads(jf.read_text(encoding="utf-8-sig"))
        except Exception as e:
            print(f"[警告] 跳過讀不到的產業資料檔 {jf.name}：{e}（可能是空檔、損壞或 git 衝突未解，請檢查）")
            continue
        if not isinstance(obj, dict):
            print(f"[警告] 跳過格式異常的產業資料檔 {jf.name}：不是 JSON 物件")
            continue
        jsons[key] = obj
        for cp in obj.get("companies", []):
            c = str(cp["c"]).strip()
            n = str(cp["n"]).strip()
            if c not in code_to_info:
                code_to_info[c] = {"name": n, "industries": []}
            if key not in code_to_info[c]["industries"]:
                code_to_info[c]["industries"].append(key)
            name_to_code[n] = c
    wl_obj = load_watchlist_json()
    for cp in wl_obj.get("companies", []):
        c = str(cp.get("c", "")).strip()
        n = str(cp.get("n", "")).strip()
        if not c:
            continue
        if c not in code_to_info:
            code_to_info[c] = {"name": n, "industries": ["watchlist"]}
        if n and n not in name_to_code:
            name_to_code[n] = c
    return jsons, code_to_info, name_to_code


def build_roster_prompt_table(code_to_info: dict) -> str:
    lines = []
    for c in sorted(code_to_info.keys()):
        info = code_to_info[c]
        lines.append(f"{c} {info['name']} [{','.join(info['industries'])}]")
    return "\n".join(lines)


# ================= Gemini API 結構化擷取 =================

SYSTEM_INSTRUCTION = """你是專業台股產業與法人研究分析師，負責從使用者提供的 LINE 股票群組聊天紀錄、券商研究報告（PDF、Excel、Word、簡報）或截圖中，精準萃取具備基本面與投資決策價值的個股情報。

嚴格規則：
1. 全面使用「繁體中文」，絕對不可出現簡體字。
2. 徹底過濾雜訊：忽略純喊盤、情緒發言、無數據的「要噴了／漲停／好強」、短線當沖點位猜測、未附理由的推薦與一般閒聊。
3. **最高優先完整萃取以下四大核心資訊（只要原文有出現，務必保留具體數字、區間、年份與問答細節，絕不可模糊略過）**：
   - **法說會 Q&A**：管理層回答法人提問的關鍵細節（訂單能見度、客戶認證與量產進度、良率瓶頸、資本支出、產能規劃、競品與市占變化、定價能力）。
   - **未來展望**：下季／下半年／2027–2028 年營運指引、營收季增（QoQ）或年增（YoY）預期、新平台與新規格放量時程（如 GB300、Rubin、800V、CPO、2nm、FOPLP 等）。
   - **未來毛利率**：公司指引或券商預估之未來毛利率／營益率數字或趨勢（例如「2027E 毛利率看升至 42%～44%」），以及產品組合、折舊或匯率對毛利率的影響。
   - **未來 EPS 與估值**：各年度預估 EPS（如 2026E / 2027E / 2028E EPS）、營收預估、券商目標價（TP）與評等調整。
4. **明確標註具體來源（source_name）與日期（date）**：
   - source_tier（三選一）：
     - "法說／財報"：明確引用公司法說會（含 Q&A）、重訊、公開財報、董事會公告或官方數據。
     - "券商報告"：明確引用外資／本土券商／投顧研究報告、訪談筆記、EPS 預估或目標價。
     - "市場／群組傳聞"：群組討論、供應鏈訪查傳聞、未經官方證實的訂單或媒體消息。
   - source_name（具體來源名稱）：**務必盡量從原文或檔名抓出確切的券商／機構／法說會／分析師名稱**，例如：中信報告、大摩報告、高盛報告、凱基投顧、元大投顧、富邦投顧、統一投顧、群益投顧、摩根大通、美銀報告、花旗報告、野村報告、里昂證券、公司法說會 Q&A、法說會簡報、郭明錤分析師、〇〇分析師 等。若原文同時寫到機構與分析師可合併標註（如 大摩／〇〇分析師）。**嚴禁捏造原文未出現的券商名**；若原文完全未寫出處，才填 群組整理 或 市場消息。
   - date（YYYY-MM-DD）：**優先取該份報告的發行日期、法說會召開日期或新聞日期**；若無明確報告日，再取該則 LINE 訊息所屬日期；皆無才填今日日期。
5. **摘要（summary）撰寫規範（60～240 字）**：
   - 依原文有提到的重點清楚呈現具體數字與事實，優先採用結構化標示（例如：【法說Q&A】...；【展望】...；【毛利率】...；【EPS】2026E XX元／2027E YY元，目標價 ZZ元）；原文未提及的項目不要硬填或猜測。
6. 精準對應股票代號：
   - 優先對照「現有 tech-map 清單（含 18 產業與自選股）」填寫正確代號（code）。
   - 若同一檔個股在不同來源（例如「中信報告」與「大摩報告」）有不同預估或觀點，請**分開列為獨立兩筆**，方便對照各家機構預估差異。
   - 若出現具備高價值基本面情報（含未來展望／毛利率／EPS／法說 Q&A）、但「不在」現有清單中的台灣上市櫃／興櫃個股，請放進 candidates 陣列，不要塞進 updates。
7. 若整段內容完全沒有具體個股基本面情報，直接回傳空陣列 {"updates": [], "candidates": []}，絕對不可自行捏造。
8. 產業內容規則（Wu 2026-12-30）：摘要必須特別寫清楚該公司主力發展或新切入的發展，並保留原文的毛利率、資本支出、營收YoY數字（標期間）；新切入業務、新客戶、擴產投產、併購合作等變化要在標題或摘要特別標明；原文未提及不編造。"""

RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "updates": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "code": {"type": "STRING", "description": "台灣股票代號，例如 2330 或 3008"},
                    "name": {"type": "STRING", "description": "公司簡稱"},
                    "date": {"type": "STRING", "description": "報告日／法說日／訊息日（YYYY-MM-DD）"},
                    "source_tier": {"type": "STRING", "enum": ["法說／財報", "券商報告", "市場／群組傳聞"]},
                    "source_name": {"type": "STRING", "description": "具體來源機構、報告名稱、法說會或分析師姓名（如 中信報告、大摩報告、凱基投顧、法說會 Q&A、某某分析師；原文未提則填 群組整理）"},
                    "sentiment": {"type": "STRING", "enum": ["正向", "中性", "留意風險"]},
                    "title": {"type": "STRING", "description": "12～32字繁體中文重點標題（可點出關鍵催化劑、EPS 或毛利率變化）"},
                    "summary": {"type": "STRING", "description": "60～240字重點摘要：主力/新切入發展特別寫清，保留【法說Q&A】【展望】【毛利率】【資本支出】【營收YoY】【EPS／目標價】數字與期間，新業務/新客戶等變化特別標明，未提及不編"},
                },
                "required": ["code", "name", "date", "source_tier", "source_name", "sentiment", "title", "summary"],
            },
        },
        "candidates": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "code": {"type": "STRING", "description": "不在現有清單中的台灣上市櫃／興櫃股票代號（4～6碼數字）"},
                    "name": {"type": "STRING", "description": "公司名稱"},
                    "suggested_industry": {"type": "STRING", "description": "最合適的現有產業英文代碼（如 ai, bio, ev, pwr）；若現有分類皆不適合請填 NEW"},
                    "new_industry_key": {"type": "STRING", "description": "僅當 suggested_industry 為 NEW 時填寫 2～6 碼小寫英文代碼（如 ship, fin, food, stl）"},
                    "new_industry_label": {"type": "STRING", "description": "僅當 suggested_industry 為 NEW 時填寫 4～8 字繁中產業名稱（如 航運海運、金融金控）"},
                    "date": {"type": "STRING", "description": "報告日／法說日／訊息日（YYYY-MM-DD）"},
                    "source_tier": {"type": "STRING", "enum": ["法說／財報", "券商報告", "市場／群組傳聞"]},
                    "source_name": {"type": "STRING", "description": "具體來源機構、報告或分析師姓名（如 中信報告、大摩報告、法說會 Q&A、群組整理）"},
                    "sentiment": {"type": "STRING", "enum": ["正向", "中性", "留意風險"]},
                    "title": {"type": "STRING", "description": "12～32字繁體中文重點標題"},
                    "summary": {"type": "STRING", "description": "60～240字完整摘要，務必保留【法說Q&A】【展望】【毛利率】【EPS／目標價】具體數據"},
                    "reason": {"type": "STRING", "description": "納入理由簡述"},
                },
                "required": ["code", "name", "suggested_industry", "date", "source_tier", "source_name", "sentiment", "title", "summary", "reason"],
            },
        },
    },
    "required": ["updates", "candidates"],
}


def batch_image_files(img_files: list[Path], max_count: int = IMAGE_BATCH_SIZE,
                      max_bytes: int = IMAGE_BATCH_MAX_BYTES) -> list[list[Path]]:
    """將多張截圖依張數與總檔案大小分批，單次請求處理多張圖以大幅節省 API 額度與時間。"""
    batches = []
    cur = []
    cur_bytes = 0
    for f in img_files:
        try:
            sz = f.stat().st_size
        except OSError:
            sz = 0
        if cur and (len(cur) >= max_count or (cur_bytes + sz > max_bytes)):
            batches.append(cur)
            cur = []
            cur_bytes = 0
        cur.append(f)
        cur_bytes += sz
    if cur:
        batches.append(cur)
    return batches


def extract_with_gemini(client, model_name: str, roster_text: str, today_str: str,
                        text_content: str = None, media_path: Path = None,
                        media_paths: list[Path] = None, industries_guide: str = "") -> dict:
    from google.genai import types

    ind_section = f"=== 現有產業分類清單（若候選股不屬於以下任一分類，suggested_industry 請填 NEW）===\n{industries_guide}\n\n" if industries_guide else ""
    base_prompt = (
        f"今日日期：{today_str}\n\n"
        f"{ind_section}"
        f"=== 現有 tech-map 個股清單（代號 名稱 [產業]）===\n{roster_text}\n\n"
        "=== 請從以下資料擷取具備實質基本面／產業價值的個股更新與候選股 ===\n"
    )

    if text_content is not None:
        contents = base_prompt + text_content
    elif media_paths:
        contents = [
            base_prompt
            + f"以下共有 {len(media_paths)} 張群組圖片／截圖，請逐張辨識並只擷取具備具體基本面、法說、財報、產能、訂單或券商數據的個股情報（純迷因、無文字或無實質基本面資訊的圖片請直接忽略）："
        ]
        for idx, mp in enumerate(media_paths, 1):
            mime, _ = mimetypes.guess_type(str(mp))
            if not mime:
                mime = "application/pdf" if mp.suffix.lower() == ".pdf" else "image/png"
            contents.append(f"\n【圖片 {idx}/{len(media_paths)}：{mp.name}】")
            contents.append(types.Part.from_bytes(data=mp.read_bytes(), mime_type=mime))
    elif media_path is not None:
        mime, _ = mimetypes.guess_type(str(media_path))
        if not mime:
            mime = "application/pdf" if media_path.suffix.lower() == ".pdf" else "image/png"
        contents = [
            base_prompt + f"（檔案名稱：{media_path.name}）",
            types.Part.from_bytes(data=media_path.read_bytes(), mime_type=mime),
        ]
    else:
        return {"updates": [], "candidates": []}

    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        temperature=0.1,
        response_mime_type="application/json",
        response_schema=RESPONSE_SCHEMA,
    )

    global _STICKY_MODEL
    base_models = _candidate_models(model_name)
    if _STICKY_MODEL and _STICKY_MODEL in base_models:
        candidate_models = [_STICKY_MODEL] + [m for m in base_models if m != _STICKY_MODEL]
    else:
        candidate_models = base_models

    last_err = None
    # 最多跑兩輪：若第一輪所有模型皆 429/503（常見為免費方案每分鐘 RPM 上限），自動冷卻 35 秒再重試一輪
    # 2026-12-28 限流調整：冷卻預設 20->35 秒，等每分鐘配額完整重置再試
    cooldown_sec = int(os.environ.get("GEMINI_RPM_COOLDOWN", "35"))
    for round_idx in range(2):
        saw_transient = False
        for m_idx, cur_model in enumerate(candidate_models):
            retry_waits = [2, 0]  # 加速：壅塞立即切模型
            for attempt, wait_sec in enumerate(retry_waits, 1):
                try:
                    _api_gate()
                    resp = client.models.generate_content(
                        model=cur_model,
                        contents=contents,
                        config=config,
                    )
                    raw_json = (resp.text or "").strip()
                    if raw_json.startswith("```"):
                        raw_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_json, flags=re.S)
                    parsed = json.loads(raw_json)
                    if cur_model != candidate_models[0]:
                        with _STICKY_LOCK:
                            _STICKY_MODEL = cur_model
                        print(f"    [鎖定順暢模型] 後續段落將優先使用 {cur_model} 以加速執行")
                    return {
                        "updates": parsed.get("updates", []),
                        "candidates": parsed.get("candidates", []),
                    }
                except Exception as e:
                    last_err = e
                    err_s = str(e).lower()
                    if "404" in err_s or "not_found" in err_s:
                        print(f"    [切換備援] 模型 {cur_model} 不可用（404），改試下一個模型...")
                        break
                    if "429" in err_s or "resource_exhausted" in err_s:
                        saw_transient = True
                        print(f"    [切換備援] 模型 {cur_model} 觸及頻率或額度限制（429），改試下一個模型...")
                        break
                    saw_transient = True
                    if "503" in err_s or "unavailable" in err_s or "overloaded" in err_s or "high demand" in err_s:
                        print(f"    [切換備援] 模型 {cur_model} 壅塞（503），不等待直接改試下一個模型...")
                        break
                    if wait_sec > 0:
                        print(f"    [重試 {attempt}/{len(retry_waits)}] 模型 {cur_model} 暫時壅塞（503/連線異常），{wait_sec} 秒後重試...")
                        time.sleep(wait_sec + random.uniform(0, 1.5))
        if round_idx == 0 and saw_transient and cooldown_sec > 0:
            print(f"    [頻率冷卻] 所有可用模型暫時限流或滿載，共同冷卻 {cooldown_sec} 秒讓每分鐘配額重置後再試一次...")
            _api_cooldown(max(cooldown_sec, _retry_after_seconds(last_err)) + random.uniform(0, 3))
        else:
            break

    raise RuntimeError(f"Gemini API 連續失敗：{last_err}")


# ================= 合併、去重、寫回與歸檔 =================


# === AUDIO_INBOX_SUPPORT_START ===
AUDIO_INLINE_MAX_BYTES = 15 * 1024 * 1024  # 超過 15MB 自動改用 Gemini Files API

AUDIO_MIME_MAP = {
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".wav": "audio/wav",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".flac": "audio/flac",
    ".webm": "audio/webm",
    ".amr": "audio/amr",
    ".3gp": "audio/3gpp",
}

AUDIO_SYSTEM_INSTRUCTION = (
    "你是專業台股產業與法說會研究分析師，負責聆聽投資語音檔（法說會錄音、研討會、LINE 語音或券商電話會議）"
    "並精準整理結構化情報。\n\n"
    "【嚴格防錯與防幻覺規則】\n"
    "1. 全面使用「繁體中文」，絕對不可出現簡體字。\n"
    "2. 嚴格校對台股簡稱與專業術語：請優先對照提供的「現有 tech-map 個股清單」與「音檔檔名線索」，"
    "避免同音異字誤判（例如世芯/視訊、奇鋐/氣紅、川湖/穿褲、上詮/上全、台燿/台耀、智邦/治邦）；"
    "常用術語包含 CoWoS、SoIC、CPO、HVDC、BBU、CCL、ABF、ASIC、GB200/GB300、Rubin、EPS、YoY、QoQ、毛利率、營益率。\n"
    "3. 聽不清楚絕不瞎猜：凡遇到雜訊、口音重、斷訊或講者含糊帶過，導致「數字（營收/毛利率/EPS/產能/目標價）」、"
    "「公司名稱」或「客戶名稱」無法 100% 確認時：\n"
    "   - 絕對禁止憑空補齊或猜測數字！\n"
    "   - 必須在文中直接標註 `[待確認／模糊 @ mm:ss]`（填入實際時間點）。\n"
    "   - 必須把該片段完整填入 `unclear_segments` 陣列。\n"
    "   - 若該則更新包含模糊數字或關鍵資訊不確定，必須將 `has_unclear_numbers` 設為 true，或將 `confidence` 設為「低」。\n"
    "4. 只有清晰可驗證的實質基本面情報（法說展望、財報數據、產能擴充、訂單與客戶認證、重要 Q&A），"
    "才將 `confidence` 設為「高」或「中」且 `has_unclear_numbers` 設為 false。\n"
    "5. `transcript_summary` 請按時間順序整理附時間戳（如 `[03:15]`）的重點紀要與 Q&A，方便使用者日後回查。\n"
    "6. 必須輸出嚴格合法的單一 JSON 物件，完全符合指定 schema。"
)

AUDIO_RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "audio_title": {"type": "STRING", "description": "一句話概括此音檔主題（例如：5403 中菲 Q3 法說會錄音）"},
        "transcript_summary": {"type": "STRING", "description": "附時間戳（如 [02:10]）的繁體中文重點摘要與核心 Q&A，模糊處標註 [待確認／模糊 @ mm:ss]"},
        "unclear_segments": {
            "type": "ARRAY",
            "description": "音檔中聽不清楚、雜訊大或數字模糊的片段清單（若全程清晰則回傳空陣列）",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "timestamp": {"type": "STRING", "description": "時間點，格式 mm:ss"},
                    "topic": {"type": "STRING", "description": "該段正在討論的公司或主題"},
                    "heard_text": {"type": "STRING", "description": "疑似聽到的原話（不確定處以 [...] 標記）"},
                    "reason": {"type": "STRING", "description": "不確定原因（例如：背景雜音、數字含糊、同音公司名難辨）"},
                },
                "required": ["timestamp", "topic", "heard_text", "reason"],
            },
        },
        "updates": {
            "type": "ARRAY",
            "description": "從音檔擷取之具備實質基本面價值的個股動態",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "code": {"type": "STRING", "description": "4~6 碼台股代號"},
                    "name": {"type": "STRING", "description": "台股官方簡稱"},
                    "date": {"type": "STRING", "description": "事件或法說日期 YYYY-MM-DD（未提及則填今日日期）"},
                    "source_tier": {"type": "STRING", "description": "法說／財報、券商報告、產業訪查、媒體新聞、市場／群組傳聞"},
                    "source_name": {"type": "STRING", "description": "來源名稱（如：法說會錄音、券商電話會議、LINE語音）"},
                    "sentiment": {"type": "STRING", "description": "正向、中性、負向"},
                    "title": {"type": "STRING", "description": "18~35字精準標題"},
                    "summary": {"type": "STRING", "description": "60~180字完整摘要，涵蓋具體數據與展望；模糊處標註 [待確認／模糊 @ mm:ss]"},
                    "confidence": {"type": "STRING", "description": "辨識信心度：高、中、低（若數字或標的聽不清楚請填低）"},
                    "has_unclear_numbers": {"type": "BOOLEAN", "description": "此則更新的關鍵數字（營收/毛利/EPS/目標價）或標的是否有聽不清楚處"},
                    "timestamps": {"type": "STRING", "description": "對應音檔時間點（如 04:20, 18:15）"},
                },
                "required": ["code", "name", "date", "source_tier", "sentiment", "title", "summary", "confidence", "has_unclear_numbers"],
            },
        },
        "candidates": {
            "type": "ARRAY",
            "description": "清單外但音檔深度討論的高價值個股",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "code": {"type": "STRING"},
                    "name": {"type": "STRING"},
                    "suggested_industry": {"type": "STRING"},
                    "new_industry_key": {"type": "STRING"},
                    "new_industry_label": {"type": "STRING"},
                    "date": {"type": "STRING"},
                    "source_tier": {"type": "STRING"},
                    "source_name": {"type": "STRING"},
                    "sentiment": {"type": "STRING"},
                    "title": {"type": "STRING"},
                    "summary": {"type": "STRING"},
                    "reason": {"type": "STRING"},
                    "confidence": {"type": "STRING", "description": "高、中、低"},
                },
                "required": ["code", "name", "suggested_industry", "title", "summary", "confidence"],
            },
        },
    },
    "required": ["audio_title", "transcript_summary", "unclear_segments", "updates", "candidates"],
}


def _guess_audio_mime(audio_path: Path) -> str:
    ext = audio_path.suffix.lower()
    if ext in AUDIO_MIME_MAP:
        return AUDIO_MIME_MAP[ext]
    mime, _ = mimetypes.guess_type(str(audio_path))
    return mime or "audio/mpeg"


def _upload_audio_for_gemini(client, audio_path: Path, mime: str):
    # 大於 15MB 音檔改走 Gemini Files API 上傳並輪詢至 ACTIVE
    size_mb = audio_path.stat().st_size / (1024 * 1024)
    print(f"    [Files API] 音檔 {audio_path.name}（{size_mb:.1f} MB > 15 MB），上傳至 Gemini 雲端暫存解析...")
    try:
        uploaded = client.files.upload(file=str(audio_path), config={"mime_type": mime})
    except TypeError:
        uploaded = client.files.upload(file=str(audio_path))

    for _ in range(30):
        state = str(getattr(uploaded, "state", "") or "")
        if "PROCESSING" not in state.upper():
            break
        time.sleep(2)
        try:
            uploaded = client.files.get(name=uploaded.name)
        except Exception:
            break
    if "FAILED" in str(getattr(uploaded, "state", "") or "").upper():
        raise RuntimeError(f"Gemini Files API 處理音檔失敗：{audio_path.name}")
    return uploaded


def _save_audio_transcript_and_review(
    audio_path: Path,
    today_str: str,
    audio_title: str,
    transcript_summary: str,
    accepted_updates: list,
    held_updates: list,
    unclear_segments: list,
    dry_run: bool = False,
):
    # 留存逐字稿重點備查檔於 inbox_done/YYYY-MM-DD/，並把模糊／低信心項目寫入 audio_review.md
    if dry_run:
        return None, None

    done_base = globals().get("INBOX_DONE_DIR") or (ROOT_DIR / "inbox_done")
    done_dir = Path(done_base) / today_str
    done_dir.mkdir(parents=True, exist_ok=True)
    ts_path = done_dir / f"{audio_path.stem}_transcript.md"

    lines = [
        f"# 音檔重點紀要：{audio_title or audio_path.name}",
        "",
        f"- **原始檔名**：`{audio_path.name}`",
        f"- **同步時間**：{now_tw().strftime('%Y-%m-%d %H:%M')}",
        f"- **自動入庫更新**：{len(accepted_updates)} 筆｜**攔截待複核**：{len(held_updates)} 筆｜**模糊片段標記**：{len(unclear_segments)} 處",
        "",
        "## 時間軸重點摘要與 Q&A",
        "",
        (transcript_summary or "（無摘要內容）").strip(),
        "",
    ]

    if accepted_updates:
        lines.append("## 已自動入庫之高信心更新")
        lines.append("")
        for u in accepted_updates:
            ts_tag = f"（@{u.get('timestamps')}）" if u.get("timestamps") else ""
            lines.append(f"- **{u.get('code')} {u.get('name')}** [{u.get('date')}] {u.get('title')}{ts_tag}")
            lines.append(f"  - {u.get('summary')}")
        lines.append("")

    if held_updates:
        lines.append("## ⚠ 已攔截待人工複核（未自動寫入網站，避免模糊數字污染）")
        lines.append("")
        for u in held_updates:
            ts_tag = f"@{u.get('timestamps')}" if u.get("timestamps") else "未標時間"
            lines.append(
                f"- **{u.get('code')} {u.get('name')}**（信心：{u.get('confidence')}｜含模糊數字：{u.get('has_unclear_numbers')}｜{ts_tag}）"
            )
            lines.append(f"  - 標題：{u.get('title')}")
            lines.append(f"  - 內容：{u.get('summary')}")
        lines.append("")

    if unclear_segments:
        lines.append("## 🎧 聽不清楚片段時間軸清單（拉進度條回聽對照）")
        lines.append("")
        for seg in unclear_segments:
            lines.append(f"- **`@{seg.get('timestamp', '??:??')}`**｜主題：{seg.get('topic', '')}")
            lines.append(f"  - 疑似原話：{seg.get('heard_text', '')}")
            lines.append(f"  - 卡關原因：{seg.get('reason', '')}")
        lines.append("")

    ts_path.write_text("\n".join(lines), encoding="utf-8")

    review_path = None
    if held_updates or unclear_segments:
        review_path = ROOT_DIR / "audio_review.md"
        header = ""
        if not review_path.is_file():
            header = (
                "# 音檔模糊片段與低信心情報待複核清單\n\n"
                "> 系統遇到雜訊、模糊數字或低信心辨識時，會自動攔截不直接寫入正式資料庫，方便你拉進度條核對。\n\n"
            )
        block = [
            f"## [{today_str}] `{audio_path.name}` — {audio_title or '音檔紀錄'}",
            f"- 完整重點備查檔：`inbox_done/{today_str}/{ts_path.name}`",
            "",
        ]
        if held_updates:
            block.append("### 攔截未入庫之個股更新")
            for u in held_updates:
                ts_tag = f"@{u.get('timestamps')}" if u.get("timestamps") else "未標時間"
                block.append(
                    f"- [ ] **{u.get('code')} {u.get('name')}**（{ts_tag}｜信心：{u.get('confidence')}）：{u.get('title')}"
                )
                block.append(f"  - {u.get('summary')}")
            block.append("")
        if unclear_segments:
            block.append("### 聽不清楚片段（對照時間點）")
            for seg in unclear_segments:
                block.append(
                    f"- [ ] **`@{seg.get('timestamp', '??:??')}`** {seg.get('topic', '')} — 疑似：「{seg.get('heard_text', '')}」（原因：{seg.get('reason', '')}）"
                )
            block.append("")
        block.append("---\n")
        with review_path.open("a", encoding="utf-8") as fh:
            if header:
                fh.write(header)
            fh.write("\n".join(block))

    return ts_path, review_path


def extract_audio_with_gemini(
    client,
    model_name: str,
    roster_text: str,
    today_str: str,
    audio_path: Path,
    industries_guide: str = "",
    dry_run: bool = False,
) -> dict:
    # 解析 inbox/ 內的音檔：自動處理大小檔分流、時間軸摘要、模糊標註與低信心分流
    from google.genai import types

    mime = _guess_audio_mime(audio_path)
    file_size = audio_path.stat().st_size
    uploaded_handle = None

    ind_section = (
        f"=== 現有產業分類清單（若候選股不屬於以下任一分類，suggested_industry 請填 NEW）===\n{industries_guide}\n\n"
        if industries_guide else ""
    )
    prompt_text = (
        f"今日日期：{today_str}\n"
        f"音檔名稱線索：{audio_path.name}（若檔名含公司代號或簡稱，請優先作為標的校對依據）\n\n"
        f"{ind_section}"
        f"=== 現有 tech-map 個股清單（代號 名稱 [產業]，請用來修正語音同音異字）===\n{roster_text}\n\n"
        "=== 任務 ===\n"
        "請仔細聆聽附檔音訊，產出時間軸重點摘要，並抽取具備實質基本面／法說／產能／訂單價值的個股更新與候選股。"
        "若遇到任何聽不清楚的數字、公司名或客戶名，絕對不可猜測，必須標註 [待確認／模糊 @ mm:ss] 並填入 unclear_segments。"
    )

    try:
        if file_size > AUDIO_INLINE_MAX_BYTES:
            uploaded_handle = _upload_audio_for_gemini(client, audio_path, mime)
            contents = [prompt_text, uploaded_handle]
        else:
            contents = [
                prompt_text,
                types.Part.from_bytes(data=audio_path.read_bytes(), mime_type=mime),
            ]

        config = types.GenerateContentConfig(
            system_instruction=AUDIO_SYSTEM_INSTRUCTION,
            temperature=0.1,
            response_mime_type="application/json",
            response_schema=AUDIO_RESPONSE_SCHEMA,
        )

        global _STICKY_MODEL
        base_models = _candidate_models(model_name)
        if _STICKY_MODEL and _STICKY_MODEL in base_models:
            candidate_models = [_STICKY_MODEL] + [m for m in base_models if m != _STICKY_MODEL]
        else:
            candidate_models = base_models

        last_err = None
        cooldown_sec = int(os.environ.get("GEMINI_RPM_COOLDOWN", "35"))  # 2026-12-28 限流調整：20->35 秒
        parsed = None

        for round_idx in range(2):
            saw_transient = False
            for m_idx, cur_model in enumerate(candidate_models):
                retry_waits = [2, 0]  # 加速：壅塞立即切模型
                for attempt, wait_sec in enumerate(retry_waits, 1):
                    try:
                        _api_gate()
                        resp = client.models.generate_content(
                            model=cur_model,
                            contents=contents,
                            config=config,
                        )
                        raw_json = (resp.text or "").strip()
                        if raw_json.startswith("```"):
                            raw_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_json, flags=re.S)
                        parsed = json.loads(raw_json)
                        if cur_model != candidate_models[0]:
                            with _STICKY_LOCK:
                                _STICKY_MODEL = cur_model
                            print(f"    [鎖定順暢模型] 後續段落將優先使用 {cur_model} 以加速執行")
                        break
                    except Exception as e:
                        last_err = e
                        err_s = str(e).lower()
                        if "404" in err_s or "not_found" in err_s:
                            print(f"    [切換備援] 模型 {cur_model} 不可用（404），改試下一個模型...")
                            break
                        if "429" in err_s or "resource_exhausted" in err_s:
                            saw_transient = True
                            print(f"    [切換備援] 模型 {cur_model} 觸及頻率或額度限制（429），改試下一個模型...")
                            break
                        saw_transient = True
                        if "503" in err_s or "unavailable" in err_s or "overloaded" in err_s or "high demand" in err_s:
                            print(f"    [切換備援] 模型 {cur_model} 壅塞（503），不等待直接改試下一個模型...")
                            break
                        if wait_sec > 0:
                            print(f"    [重試 {attempt}/{len(retry_waits)}] 模型 {cur_model} 暫時壅塞（503/連線異常），{wait_sec} 秒後重試...")
                            time.sleep(wait_sec)
                if parsed is not None:
                    break
            if parsed is not None:
                break
            if round_idx == 0 and saw_transient and cooldown_sec > 0:
                print(f"    [頻率冷卻] 所有可用模型暫時限流或滿載，共同冷卻 {cooldown_sec} 秒後再試一次...")
                _api_cooldown(max(cooldown_sec, _retry_after_seconds(last_err)) + random.uniform(0, 3))
            else:
                break

        if parsed is None:
            raise RuntimeError(f"Gemini API 解析音檔連續失敗：{last_err}")

        accepted_updates = []
        held_updates = []
        for u in parsed.get("updates", []):
            conf = str(u.get("confidence", "中")).strip()
            has_unclear = bool(u.get("has_unclear_numbers", False))
            txt_blob = f"{u.get('title', '')} {u.get('summary', '')}"
            if conf == "低" or has_unclear or "待確認／模糊" in txt_blob or "聽不清楚" in txt_blob:
                held_updates.append(u)
            else:
                u_clean = dict(u)
                if not u_clean.get("source_name"):
                    u_clean["source_name"] = f"音檔：{audio_path.stem[:14]}"
                accepted_updates.append(u_clean)

        accepted_candidates = []
        for c in parsed.get("candidates", []):
            if str(c.get("confidence", "中")).strip() != "低":
                accepted_candidates.append(c)

        unclear_segments = parsed.get("unclear_segments", [])
        audio_title = str(parsed.get("audio_title", "")).strip()
        transcript_summary = str(parsed.get("transcript_summary", "")).strip()

        ts_path, review_path = _save_audio_transcript_and_review(
            audio_path=audio_path,
            today_str=today_str,
            audio_title=audio_title,
            transcript_summary=transcript_summary,
            accepted_updates=accepted_updates,
            held_updates=held_updates,
            unclear_segments=unclear_segments,
            dry_run=dry_run,
        )

        print(
            f"  [音檔解析完成] 主題：{audio_title or audio_path.name}｜"
            f"清晰入庫 {len(accepted_updates)} 筆、候選 {len(accepted_candidates)} 檔｜"
            f"攔截模糊 {len(held_updates)} 筆、標記雜訊段 {len(unclear_segments)} 處"
        )
        if ts_path:
            print(f"  [逐字重點備查] 已存檔：{ts_path}")
        if review_path:
            print(f"  [⚠ 待人工複核] 含模糊片段已寫入：{review_path}（可直接依 @mm:ss 回聽確認）")

        return {
            "updates": accepted_updates,
            "candidates": accepted_candidates,
            "held_updates": held_updates,
            "unclear_segments": unclear_segments,
        }
    finally:
        if uploaded_handle is not None:
            try:
                client.files.delete(name=uploaded_handle.name)
                print(f"    [Files API] 已自動清理雲端暫存音檔：{uploaded_handle.name}")
            except Exception:
                pass
# === AUDIO_INBOX_SUPPORT_END ===

def normalize_date(d: str, fallback: str) -> str:
    m = re.search(r"(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})", str(d or ""))
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    return fallback


def _clean_by(v) -> str:
    """Wu 2026-12-31：條目來源標籤不得出現「艾比查證」，一律清掉。"""
    return str(v or "").replace("艾比查證", "").strip(" ｜|")


# Wu 2026-12-31 規則：他叫艾比新產生的產業/次分類不用放在今日更新裡面。
# 新增產業/次分類本身不產生今日更新條目；這類公告條目一律過濾掉
# （公司本身的新聞、法說、券商報告不受影響，照常收錄）。
_NEW_CATEGORY_TITLE = re.compile(
    r"(新增|加入|建立|新設|新產生).{0,20}(次分類|產業分類|新產業|產業|分類)"
    r"|(次分類|產業分類|新產業|產業|分類).{0,20}(新增|加入|建立|新設)"
)

def _is_new_category_announcement(u) -> bool:
    """判斷是否為「新增產業/次分類」公告條目（Wu 2026-12-31：不放今日更新）。"""
    if not isinstance(u, dict):
        return False
    title = str(u.get("title") or "")
    if not _NEW_CATEGORY_TITLE.search(title):
        return False
    code = str(u.get("code") or "").strip()
    src = str(u.get("src") or "")
    # 公告條目通常無股票代號，或來源標為產業分類；有代號的公司新聞不誤刪
    return (not code) or ("分類" in src) or ("次分類" in title)

def _clean_update_entry(u: dict) -> dict:
    if isinstance(u, dict):
        if "by" in u:
            u["by"] = _clean_by(u.get("by"))
        for k, v in list(u.items()):
            if isinstance(v, str) and "艾比查證" in v:
                u[k] = v.replace("艾比查證", "").strip(" ｜|")
    return u


def make_dedup_key(date_str: str, title: str, source_name: str = "") -> str:
    norm_t = re.sub(r"[\s\W_]+", "", title or "").lower()[:18]
    norm_by = re.sub(r"[\s\W_]+", "", source_name or "").lower()[:12]
    return f"{date_str}|{norm_by}|{norm_t}" if norm_by else f"{date_str}|{norm_t}"


# Wu 2026-12-24 指示：以後丟入 LINE 對話紀錄，重複的不要收錄。
# 去重不看日期/來源（同一則轉貼換天重丟、換人轉貼都算重複），
# 以「相同公司 + 相同標題/內容」比對既有歷史（各產業 data/*.json、
# watchlist、data/latest_updates.json）與本次批次，命中就跳過不收錄。
def _norm_content(text: str) -> str:
    return re.sub(r"[\s\W_]+", "", str(text or "")).lower()


def _history_entry(title: str, summary: str) -> dict:
    return {"t": _norm_content(title), "s": _norm_content(summary)}


def build_update_history(jsons: dict, watchlist_obj: dict = None) -> dict:
    """彙整全站既有 updates 歷史，code -> [{t, s}]，供重複比對。"""
    history = {}
    def _add(code, title, summary):
        code = str(code or "").strip()
        if code and (title or summary):
            history.setdefault(code, []).append(_history_entry(title, summary))
    for obj in (jsons or {}).values():
        for cp in obj.get("companies", []) if isinstance(obj, dict) else []:
            for u in cp.get("updates", []) or []:
                _add(cp.get("c"), u.get("title", ""), u.get("summary", ""))
    if watchlist_obj and isinstance(watchlist_obj.get("companies"), list):
        for cp in watchlist_obj["companies"]:
            for u in cp.get("updates", []) or []:
                _add(cp.get("c"), u.get("title", ""), u.get("summary", ""))
    try:
        if LATEST_UPDATES_JSON.is_file():
            payload = json.loads(LATEST_UPDATES_JSON.read_text(encoding="utf-8"))
            for u in payload.get("updates", []) if isinstance(payload, dict) else []:
                _add(u.get("code"), u.get("title", ""), u.get("summary", ""))
    except Exception:
        pass
    return history


def is_duplicate_update(code: str, title: str, summary: str, history: dict) -> bool:
    """相同公司且標題/內容與歷史重複（完全相同或高度相似）即判定重複。"""
    nt, ns = _norm_content(title), _norm_content(summary)
    if not nt and not ns:
        return True
    for h in history.get(str(code or "").strip(), []):
        ht, hs = h["t"], h["s"]
        if ns and len(ns) >= 20 and ns == hs:
            return True
        if nt and nt == ht and ns[:40] == hs[:40]:
            return True
        if nt and ht and ns and hs:
            t_ratio = difflib.SequenceMatcher(None, nt, ht).ratio()
            if t_ratio >= 0.90:
                s_ratio = difflib.SequenceMatcher(None, ns, hs).ratio()
                if s_ratio >= 0.75:
                    return True
            elif t_ratio >= 0.75:
                c_ratio = difflib.SequenceMatcher(None, nt + ns, ht + hs).ratio()
                if c_ratio >= 0.88:
                    return True
    return False


def merge_updates_into_jsons(jsons: dict, code_to_info: dict, name_to_code: dict,
                             extracted_updates: list, today_str: str, watchlist_obj: dict = None):
    """將擷取結果合併寫入對應的各產業公司 updates 陣列；若 AI 把清單外個股放進 updates，亦完整轉回 unlisted_updates 供全自動收編。"""
    touched_industries = set()
    applied_log = []
    unlisted_updates = []
    history = build_update_history(jsons, watchlist_obj)
    skipped_duplicates = 0

    for item in extracted_updates:
        code = re.sub(r"\.(?:TW|TE)$", "", str(item.get("code", "")).strip(), flags=re.I)
        name = str(item.get("name", "")).strip()
        if code not in code_to_info and name in name_to_code:
            code = name_to_code[name]
        if code not in code_to_info:
            _t = str(item.get("title", "")).strip()
            _s = str(item.get("summary", "")).strip()
            if (_t or _s) and is_duplicate_update(code, _t, _s, history):
                skipped_duplicates += 1
                print(f"  [重複跳過] {code} {name}：{_t[:40]}（與既有紀錄重複，不收錄）")
                continue
            if _t or _s:
                history.setdefault(code, []).append(_history_entry(_t, _s))
            unlisted_updates.append({
                "code": code,
                "name": name,
                "suggested_industry": str(item.get("suggested_industry") or "").strip(),
                "new_industry_key": str(item.get("new_industry_key") or "").strip(),
                "new_industry_label": str(item.get("new_industry_label") or "").strip(),
                "date": item.get("date", today_str),
                "source_tier": item.get("source_tier", "法說／財報"),
                "source_name": _clean_by(item.get("source_name") or item.get("by") or ""),
                "sentiment": item.get("sentiment", "中性"),
                "title": str(item.get("title", "")).strip(),
                "summary": str(item.get("summary", "")).strip(),
                "reason": str(item.get("summary", "")).strip(),
            })
            continue

        date_str = normalize_date(item.get("date"), today_str)
        src = item.get("source_tier", "市場／群組傳聞")
        if src not in VALID_TIERS:
            src = "市場／群組傳聞"
        sent = item.get("sentiment", "中性")
        if sent not in VALID_SENTIMENTS:
            sent = "中性"
        src_name = _clean_by(item.get("source_name") or item.get("by") or "")
        title = str(item.get("title", "")).strip()
        summary = str(item.get("summary", "")).strip()
        if not title or not summary:
            continue

        if is_duplicate_update(code, title, summary, history):
            skipped_duplicates += 1
            print(f"  [重複跳過] {code} {name}：{title[:40]}（與既有紀錄重複，不收錄）")
            continue
        history.setdefault(code, []).append(_history_entry(title, summary))

        entry = {
            "date": date_str,
            "synced_date": today_str,
            "src": src,
            "by": src_name,
            "sent": sent,
            "title": title,
            "summary": summary,
        }
        dkey = make_dedup_key(date_str, title, src_name)

        added_here = False
        for ind_key in code_to_info[code]["industries"]:
            if ind_key == "watchlist":
                continue
            for cp in jsons[ind_key].get("companies", []):
                if str(cp["c"]).strip() == code:
                    existing = cp.setdefault("updates", [])
                    existing_keys = {make_dedup_key(u.get("date", ""), u.get("title", ""), u.get("by", "")) for u in existing}
                    if dkey not in existing_keys:
                        existing.append(entry)
                        existing.sort(key=lambda u: u.get("date", ""), reverse=True)
                        cp["updates"] = existing[:MAX_UPDATES_PER_STOCK]
                        touched_industries.add(ind_key)
                        added_here = True

        if watchlist_obj and isinstance(watchlist_obj.get("companies"), list):
            for cp in watchlist_obj["companies"]:
                if str(cp.get("c", "")).strip() == code:
                    existing = cp.setdefault("updates", [])
                    existing_keys = {make_dedup_key(u.get("date", ""), u.get("title", ""), u.get("by", "")) for u in existing}
                    if dkey not in existing_keys:
                        existing.append(entry)
                        existing.sort(key=lambda u: u.get("date", ""), reverse=True)
                        cp["updates"] = existing[:MAX_UPDATES_PER_STOCK]
                        touched_industries.add("watchlist")
                        added_here = True
        if added_here:
            applied_log.append({
                "code": code,
                "name": code_to_info[code]["name"],
                "industries": code_to_info[code]["industries"],
                **entry,
            })

    if skipped_duplicates:
        print(f"  [去重] 本次跳過重複收錄 {skipped_duplicates} 筆")
    return touched_industries, applied_log, unlisted_updates




def _card_to_industry_company(card: dict, ind_key: str, grp_key: str, updates: list) -> dict:
    """將 AI 研究卡轉換為與 data/*.json 完全一致的產業公司物件格式。"""
    p_val = card.get("p", 80) or 80
    meta = IND_META.get(ind_key, {"l": ind_key, "color": "#0284c7"})
    lo_val = max(0, round(float(p_val) - 5))
    hi_val = min(100, round(float(p_val) + 5))
    return {
        "c": str(card["c"]),
        "n": str(card["n"]),
        "m": str(card.get("m") or "上市"),
        "p": p_val,
        "lo": lo_val,
        "hi": hi_val,
        "q": "a",
        "per": str(card.get("per") or ""),
        "grp": [grp_key or "core"],
        "d": str(card.get("d") or ""),
        "cu": str(card.get("cu") or ""),
        "w": str(card.get("w") or ""),
        "tiles": card.get("tiles") or [],
        "mix": card.get("mix") or [["主要本業", 100]],
        "next": _as_str_list(card.get("next")),
        "xref": [{"k": ind_key, "l": meta["l"], "color": meta["color"], "p": p_val, "d_short": str(card.get("d") or "")[:36]}],
        "moat": str(card.get("moat") or ""),
        "cap": str(card.get("cap") or ""),
        "risk": _as_str_list(card.get("risk")),
        "updates": list(updates),
    }


def auto_enlist_candidates(candidates: list, jsons: dict, code_to_info: dict, name_to_code: dict,
                           wl_obj: dict, client, model_name: str, today_str: str,
                           max_enlist: int = MAX_AUTO_ENLIST_PER_RUN) -> tuple[set, list, list, list]:
    """全自動收編模式：
    1. 針對報告中出現、但尚未收錄的台灣上市櫃／興櫃個股，先查證交所官方簡稱
    2. 連網抓取免費官方月營收＋台灣財經新聞＋整合本次報告內容，由 AI 生成完整 3 欄研究卡並自動判定分類
    3. 若符合現有分類→寫入該產業 data/{ind}.json 與 {ind}.html；若無合適分類→自動新建產業 JSON＋互動 3D HTML
    4. 同時自動加入「我的自選股追蹤」，並將本次報告動態掛上首頁「今日更新資訊」
    回傳：(新增/異動的產業集合, 新增動態明細, 新收編個股摘要列表, 未收編剩餘候選股)
    """
    if not candidates:
        return set(), [], [], []

    # 按股票代號合併同檔多份報告（若漏填代號，自動用公司名稱反查證交所官方清冊）
    grouped = {}
    for item in candidates:
        code = re.sub(r"\.(?:TW|TE)$", "", str(item.get("code", "")).strip(), flags=re.I)
        raw_name = str(item.get("name", "")).strip()
        if not re.fullmatch(r"\d{4,6}", code) and raw_name:
            found_code, _, _ = lookup_twse_by_name(raw_name)
            if found_code:
                code = found_code
                item = dict(item)
                item["code"] = code
        if not re.fullmatch(r"\d{4,6}", code) or code in code_to_info:
            continue
        grouped.setdefault(code, []).append(item)

    if not grouped:
        return set(), [], [], []

    # 優先順序：法說／財報、券商報告優先於一般群組傳聞，同級依報告篇數排序
    def _cand_priority(kv):
        _, rows = kv
        best_tier = min(
            0 if r.get("source_tier") == "法說／財報" else (1 if r.get("source_tier") == "券商報告" else 2)
            for r in rows
        )
        return (best_tier, -len(rows), kv[0])

    ordered = sorted(grouped.items(), key=_cand_priority)
    touched_inds = set()
    enlisted_updates_log = []
    enlisted_stocks_log = []
    leftover_candidates = []

    wl_codes = load_watchlist_txt()
    wl_existing_codes = {str(cp.get("c", "")).strip() for cp in wl_obj.get("companies", [])}
    for c in wl_existing_codes:
        if c not in wl_codes:
            wl_codes.append(c)
    wl_name_map = {str(cp.get("c", "")).strip(): str(cp.get("n", "")).strip() for cp in wl_obj.get("companies", [])}

    enlisted_count = 0

    # 2026-12-29 加速2：收編研究卡平行預抓（原本逐檔串行等 Gemini，是收編最慢的一段）。
    # 先平行研究前 max_enlist+4 檔候選（預留不合產業分類的名額），主迴圈再依原順序
    # 串行套用分類／寫入，入庫規則與不自動建產業設定完全不變。
    _prefetched_cards = {}
    def _prefetch_card(code_rows):
        code, rows = code_rows
        off_name, off_mkt = lookup_twse_official(code)
        if _TWSE_MASTER_CACHE and not off_name:
            return code, None
        # 整理本次報告抽出來的全部 updates
        stock_updates = []
        seen_keys = set()
        report_snippets = []
        for r in rows:
            dt = normalize_date(r.get("date"), today_str)
            src = r.get("source_tier", "市場／群組傳聞")
            if src not in VALID_TIERS:
                src = "市場／群組傳聞"
            src_name = _clean_by(r.get("source_name") or "")
            sent = r.get("sentiment", "中性")
            if sent not in VALID_SENTIMENTS:
                sent = "中性"
            title = str(r.get("title") or "").strip()
            summary = str(r.get("summary") or r.get("reason") or "").strip()
            if not title and summary:
                title = summary[:24]
            if not title or not summary:
                continue
            dk = _norm_content(title) + "|" + _norm_content(summary)[:60]
            if dk in seen_keys:
                continue
            seen_keys.add(dk)
            stock_updates.append({
                "date": dt,
                "synced_date": today_str,
                "src": src,
                "by": src_name,
                "sent": sent,
                "title": title,
                "summary": summary,
            })
            report_snippets.append(f"[{dt} {src_name or src}] {title}：{summary}")

        if not stock_updates:
            return code, None
        stock_updates.sort(key=lambda u: u.get("date", ""), reverse=True)
        try:
            card = research_stock_with_gemini(
                client, model_name, code,
                off_name or str(rows[0].get("name") or "").strip(),
                off_mkt or "上市", today_str,
                existing_updates=stock_updates,
                extra_context="\n".join(report_snippets),
                available_industries_text=format_existing_industries_guide(jsons),
            )
            return code, card
        except Exception as e:
            return code, e

    _prefetch_targets = ordered[: (max_enlist + 4) if max_enlist > 0 else 12]
    if len(_prefetch_targets) > 1 and PARALLEL_WORKERS > 1:
        print(f"  [平行加速] 收編研究卡預抓 {len(_prefetch_targets)} 檔，以 {PARALLEL_WORKERS} 路同時研究")
        with ThreadPoolExecutor(max_workers=PARALLEL_WORKERS) as _ex:
            for _code, _card in _ex.map(_prefetch_card, _prefetch_targets):
                if _card is not None:
                    _prefetched_cards[_code] = _card

    for code, rows in ordered:
        if max_enlist > 0 and enlisted_count >= max_enlist:
            leftover_candidates.extend(rows)
            continue

        off_name, off_mkt = lookup_twse_official(code)
        # 若證交所清冊成功下載（非空），確認代號確為台灣真實掛牌股才自動收編，避免把美股或打錯字收進站內
        if _TWSE_MASTER_CACHE and not off_name:
            print(f"  [略過自動收編] 代號 {code}（{rows[0].get('name', '')}）未見於證交所上市櫃興櫃官方清冊，僅保留於候選名單。")
            leftover_candidates.extend(rows)
            continue

        # 整理本次報告抽出來的全部 updates
        stock_updates = []
        seen_keys = set()
        report_snippets = []
        for r in rows:
            dt = normalize_date(r.get("date"), today_str)
            src = r.get("source_tier", "市場／群組傳聞")
            if src not in VALID_TIERS:
                src = "市場／群組傳聞"
            src_name = _clean_by(r.get("source_name") or "")
            sent = r.get("sentiment", "中性")
            if sent not in VALID_SENTIMENTS:
                sent = "中性"
            title = str(r.get("title") or "").strip()
            summary = str(r.get("summary") or r.get("reason") or "").strip()
            if not title and summary:
                title = summary[:24]
            if not title or not summary:
                continue
            dk = _norm_content(title) + "|" + _norm_content(summary)[:60]
            if dk in seen_keys:
                continue
            seen_keys.add(dk)
            stock_updates.append({
                "date": dt,
                "synced_date": today_str,
                "src": src,
                "by": src_name,
                "sent": sent,
                "title": title,
                "summary": summary,
            })
            report_snippets.append(f"[{dt} {src_name or src}] {title}：{summary}")

        if not stock_updates:
            leftover_candidates.extend(rows)
            continue

        stock_updates.sort(key=lambda u: u.get("date", ""), reverse=True)
        label_txt = f"{code} {off_name or rows[0].get('name', '')} ({off_mkt or '台股'})"
        print(f"\n  ★ [全自動收編 {enlisted_count + 1}/{min(len(ordered), max_enlist if max_enlist > 0 else len(ordered))}] 發現清單外新標的：{label_txt}")

        ind_guide = format_existing_industries_guide(jsons)
        try:
            if code in _prefetched_cards:
                card = _prefetched_cards.pop(code)
                if isinstance(card, Exception):
                    raise card
            else:
                card = research_stock_with_gemini(
                    client,
                    model_name,
                    code,
                    off_name or str(rows[0].get("name") or "").strip(),
                    off_mkt or "上市",
                    today_str,
                    existing_updates=stock_updates,
                    extra_context="\n".join(report_snippets),
                    available_industries_text=ind_guide,
                )
        except Exception as e:
            print(f"    [收編中斷保護] {label_txt} 連網研究暫時失敗：{e}，已保留於候選名單。")
            leftover_candidates.extend(rows)
            if "429" in str(e).lower() or "resource_exhausted" in str(e).lower():
                print("    [收編中斷保護] 偵測到免費額度受限，停止本輪後續自動收編，先保存目前已完成成果。")
                idx_pos = ordered.index((code, rows))
                for _, rem_rows in ordered[idx_pos + 1:]:
                    leftover_candidates.extend(rem_rows)
                break
            continue

        cls_info = card.pop("_classify", {}) or {}
        assigned = (cls_info.get("assigned_industry") or str(rows[0].get("suggested_industry") or "")).strip().lower()
        created_new_ind = False

        if assigned in jsons:
            target_ind = assigned
            target_meta = IND_META.get(target_ind, {"l": target_ind, "color": "#0284c7"})
            # 確保次族群存在於該產業 groups（若該產業有 groups 定義）
            grp_key = re.sub(r"[^a-z0-9]+", "", str(cls_info.get("group_key") or "").lower())[:10]
            existing_grps = jsons[target_ind].get("groups")
            if isinstance(existing_grps, list) and existing_grps:
                valid_gks = [g.get("k") for g in existing_grps if isinstance(g, dict) and g.get("k")]
                if grp_key not in valid_gks:
                    grp_key = valid_gks[0] if valid_gks else "core"
            else:
                grp_key = grp_key or "core"
            print(f"    → 自動歸類至現有產業：【{target_meta['l']}（{target_ind}）】")
        else:
            # 額外自動生成全新產業分類！
            raw_new_key = cls_info.get("new_industry_key") or str(rows[0].get("new_industry_key") or "")
            new_lbl = (
                cls_info.get("new_industry_label")
                or str(rows[0].get("new_industry_label") or "")
                or str(card.get("theme") or "新興產業")
            ).strip()[:10]
            # 先檢查現有產業是否已有相同中文名稱，避免重複建同義分類
            dup_key = next((k for k, v in IND_META.items() if k in jsons and v.get("l") == new_lbl), None)
            if dup_key:
                target_ind = dup_key
                target_meta = IND_META[target_ind]
                grp_key = (jsons[target_ind].get("groups") or [{"k": "core"}])[0].get("k", "core")
                print(f"    → 自動對應至既有產業：【{target_meta['l']}（{target_ind}）】")
            elif not ALLOW_AUTO_CREATE_INDUSTRY:
                # Wu 2026-12-24：禁止自動新增產業，保留候選供人工決定
                print(f"    → 不屬於現有產業（建議新產業：{new_lbl}），依設定不自動建立，保留於候選名單。")
                leftover_candidates.extend(rows)
                continue
            else:
                target_ind = sanitize_industry_key(raw_new_key, new_lbl)
                while target_ind in jsons or target_ind in RESERVED_IND_KEYS:
                    target_ind = sanitize_industry_key(target_ind + "x", new_lbl)
                new_color = pick_next_industry_color()
                grp_key = re.sub(r"[^a-z0-9]+", "", str(cls_info.get("group_key") or "core").lower())[:10] or "core"
                grp_lbl = str(cls_info.get("group_label") or f"{new_lbl}核心股").strip()[:10]
                save_ind_meta_entry(target_ind, new_lbl, new_color)
                target_meta = IND_META[target_ind]
                jsons[target_ind] = {
                    "key": target_ind,
                    "label": new_lbl,
                    "color": new_color,
                    "eyebrow": cls_info.get("new_industry_eyebrow") or f"2026–2028 {new_lbl}產業追蹤",
                    "title": cls_info.get("new_industry_title") or f"{new_lbl}：核心台股與基本面追蹤",
                    "desc": cls_info.get("new_industry_desc") or f"系統自動建立之 {new_lbl} 產業分類，持續收錄相關台股深度研究卡與最新法人報告動態。",
                    "kpis": [
                        {"label": "主力與新切入發展", "val": "公司卡逐家標明"},
                        {"label": "核心追蹤重點", "val": "毛利率／資本支出／營收YoY"},
                    ],
                    "groups": [
                        {"k": grp_key, "l": grp_lbl, "color": new_color, "desc": f"{new_lbl}核心受惠標的"},
                    ],
                    "companies": [],
                }
                created_new_ind = True
                print(f"    → 無相符現有分類，已自動建立全新產業：【{new_lbl}（{target_ind}）】")

        # 寫入產業 JSON 記憶體物件
        ind_comp = _card_to_industry_company(card, target_ind, grp_key, stock_updates)
        jsons[target_ind].setdefault("companies", []).append(ind_comp)
        touched_inds.add(target_ind)

        # 更新記憶體清冊（讓同一輪後續或日誌一致）
        code_to_info[code] = {"name": card["n"], "industries": [target_ind]}
        name_to_code[card["n"]] = code

        # 已停用自動加入自選股（自選追蹤僅保留手動輸入）

        for u in stock_updates:
            enlisted_updates_log.append({
                "code": code,
                "name": card["n"],
                "industries": [target_ind],
                **u,
            })
        enlisted_stocks_log.append({
            "code": code,
            "name": card["n"],
            "industry": target_ind,
            "industry_label": target_meta["l"],
            "created_new_industry": created_new_ind,
            "updates_count": len(stock_updates),
        })
        enlisted_count += 1
        print(f"    ✓ 完成收編：{code} {card['n']} → 已寫入【{target_meta['l']}】＋【首頁今日更新（{len(stock_updates)} 筆）】")


    return touched_inds, enlisted_updates_log, enlisted_stocks_log, leftover_candidates


def save_candidates(new_candidates: list, code_to_info: dict, today_str: str):
    if not new_candidates:
        return 0
    existing = []
    if CANDIDATES_JSON.is_file():
        try:
            existing = json.loads(CANDIDATES_JSON.read_text(encoding="utf-8"))
        except Exception:
            existing = []

    seen = {(str(x.get("code", "")).strip(), normalize_date(x.get("date"), today_str)) for x in existing}
    added = 0
    for c in new_candidates:
        code = str(c.get("code", "")).strip()
        if not re.fullmatch(r"\d{4,6}", code) or code in code_to_info:
            continue
        dt = normalize_date(c.get("date"), today_str)
        if (code, dt) in seen:
            continue
        seen.add((code, dt))
        existing.append({
            "code": code,
            "name": str(c.get("name", "")).strip(),
            "suggested_industry": str(c.get("suggested_industry", "")).strip(),
            "date": dt,
            "source_tier": c.get("source_tier", "市場／群組傳聞"),
            "source_name": str(c.get("source_name") or "").strip(),
            "reason": str(c.get("reason", "")).strip(),
        })
        added += 1

    if added == 0:
        return 0

    existing.sort(key=lambda x: x.get("date", ""), reverse=True)
    CANDIDATES_JSON.write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")

    md_lines = [
        "# 待審核候選個股清單（尚未納入 tech-map 490 檔）",
        "",
        "| 日期 | 代號 | 名稱 | 建議產業 | 來源分級 | 具體來源 | 情報重點與納入理由 |",
        "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for x in existing:
        reason_clean = x["reason"].replace("|", "｜").replace("\n", " ")
        by_clean = str(x.get("source_name") or "—").replace("|", "｜")
        md_lines.append(
            f"| {x['date']} | {x['code']} | {x['name']} | {x['suggested_industry']} | {x['source_tier']} | {by_clean} | {reason_clean} |"
        )
    CANDIDATES_MD.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return added


def write_sync_log(applied_log: list, processed_files: list[Path], cand_added: int) -> Path:
    LOG_DIR.mkdir(exist_ok=True)
    ts = now_tw().strftime("%Y-%m-%d_%H%M%S")
    log_path = LOG_DIR / f"sync_{ts}.md"
    lines = [
        f"# LINE 情報同步紀錄（{ts}）",
        "",
        f"- 處理檔案數：{len(processed_files)} 份（{', '.join(p.name for p in processed_files)}）",
        f"- 新增個股動態：{len(applied_log)} 筆",
        f"- 新增待審核候選股：{cand_added} 筆",
        "",
        "## 更新明細",
        "",
    ]
    if not applied_log:
        lines.append("（本次檔案無符合條件的新增個股基本面動態）")
    else:
        for row in applied_log:
            inds = ", ".join(row["industries"])
            by_part = f"｜{row['by']}" if row.get("by") else ""
            lines.append(
                f"- **[{row['date']}] {row['code']} {row['name']}**（`{inds}`｜{row['src']}{by_part}｜{row['sent']}）"
                f"：{row['title']} — {row['summary']}"
            )
    log_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return log_path


def archive_inbox_files(files: list[Path], today_str: str):
    target_dir = DONE_DIR / today_str
    target_dir.mkdir(parents=True, exist_ok=True)
    for f in files:
        dest = target_dir / f.name
        if dest.exists():
            stem, suf = f.stem, f.suffix
            dest = target_dir / f"{stem}_{now_tw().strftime('%H%M%S')}{suf}"
        shutil.move(str(f), str(dest))



def _git(args):
    return subprocess.run(["git", *args], cwd=str(ROOT_DIR), capture_output=True,
                          text=True, encoding="utf-8", errors="replace")

def _heal_detached_head():
    """rebase 衝突會停在 detached HEAD 並留下衝突標記；中止 rebase 回到 main 分支自癒。"""
    if not (ROOT_DIR / ".git").exists():
        return
    if _git(["symbolic-ref", "-q", "HEAD"]).returncode == 0:
        return
    print("[自癒] 偵測到 detached HEAD（前次 rebase 衝突），中止 rebase 並回到 main...")
    _git(["rebase", "--abort"])
    _git(["merge", "--abort"])
    _git(["checkout", "main"])

def _resolve_merge_conflicts() -> bool:
    """merge origin/main 衝突時：latest_updates 取兩邊聯集去重，其餘檔案取雲端版（線上為準）。"""
    unmerged = [l.strip() for l in _git(["diff", "--name-only", "--diff-filter=U"]).stdout.splitlines() if l.strip()]
    if not unmerged:
        return False
    for rel in unmerged:
        fp = ROOT_DIR / rel
        if rel.replace("\\", "/").endswith("data/latest_updates.json"):
            try:
                sides = {"head": [], "desk": []}; state = None
                for line in fp.read_text(encoding="utf-8").splitlines(True):
                    if line.startswith("<<<<<<<"): state = "head"; continue
                    if line.startswith("=======") and state == "head": state = "desk"; continue
                    if line.startswith(">>>>>>>") and state == "desk": state = None; continue
                    if state: sides[state].append(line)
                    else: sides["head"].append(line); sides["desk"].append(line)
                seen, merged = set(), []
                for side in ("head", "desk"):
                    for u in json.loads("".join(sides[side])).get("updates", []):
                        k = (u.get("code", ""), re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", (u.get("title") or "").lower()))
                        if k not in seen and not _is_new_category_announcement(u): seen.add(k); merged.append(_clean_update_entry(u))
                merged.sort(key=lambda u: u.get("date", ""), reverse=True)
                fp.write_text(json.dumps({"last_sync": now_tw().strftime("%Y-%m-%d %H:%M"),
                                          "count": len(merged), "updates": merged},
                                         ensure_ascii=False, indent=1), encoding="utf-8")
                print(f"[自癒] latest_updates 衝突已取聯集 {len(merged)} 筆")
                continue
            except Exception as e:
                print(f"[自癒] latest_updates 聯集失敗（{e}），改取雲端版")
        _git(["checkout", "--theirs", "--", rel])
    _git(["add", "-A"])
    return _git(["commit", "--no-edit"]).returncode == 0

def git_pull_latest():
    """在本機修改檔案前先拉取雲端最新進度（例如手機透過 GitHub Actions 新增的自選股），避免衝突。"""
    if os.environ.get("GITHUB_ACTIONS") == "true" or not (ROOT_DIR / ".git").exists():
        return
    env = dict(os.environ)
    env["GIT_TERMINAL_PROMPT"] = "0"
    chk = subprocess.run(["git", "remote", "get-url", "origin"], cwd=str(ROOT_DIR), capture_output=True, text=True, env=env)
    if chk.returncode != 0 or not chk.stdout.strip():
        return
    _heal_detached_head()
    print("同步雲端最新進度（git pull --rebase --autostash origin main）...")
    res = subprocess.run(
        ["git", "pull", "--rebase", "--autostash", "origin", "main"],
        cwd=str(ROOT_DIR), capture_output=True, text=True, encoding="utf-8", errors="replace", env=env
    )
    if res.returncode == 0:
        out = (res.stdout or "").strip()
        if out and "already up to date" not in out.lower():
            print("  " + out.replace("\n", "\n  "))
    else:
        print("  [提醒] 無法自動拉取雲端（可能離線或首次推送），將直接以本機進度繼續。")
        _heal_detached_head()


def detect_github_repo_from_git():
    """從本機 git remote origin 自動偵測 GitHub 帳號與專案名稱，改名後也能自動對齊網頁按鈕。"""
    if not (ROOT_DIR / ".git").exists():
        return None
    res = subprocess.run(["git", "remote", "get-url", "origin"], cwd=str(ROOT_DIR), capture_output=True, text=True)
    if res.returncode != 0:
        return None
    url = (res.stdout or "").strip()
    m = re.search(r"github\.com[:/]([^/]+)/([^/.]+)(?:\.git)?$", url, re.I)
    if m:
        return {"owner": m.group(1), "repo": m.group(2)}
    return None


def git_push_updates(today_str: str, count: int):
    _heal_detached_head()
    add_targets = ["data", "*.html", ".gitignore"]
    for extra in ("sync_line_updates.py", ".github"):  # my_watchlist.txt 本機保存，不推送（Wu 2026-12-30）
        if (ROOT_DIR / extra).exists():
            add_targets.append(extra)

    # 自選股檔案只放本機：若曾被追蹤，取消追蹤（本機檔案保留）
    subprocess.run(["git", "rm", "--cached", "-q", "--ignore-unmatch",
                    "data/watchlist.json", "my_watchlist.txt", "watchlist_local.json",
                    ".github/workflows/watchlist_cloud.yml"],
                   cwd=str(ROOT_DIR), capture_output=True, text=True)
    print(f"執行：git add {' '.join(add_targets)}")
    add_res = subprocess.run(["git", "add", *add_targets], cwd=str(ROOT_DIR),
                             capture_output=True, text=True, encoding="utf-8", errors="replace")
    if add_res.returncode != 0:
        raise RuntimeError(f"Git 指令失敗：git add\n{add_res.stderr}")
    # 無 staged 變更就跳過 commit（untracked 檔案不在 add 路徑內時 git 會回
    # "nothing added to commit but untracked files present"，不是錯誤）
    staged = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=str(ROOT_DIR))
    if staged.returncode == 0:
        print("沒有檔案變動需要提交，仍檢查是否有未推送的 commit。")
    else:
        cmd = ["git", "commit", "-m", f"chore: sync {count} tech-map updates ({today_str})"]
        print(f"執行：{' '.join(cmd)}")
        res = subprocess.run(cmd, cwd=str(ROOT_DIR), capture_output=True, text=True, encoding="utf-8", errors="replace")
        if res.stdout.strip():
            print(res.stdout.strip())
        if res.returncode != 0:
            out_low = (res.stdout + res.stderr).lower()
            if "nothing to commit" in out_low or "nothing added to commit" in out_low:
                print("沒有檔案變動需要提交，仍檢查是否有未推送的 commit。")
            else:
                raise RuntimeError(f"Git 指令失敗：{' '.join(cmd)}\n{res.stderr}")

    print("執行：git push origin main")
    push_res = _git(["push", "origin", "main"])
    if push_res.returncode != 0:
        err_low = (push_res.stdout + push_res.stderr).lower()
        if "rejected" in err_low or "fetch first" in err_low or "non-fast-forward" in err_low:
            print("偵測到雲端有較新提交，自動合併後重新推送...")
            pull_res = _git(["pull", "--rebase", "--autostash", "origin", "main"])
            if pull_res.returncode != 0:
                # rebase 衝突會停在 detached HEAD：中止後改 merge，衝突自動解（latest 聯集、其餘取雲端）
                print("[自癒] rebase 衝突，改以 merge 合併雲端...")
                _heal_detached_head()
                _git(["fetch", "origin", "main"])
                merge_res = _git(["merge", "--no-edit", "origin/main"])
                if merge_res.returncode != 0:
                    _resolve_merge_conflicts()
            push_res = _git(["push", "origin", "main"])
    if push_res.stdout.strip():
        print(push_res.stdout.strip())
    if push_res.returncode != 0:
        raise RuntimeError(f"Git 推送失敗：\n{push_res.stderr}")


# ================= 主程式入口 =================


def prune_enlisted_candidates(code_to_info: dict = None, quiet: bool = False) -> int:
    """防呆：自動比對 data/*.json，清掉已正式入站或重複的候選股，並同步更新 candidates_review.json / .md。"""
    if not CANDIDATES_JSON.is_file():
        return 0
    try:
        existing = json.loads(CANDIDATES_JSON.read_text(encoding="utf-8-sig"))
    except Exception:
        return 0
    if not isinstance(existing, list):
        return 0

    skip_files = set(globals().get("NON_INDUSTRY_JSONS", set())) | {"latest_updates.json", "watchlist.json"}
    in_site = set(code_to_info.keys()) if isinstance(code_to_info, dict) else set()
    if DATA_DIR.is_dir():
        for jf in DATA_DIR.glob("*.json"):
            if jf.name in skip_files:
                continue
            try:
                obj = json.loads(jf.read_text(encoding="utf-8-sig"))
                for cp in obj.get("companies", []):
                    c = str(cp.get("c", "")).strip()
                    if c:
                        in_site.add(c)
            except Exception:
                pass

    kept, removed = [], []
    seen_codes = set()
    for item in existing:
        code = str(item.get("code", "")).strip()
        if code and (code in in_site or code in seen_codes):
            removed.append(item)
            continue
        if code:
            seen_codes.add(code)
        kept.append(item)

    if not removed:
        return 0

    kept.sort(key=lambda x: x.get("date", ""), reverse=True)
    CANDIDATES_JSON.write_text(json.dumps(kept, ensure_ascii=False, indent=2), encoding="utf-8")

    md_lines = [
        "# 待審核候選個股清單（尚未納入 tech-map 站內清單）",
        "",
        "| 日期 | 代號 | 名稱 | 建議產業 | 來源分級 | 情報重點與納入理由 |",
        "| :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for x in kept:
        reason_clean = str(x.get("reason", "")).replace("|", "｜").replace("\n", " ")
        md_lines.append(
            f"| {x.get('date', '')} | {x.get('code', '')} | {x.get('name', '')} | "
            f"{x.get('suggested_industry', '')} | {x.get('source_tier', '')} | {reason_clean} |"
        )
    CANDIDATES_MD.write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    if not quiet:
        tags = ", ".join(f"{r.get('code', '')} {r.get('name', '')}".strip() for r in removed)
        print(f"  [候選股防呆] 已自動清掉 {len(removed)} 筆已入站／重複候選股：{tags}")
    return len(removed)



# === OPTION1_WATCHLIST_ENLIST_START ===
def _extract_watchlist_ind_assignments(argv: list[str]) -> tuple[list[str], dict[str, str], bool]:
    """預解析 --add-watch 內的 CODE:IND 與 --ind 參數，回傳 (清理後 argv, {code: ind}, withheld_push)。"""
    assign_map: dict[str, str] = {}
    global_ind = ""
    cleaned: list[str] = []
    i = 0
    in_add_watch = False
    add_codes: list[str] = []
    has_push = False

    while i < len(argv):
        tok = argv[i]
        if tok == "--ind" and i + 1 < len(argv):
            global_ind = str(argv[i + 1]).strip().lower()
            i += 2
            continue
        if tok.startswith("--ind="):
            global_ind = tok.split("=", 1)[1].strip().lower()
            i += 1
            continue
        if tok == "--push":
            has_push = True
            cleaned.append(tok)
            i += 1
            continue
        if tok == "--add-watch":
            in_add_watch = True
            cleaned.append(tok)
            i += 1
            continue
        if tok.startswith("--"):
            in_add_watch = False
            cleaned.append(tok)
            i += 1
            continue
        if in_add_watch:
            m = re.match(r"^(\d{4,6})(?::([a-zA-Z0-9_-]+))?$", tok.strip())
            if m:
                code = m.group(1)
                ind = (m.group(2) or "").strip().lower()
                add_codes.append(code)
                if ind:
                    assign_map[code] = ind
                cleaned.append(code)
                i += 1
                continue
        cleaned.append(tok)
        i += 1

    if global_ind:
        for code in add_codes:
            assign_map.setdefault(code, global_ind)

    withheld_push = False
    if assign_map and has_push and "--dry-run" not in cleaned:
        cleaned = [x for x in cleaned if x != "--push"]
        withheld_push = True

    return cleaned, assign_map, withheld_push


def _pick_group_for_enlist(ind_obj: dict, card: dict):
    comps = ind_obj.get("companies", [])
    groups = ind_obj.get("groups", {})
    grp_is_list = bool(comps) and isinstance(comps[0].get("grp"), list)

    non_all = []
    if isinstance(groups, dict):
        non_all = [(str(k), str(v)) for k, v in groups.items() if str(k) != "all"]

    chosen = ""
    blob = f"{card.get('theme', '')} {card.get('d', '')} {card.get('w', '')}"
    best_score = 0
    for gk, gv in non_all:
        tokens = re.findall(r"[\u4e00-\u9fff]{2,}|[A-Za-z0-9]{2,}", gv)
        score = sum(1 for t in tokens if t.lower() in blob.lower())
        if score > best_score:
            best_score = score
            chosen = gk
    if not chosen and non_all:
        chosen = non_all[-1][0]
    if not chosen and comps:
        g0 = comps[0].get("grp")
        if isinstance(g0, list) and g0:
            chosen = str(g0[0])
        elif isinstance(g0, str):
            chosen = g0

    if grp_is_list:
        return [chosen] if chosen else []
    return chosen


def _adapt_mix_for_industry(ind_obj: dict, raw_mix) -> list:
    comps = ind_obj.get("companies", [])
    wants_pair_list = True
    for cp in comps:
        mx = cp.get("mix")
        if isinstance(mx, list) and mx:
            wants_pair_list = isinstance(mx[0], list)
            break

    pairs = []
    if isinstance(raw_mix, list):
        for item in raw_mix:
            if isinstance(item, (list, tuple)) and len(item) >= 2:
                try:
                    pairs.append((str(item[0]), int(round(float(item[1])))))
                except Exception:
                    pairs.append((str(item[0]), 0))
            elif isinstance(item, dict):
                lbl = str(item.get("label") or item.get("l") or item.get("name") or "")
                val = item.get("pct", item.get("v", item.get("value", 0)))
                try:
                    num = int(round(float(re.sub(r"[^0-9.]", "", str(val)) or 0)))
                except Exception:
                    num = 0
                if lbl:
                    pairs.append((lbl, num))
    if not pairs:
        return []
    if wants_pair_list:
        return [[a, b] for a, b in pairs]
    return [{"label": a, "pct": b} for a, b in pairs]


def _update_index_industries_payload(jsons: dict):
    idx_path = ROOT_DIR / "index.html"
    if not idx_path.is_file():
        return
    html = idx_path.read_text(encoding="utf-8-sig")
    m = re.search(r"const\s+INDUSTRIES\s*=\s*\[", html)
    if not m:
        return
    start = m.start()
    br_start = html.find("[", start)
    depth = 0
    in_str = None
    escaped = False
    i = br_start
    n = len(html)
    end_idx = None
    while i < n:
        ch = html[i]
        if in_str:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == in_str:
                in_str = None
        else:
            if ch in ("'", '"', "`"):
                in_str = ch
            elif ch == "[":
                depth += 1
            elif ch == "]":
                depth -= 1
                if depth == 0:
                    end_idx = i + 1
                    break
        i += 1
    if end_idx is None:
        return

    try:
        ind_arr = json.loads(html[br_start:end_idx])
    except Exception:
        return

    changed = False
    for entry in ind_arr:
        k = str(entry.get("key", "")).strip()
        if k in jsons:
            comps = sorted(jsons[k].get("companies", []), key=lambda x: float(x.get("p", 0) or 0), reverse=True)
            entry["count"] = len(comps)
            entry["top"] = [{"c": x.get("c", ""), "n": x.get("n", ""), "p": x.get("p", 0)} for x in comps[:4]]
            entry["all_stocks"] = [
                {"c": x.get("c", ""), "n": x.get("n", ""), "p": x.get("p", 0), "d": x.get("d", ""), "cu": x.get("cu", "")}
                for x in comps
            ]
            changed = True

    if changed:
        payload = json.dumps(ind_arr, ensure_ascii=False).replace("</script>", "<\\/script>")
        html = html[:br_start] + payload + html[end_idx:]
        idx_path.write_text(html, encoding="utf-8")


def enlist_watchlist_to_industry(assign_map: dict[str, str]) -> int:
    if not assign_map:
        return 0

    jsons, _, _ = load_roster()
    wl_obj = load_watchlist_json()
    wl_companies = wl_obj.get("companies", []) if isinstance(wl_obj, dict) else []
    wl_by_code = {str(cp.get("c", "")).strip(): cp for cp in wl_companies if isinstance(cp, dict)}

    touched_inds: set[str] = set()
    enlisted_codes: list[str] = []

    for code, target_ind in assign_map.items():
        if target_ind not in jsons:
            valid_keys = ", ".join(sorted(jsons.keys()))
            print(f"  [指定入庫略過] 找不到既有產業代碼 '{target_ind}'（不自動建新分類；可用代碼：{valid_keys}）")
            continue

        ind_obj = jsons[target_ind]
        comps = ind_obj.setdefault("companies", [])
        if any(str(cp.get("c", "")).strip() == code for cp in comps):
            ind_lbl = IND_META.get(target_ind, {"l": target_ind})["l"]
            print(f"  [指定入庫] {code} 已存在於 {target_ind}（{ind_lbl}），維持原有資料。")
            enlisted_codes.append(code)
            continue

        src_card = wl_by_code.get(code)
        if src_card is None:
            for ok, oobj in jsons.items():
                found = next((cp for cp in oobj.get("companies", []) if str(cp.get("c", "")).strip() == code), None)
                if found:
                    src_card = found
                    break
        if src_card is None:
            print(f"  [指定入庫略過] 找不到 {code} 的研究卡資料（可能研究未完成）。")
            continue

        p_val = src_card.get("p", 50)
        try:
            p_num = int(round(float(p_val)))
        except Exception:
            p_num = 50
        lo = src_card.get("lo", max(0, p_num - 6))
        hi = src_card.get("hi", min(100, p_num + 6))

        new_cp = {
            "c": code,
            "n": str(src_card.get("n") or code),
            "m": str(src_card.get("m") or "台股"),
            "p": p_num,
            "lo": lo,
            "hi": hi,
            "q": str(src_card.get("q") or "b"),
            "per": str(src_card.get("per") or ""),
            "grp": _pick_group_for_enlist(ind_obj, src_card),
            "d": str(src_card.get("d") or ""),
            "cu": str(src_card.get("cu") or ""),
            "w": str(src_card.get("w") or ""),
            "tiles": src_card.get("tiles") if isinstance(src_card.get("tiles"), list) else [],
            "mix": _adapt_mix_for_industry(ind_obj, src_card.get("mix")),
            "next": src_card.get("next") if isinstance(src_card.get("next"), list) else [],
            "moat": str(src_card.get("moat") or ""),
            "cap": str(src_card.get("cap") or ""),
            "risk": src_card.get("risk") if isinstance(src_card.get("risk"), list) else [],
            "xref": [],
            "updates": list(src_card.get("updates") or []),
        }
        comps.append(new_cp)
        comps.sort(key=lambda x: float(x.get("p", 0) or 0), reverse=True)
        touched_inds.add(target_ind)
        enlisted_codes.append(code)

        appear = []
        for ik, iobj in jsons.items():
            for cp in iobj.get("companies", []):
                if str(cp.get("c", "")).strip() == code:
                    meta = IND_META.get(ik, {"l": ik, "color": "#475569"})
                    d_txt = str(cp.get("d", "")).strip()
                    appear.append({
                        "k": ik,
                        "l": meta["l"],
                        "color": meta["color"],
                        "p": cp.get("p", 0),
                        "d_short": d_txt.split("、")[0][:24] if d_txt else meta["l"],
                    })
        appear.sort(key=lambda x: (-float(x.get("p", 0) or 0), x["k"]))
        for ik, iobj in jsons.items():
            meta = IND_META.get(ik, {"l": ik, "color": "#475569"})
            for cp in iobj.get("companies", []):
                if str(cp.get("c", "")).strip() == code:
                    cp["xref"] = [dict(x) for x in appear]
                    others = [x["l"] for x in appear if x["k"] != ik]
                    for tl in (cp.get("tiles") or []):
                        if isinstance(tl, dict) and tl.get("l") == "跨產業版圖":
                            if len(appear) >= 2:
                                tl["v"] = f"橫跨 {len(appear)} 大產業"
                                tl["s"] = f"並涉足 {'、'.join(others[:2])}" + (" 等" if len(others) > 2 else "")
                            else:
                                tl["v"] = "單一核心賽道"
                                tl["s"] = f"聚焦「{meta['l']}」"
                    touched_inds.add(ik)

        ind_lbl = IND_META.get(target_ind, {"l": target_ind})["l"]
        print(f"  [指定入庫] {code} {new_cp['n']} 已正式加入 {target_ind}（{ind_lbl}）並更新 {target_ind}.html")

    if not touched_inds:
        return 0

    for ik in sorted(touched_inds):
        (DATA_DIR / f"{ik}.json").write_text(json.dumps(jsons[ik], ensure_ascii=False, indent=2), encoding="utf-8")
        embed_json_into_html(ik, jsons[ik])

    if isinstance(wl_obj, dict) and isinstance(wl_obj.get("companies"), list):
        new_wl = []
        for cp in wl_obj["companies"]:
            c = str(cp.get("c", "")).strip()
            if c in enlisted_codes:
                rebuilt = build_watchlist_card_from_db(c, jsons, cp.get("updates"))
                new_wl.append(rebuilt if rebuilt else cp)
            else:
                new_wl.append(cp)
        wl_obj["companies"] = new_wl

    _update_index_industries_payload(jsons)
    save_watchlist_and_inject_index(wl_obj)
    sync_index_html(jsons, wl_obj)
    return len(enlisted_codes)
# === OPTION1_WATCHLIST_ENLIST_END ===

def main():
    parser = argparse.ArgumentParser(description="tech-map LINE 群組情報自動同步工具")
    parser.add_argument("--dry-run", action="store_true", help="僅預覽擷取結果，不寫入檔案也不移動 inbox")
    parser.add_argument("--days", type=int, default=DEFAULT_LINE_DAYS, metavar="N", help=f"LINE 聊天紀錄僅分析最近 N 天（預設 {DEFAULT_LINE_DAYS} 天；填 0 表示分析全部歷史）")
    parser.add_argument("--batch-images", type=int, default=IMAGE_BATCH_SIZE, metavar="N", help=f"每次 API 請求合併分析的圖片張數（預設 {IMAGE_BATCH_SIZE} 張，節省額度）")
    parser.add_argument("--no-auto-enlist", action="store_true", help="關閉全自動收編模式（清單外個股僅存 candidates_review.md）")
    parser.add_argument("--max-enlist", type=int, default=MAX_AUTO_ENLIST_PER_RUN, metavar="N", help=f"單次執行最多自動收編的新標的檔數（預設 {MAX_AUTO_ENLIST_PER_RUN} 檔，保護免費額度）")
    parser.add_argument("--push", action="store_true", help="更新完畢後自動 git commit 並 git push 上 GitHub Pages")
    parser.add_argument("--upgrade-ui-only", action="store_true", help="僅升級 18 頁 HTML 加入動態時間軸 UI，不呼叫 API")
    parser.add_argument("--sync-index-only", action="store_true", help="僅把目前 data/*.json 的所有動態重新彙整寫入 index.html 今日更新看板，不呼叫 API")
    parser.add_argument("--apply-theme", action="store_true", help="將首頁與全部 18 份產業頁升級為低眩光深炭終端風格（含深炭／暖岩／淺色切換器），不遺失任何既有資料")
    parser.add_argument("--add-watch", nargs="+", metavar="CODE", help="新增自選股代號（可多檔），庫內自動連動，庫外由 AI 連網查最新資料補齊研究卡")
    parser.add_argument("--remove-watch", nargs="+", metavar="CODE", help="從自選股清單移除指定代號")
    parser.add_argument("--sync-watch", action="store_true", help="同步 my_watchlist.txt 與自選股看板，自動補齊尚未研究的新代號")
    parser.add_argument("--refresh-watch", action="store_true", help="強制用最新 Google 搜尋資料重查所有 AI 研究自選股")
    parser.add_argument("--ind", default="", metavar="IND", help="搭配 --add-watch 指定同步歸入的既有產業代碼（如 edg、odm、cpo；留空僅放自選看板）")
    args = parser.parse_args()
    _heal_detached_head()

    if not DATA_DIR.is_dir() or not list(DATA_DIR.glob("*.json")):
        print(f"[錯誤] 找不到 {DATA_DIR}/*.json，請把此腳本放在 tech-map 專案根目錄執行！")
        sys.exit(1)

    INBOX_DIR.mkdir(exist_ok=True)

    if args.upgrade_ui_only:
        n = upgrade_all_htmls()
        print(f"已完成 HTML 模板升級：更新 {n} 份產業頁面（支援顯示最新動態追蹤區塊）。")
        return

    if args.sync_index_only:
        if args.push:
            git_pull_latest()
        upgrade_all_htmls()
        jsons, _, _ = load_roster()
        wl_obj = load_watchlist_json()
        save_watchlist_and_inject_index(wl_obj)
        cnt = sync_index_html(jsons, wl_obj)
        print(f"已重新彙整首頁今日更新看板（同股歸類單行版，共 {cnt} 筆動態）與自選股看板（{len(wl_obj.get('companies', []))} 檔）。")
        if args.push:
            today_str = now_tw().strftime("%Y-%m-%d")
            print("\n開始推送新版首頁至 GitHub Pages...")
            git_push_updates(today_str, max(cnt, 1))
            print("部署指令完成！約 1～2 分鐘後重新整理網站即可看到同股歸類單行版面。")
        return

    if args.apply_theme:
        git_pull_latest()
        upgrade_all_htmls()
        n_themed = apply_theme_all()
        jsons, _, _ = load_roster()
        wl_obj = load_watchlist_json()
        save_watchlist_and_inject_index(wl_obj)
        cnt = sync_index_html(jsons, wl_obj)
        print(f"已完成低眩光風格升級：共套用 {n_themed} 份網頁（預設深炭終端，頂部列可一鍵切換 深炭／暖岩／淺色）。")
        print(f"已保留並同步全部資料：自選股 {len(wl_obj.get('companies', []))} 檔、最新動態 {cnt} 筆。")
        if args.push:
            today_str = now_tw().strftime("%Y-%m-%d")
            print("\n開始推送新配色網站至 GitHub Pages...")
            git_push_updates(today_str, max(n_themed, 1))
            print("部署指令完成！約 1～2 分鐘後重新整理網站即可看到低眩光深炭新風格。")
        return

    load_dotenv(ROOT_DIR / ".env")
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    model_name = os.environ.get("GEMINI_MODEL", "gemini-4-hydrogen").strip()
    today_str = now_tw().strftime("%Y-%m-%d")

    def _make_gemini_client():
        if not api_key or api_key == "請貼上你的_Gemini_API_Key":
            print("[錯誤] 尚未設定 GEMINI_API_KEY！請先將金鑰填入 .env 檔。")
            sys.exit(1)
        try:
            from google import genai
        except ImportError:
            print("[錯誤] 尚未安裝新版 Gemini SDK，請先執行：pip install -U google-genai")
            sys.exit(1)
        return genai.Client(api_key=api_key)

    if args.add_watch or args.remove_watch or args.sync_watch or args.refresh_watch:
        git_pull_latest()
        jsons, _, _ = load_roster()
        add_codes = parse_watch_codes_from_args(args.add_watch or [])
        rm_codes = parse_watch_codes_from_args(args.remove_watch or [])
        if args.add_watch and not add_codes:
            print("[錯誤] 未偵測到有效的 4–6 碼台股代號，請重新輸入（例如 2603 2330）。")
            sys.exit(1)

        existing_wl = load_watchlist_json()
        existing_wl_codes = {str(cp.get("c", "")).strip() for cp in existing_wl.get("companies", [])}
        db_codes = {str(cp.get("c", "")).strip() for obj in jsons.values() for cp in obj.get("companies", [])}
        target_codes = set(load_watchlist_txt()) | set(add_codes) | existing_wl_codes
        target_codes -= set(rm_codes)
        need_ai = args.refresh_watch or any((c not in db_codes and c not in existing_wl_codes) for c in target_codes)

        client = _make_gemini_client() if need_ai else None
        print(f"開始同步自選股清單（目標共 {len(target_codes)} 檔）...")
        wl_obj, wl_changed = sync_watchlist_pipeline(
            jsons, today_str,
            add_codes=add_codes,
            remove_codes=rm_codes,
            force_refresh=args.refresh_watch,
            client=client,
            model_name=model_name,
        )
        feed_cnt = sync_index_html(jsons, wl_obj)
        print(f"完成！目前自選股共 {len(wl_obj.get('companies', []))} 檔，已寫入 data/watchlist.json 與 index.html（首頁動態 {feed_cnt} 筆）。")
        if args.push and wl_changed:
            print("\n開始推送自選股更新至 GitHub Pages...")
            git_push_updates(today_str, len(wl_obj.get("companies", [])))
            print("部署完成！")
        return



    if args.push and not args.dry_run:
        git_pull_latest()

    all_supported = TEXT_EXTS | OFFICE_EXTS | MEDIA_EXTS
    legacy_files = sorted(
        f for f in INBOX_DIR.iterdir()
        if f.is_file() and not f.name.startswith((".", "~$")) and f.suffix.lower() in LEGACY_OFFICE_EXTS
    )
    if legacy_files:
        print(f"[提醒] 偵測到 {len(legacy_files)} 份舊版 Office 檔案（{', '.join(f.name for f in legacy_files)}）：")
        print("       舊版 .xls / .doc / .ppt 格式無法直接解析，請用 Office 另存為 .xlsx / .docx / .pptx 或 .pdf 再同步。")

    inbox_files = sorted(
        f for f in INBOX_DIR.iterdir()
        if f.is_file() and not f.name.startswith((".", "~$")) and f.suffix.lower() in all_supported
    )
    jsons_pre, _, _ = load_roster()
    wl_pre = load_watchlist_json()
    wl_pre_codes = {str(cp.get("c", "")).strip() for cp in wl_pre.get("companies", [])}
    txt_codes = load_watchlist_txt()
    unmatched_wl = [c for c in txt_codes if c not in wl_pre_codes]

    if not inbox_files:
        if unmatched_wl:
            print(f"inbox/ 無新檔，但偵測到 my_watchlist.txt 有 {len(unmatched_wl)} 檔新自選股，自動補齊中...")
            db_codes_pre = {str(cp.get("c", "")).strip() for obj in jsons_pre.values() for cp in obj.get("companies", [])}
            client_wl = _make_gemini_client() if any(c not in db_codes_pre for c in unmatched_wl) else None
            wl_obj, _ = sync_watchlist_pipeline(jsons_pre, today_str, client=client_wl, model_name=model_name)
            sync_index_html(jsons_pre, wl_obj)
            print(f"自選股同步完成（共 {len(wl_obj.get('companies', []))} 檔）。")
            if args.push:
                git_push_updates(today_str, len(unmatched_wl))
            return
        if args.push:
            # inbox 空但可能有未推送 commit / detached HEAD 殘局，仍走推送自癒
            git_push_updates(today_str, 1)
        print("inbox/ 資料夾目前沒有待處理檔案（支援 .txt / .md / .csv / .xlsx / .docx / .pptx / .pdf / .mp3 / .m4a / .wav / .png / .jpg / .webp）。")
        print(f"請將 LINE 聊天紀錄、券商 PDF、法說錄音檔、Excel、Word 或截圖放進：{INBOX_DIR}")
        return

    client = _make_gemini_client()
    if unmatched_wl:
        print(f"偵測到 my_watchlist.txt 有 {len(unmatched_wl)} 檔新自選股，先為其建立研究卡...")
        sync_watchlist_pipeline(jsons_pre, today_str, client=client, model_name=model_name)
    jsons, code_to_info, name_to_code = load_roster()
    wl_obj = load_watchlist_json()
    roster_text = build_roster_prompt_table(code_to_info)
    industries_guide = format_existing_industries_guide(jsons)

    print(f"載入 tech-map 清單完成：{len(jsons)} 大產業、{len(code_to_info)} 檔不重複標的")
    days_note = f"僅取近 {args.days} 天" if args.days > 0 else "全量歷史"
    print(f"使用模型：{FAST_MODEL} 優先（失敗自動降級 {model_name}）｜平行 {PARALLEL_WORKERS} 路｜待處理檔案：{len(inbox_files)} 份｜LINE 範圍：{days_note}" + ("（乾跑預覽模式）" if args.dry_run else ""))

    # 依情報價值排序處理：先跑 LINE/文字 → Excel/Word/PPT → 券商 PDF → 最後批次處理截圖
    def _file_priority(p: Path):
        e = p.suffix.lower()
        if e in TEXT_EXTS:
            return (0, p.name)
        if e in OFFICE_EXTS:
            return (1, p.name)
        if e in PDF_EXTS:
            return (2, p.name)
        if e in AUDIO_EXTS:
            return (3, p.name)
        return (4, p.name)

    inbox_files = sorted(inbox_files, key=_file_priority)
    non_image_files = [f for f in inbox_files if f.suffix.lower() not in IMAGE_EXTS]
    image_files = [f for f in inbox_files if f.suffix.lower() in IMAGE_EXTS]
    img_batch_size = max(1, int(args.batch_images or IMAGE_BATCH_SIZE))
    image_batches = batch_image_files(image_files, max_count=img_batch_size)

    if image_files:
        print(
            f"處理順序：優先解析 {len(non_image_files)} 份文字／Office／PDF／音檔，再將 {len(image_files)} 張圖片合併為 {len(image_batches)} 批（每批最多 {img_batch_size} 張）分析"
        )

    all_updates = []
    all_candidates = []
    processed_files = []
    interrupted_reason = None

    # 2026-12-29 加速2：解析前先以內容 hash 去重，完全相同的檔案（重複下載／轉傳）
    # 只解析一次，其餘直接歸檔，不浪費 API 額度與時間。
    _seen_hashes = {}
    _unique_files = []
    for _f in non_image_files + image_files:
        try:
            _h = hashlib.sha256(_f.read_bytes()).hexdigest()
        except Exception:
            _h = None
        if _h and _h in _seen_hashes:
            print(f"  [重複跳過] {_f.name} 與 {_seen_hashes[_h]} 內容完全相同，不重複解析")
            processed_files.append(_f)
            continue
        if _h:
            _seen_hashes[_h] = _f.name
        _unique_files.append(_f)
    non_image_files = [f for f in _unique_files if f.suffix.lower() not in IMAGE_EXTS]
    image_files = [f for f in _unique_files if f.suffix.lower() in IMAGE_EXTS]
    image_batches = batch_image_files(image_files, max_count=img_batch_size)

    # 2026-12-29 加速2：所有 API 任務（文字段落／PDF／音檔／圖片批次）攤平成單一任務池平行執行，
    # 取代原本逐份串行；結果仍依原檔案順序合併，入庫與去重規則不變。
    # 請求啟動由 _api_gate 全域節流（間隔 GEMINI_MIN_INTERVAL 秒、共同冷卻），避免 429 風暴。
    tasks = []  # 每筆：(所屬檔案 tuple, 顯示標籤, 類型, payload)
    for f in non_image_files:
        ext = f.suffix.lower()
        if ext in TEXT_EXTS:
            raw = read_text_auto(f)
            scoped_raw, fmeta = filter_line_recent_days(raw, args.days, today_str)
            if fmeta.get("filtered"):
                print(f"\n→ 解析：{f.name}")
                print(
                    f"  [智慧日期過濾] 偵測到 LINE 歷史紀錄（涵蓋 {fmeta['earliest_in_file']} ～ {fmeta['latest_in_file']}，共 {fmeta['total_days_in_file']} 天）"
                )
                print(
                    f"  [智慧日期過濾] 自動僅擷取近 {fmeta['days']} 天（{fmeta['cutoff']} 起，實際有對話 {fmeta['kept_days']} 天）：原文 {len(raw):,} 字 → 篩選後 {len(scoped_raw):,} 字"
                )
                if not scoped_raw.strip():
                    print(f"  （近 {fmeta['days']} 天內無新對話；若要回溯較早紀錄可改執行：python sync_line_updates.py --days 30）")
                    processed_files.append(f)
                    continue
            cleaned = clean_line_text(scoped_raw)
            if not cleaned.strip():
                print(f"\n→ 解析：{f.name}（清洗雜訊後無實質內容，略過）")
                processed_files.append(f)
                continue
            chunks = chunk_text(cleaned)
            print(f"\n→ 解析：{f.name}：清洗後 {len(cleaned):,} 字（分為 {len(chunks)} 段分析，每段上限 {CHUNK_CHAR_LIMIT:,} 字）")
            for idx, ch in enumerate(chunks, 1):
                tasks.append(((f,), f"{f.name} 第 {idx}/{len(chunks)} 段", "text", (f.name, ch)))
        elif ext in OFFICE_EXTS:
            try:
                doc_text = read_office_document(f)
            except zipfile.BadZipFile:
                print(f"\n  [略過] {f.name} 疑似設有密碼保護或非標準 Office 格式，已保留在 inbox/（建議解密後另存或轉存 PDF）。")
                continue
            except Exception as e:
                print(f"\n  [略過] 讀取 {f.name} 失敗：{e}，已保留在 inbox/。")
                continue
            if not doc_text.strip():
                print(f"\n→ 解析：{f.name}（檔案內無可讀取文字或表格內容，略過）")
                processed_files.append(f)
                continue
            chunks = chunk_text(doc_text)
            print(f"\n→ 解析：{f.name}：成功擷取 Office 內容 {len(doc_text):,} 字（分為 {len(chunks)} 段分析）")
            for idx, ch in enumerate(chunks, 1):
                tasks.append(((f,), f"{f.name} 第 {idx}/{len(chunks)} 段", "text", (f.name, ch)))
        elif ext in AUDIO_EXTS:
            tasks.append(((f,), f.name, "audio", f))
        else:
            tasks.append(((f,), f.name, "media", f))
    for b_idx, batch in enumerate(image_batches, 1):
        names_preview = f"{batch[0].name} ～ {batch[-1].name}" if len(batch) > 1 else batch[0].name
        tasks.append((tuple(batch), f"圖片批次 [{b_idx}/{len(image_batches)}]（共 {len(batch)} 張：{names_preview}）", "images", batch))

    def _run_task(task):
        _files, label, kind, payload = task
        try:
            if kind == "text":
                fname, ch = payload
                res = extract_with_gemini(client, model_name, roster_text, today_str,
                                          text_content=f"（檔案名稱：{fname}）\n" + ch,
                                          industries_guide=industries_guide)
            elif kind == "audio":
                res = extract_audio_with_gemini(
                    client, model_name, roster_text, today_str,
                    audio_path=payload, industries_guide=industries_guide, dry_run=args.dry_run,
                )
            elif kind == "images":
                res = extract_with_gemini(client, model_name, roster_text, today_str,
                                          media_paths=payload, industries_guide=industries_guide)
            else:
                res = extract_with_gemini(client, model_name, roster_text, today_str,
                                          media_path=payload, industries_guide=industries_guide)
            print(f"  ✓ {label}：抽取出 {len(res['updates'])} 筆動態、{len(res['candidates'])} 檔候選股")
            return res, None
        except Exception as e:
            print(f"  ✗ {label}：解析失敗（{e}），檔案保留在 inbox/")
            return None, str(e)

    task_results = {}
    try:
        if tasks:
            print(f"\n[平行加速] 共 {len(tasks)} 個解析任務，以 {PARALLEL_WORKERS} 路同時分析（請求間隔節流 {API_MIN_INTERVAL} 秒）")
            from concurrent.futures import as_completed as _as_completed
            with ThreadPoolExecutor(max_workers=PARALLEL_WORKERS) as _ex:
                _futures = {_ex.submit(_run_task, t): i for i, t in enumerate(tasks)}
                _done = 0
                for _fut in _as_completed(_futures):
                    task_results[_futures[_fut]] = _fut.result()
                    _done += 1
                    print(f"  [進度 {_done}/{len(tasks)}]")
    except KeyboardInterrupt:
        interrupted_reason = "使用者手動中斷（Ctrl+C）"

    _file_ok = {}
    for i, (t_files, _label, _kind, _payload) in enumerate(tasks):
        res, err = task_results.get(i, (None, interrupted_reason or "未完成"))
        if err and not interrupted_reason:
            interrupted_reason = err
        for _f in t_files:
            _file_ok[_f] = _file_ok.get(_f, True) and err is None
        if res:
            all_updates.extend(res["updates"])
            all_candidates.extend(res["candidates"])
    for _f in inbox_files:
        if _file_ok.get(_f) and _f not in processed_files:
            processed_files.append(_f)


    if interrupted_reason:
        remaining = len(inbox_files) - len(processed_files)
        print("\n========================================================")
        print(f"[中斷保護已啟動] {interrupted_reason}")
        if processed_files or all_updates:
            print(f"→ 正在自動保存目前已完成的 {len(processed_files)} 份檔案成果，避免浪費額度重跑！")
            print(f"→ 尚未處理的 {remaining} 份檔案將原封不動留在 inbox/，稍後或明日額度恢復後再雙擊一次即可接著跑完。")
        else:
            print("→ 本次尚未完成任何檔案，所有檔案均保留在 inbox/。")
            sys.exit(1)
        print("========================================================")

    touched, applied_log, unlisted_from_updates = merge_updates_into_jsons(
        jsons, code_to_info, name_to_code, all_updates, today_str, watchlist_obj=wl_obj
    )
    if unlisted_from_updates:
        print(f"\n[自動轉導收編] 偵測到 {len(unlisted_from_updates)} 筆清單外個股情報（原位於 updates），已自動併入全自動收編流程！")
        all_candidates.extend(unlisted_from_updates)

    enlisted_stocks_log = []
    remaining_candidates = all_candidates
    quota_or_ctrlc = bool(interrupted_reason and any(k in interrupted_reason.lower() for k in ("429", "resource_exhausted", "ctrl+c", "手動中斷")))
    if all_candidates and not args.dry_run and not args.no_auto_enlist and not quota_or_ctrlc:
        print("\n================ 全自動收編與分類檢核 ================")
        e_touched, e_updates, enlisted_stocks_log, remaining_candidates = auto_enlist_candidates(
            all_candidates, jsons, code_to_info, name_to_code, wl_obj,
            client=client, model_name=model_name, today_str=today_str,
            max_enlist=args.max_enlist,
        )
        touched |= e_touched
        applied_log.extend(e_updates)

    print("\n================ 擷取結果總覽 ================")
    if enlisted_stocks_log:
        print(f"全自動收編新標的：{len(enlisted_stocks_log)} 檔（已自動分類建卡＋加入自選股）")
        for es in enlisted_stocks_log:
            tag_new = "【自動新建產業】" if es["created_new_industry"] else ""
            print(f"  ★ {es['code']} {es['name']} → {es['industry_label']}（{es['industry']}）{tag_new}（附帶 {es['updates_count']} 筆報告動態）")
    print(f"命中 tech-map 個股新增動態：{len(applied_log)} 筆（涵蓋 {len(touched)} 個產業）")
    for row in applied_log:
        by_part = f"｜{row['by']}" if row.get("by") else ""
        print(f"  • [{row['date']}] {row['code']} {row['name']} ({row['src']}{by_part}｜{row['sent']})：{row['title']}\n    摘要：{row['summary']}")

    if args.dry_run:
        print(f"\n[乾跑預覽完成] 另有 {len(all_candidates)} 筆清單外候選提及，未寫入任何檔案。")
        return

    # 1. 寫回有變動的 data/*.json 與 *.html（同時確保全部 18 頁 HTML 已支援顯示動態區塊）
    ui_upgraded = upgrade_all_htmls()
    if ui_upgraded:
        print(f"\n已自動升級 {ui_upgraded} 份產業 HTML，加入「最新情報與群組動態追蹤」時間軸區塊。")

    for ind_key in sorted(touched):
        if ind_key == "watchlist":
            continue
        jf = DATA_DIR / f"{ind_key}.json"
        jf.write_text(json.dumps(jsons[ind_key], ensure_ascii=False, indent=2), encoding="utf-8")
        embed_json_into_html(ind_key, jsons[ind_key])
        print(f"  [已更新] data/{ind_key}.json & {ind_key}.html")

    if wl_obj.get("companies") or "watchlist" in touched:
        save_watchlist_and_inject_index(wl_obj)
        wl_obj, _ = sync_watchlist_pipeline(jsons, today_str, client=None)
        save_watchlist_and_inject_index(wl_obj)
        if "watchlist" in touched:
            print("  [已更新自選] data/watchlist.json & index.html 自選股看板")

    # 1.5 同步彙整更新首頁 index.html「今日更新資訊」看板與 data/latest_updates.json
    feed_cnt = sync_index_html(jsons, wl_obj)
    print(f"  [已更新首頁] index.html 今日更新看板與 data/latest_updates.json（累計 {feed_cnt} 筆動態）")

    # 2. 儲存候選股與執行日誌
    cand_added = save_candidates(remaining_candidates, code_to_info, today_str)
    if cand_added:
        print(f"  [候選股] 新增 {cand_added} 筆清單外高價值個股至 {CANDIDATES_MD.name}")

    log_path = write_sync_log(applied_log, processed_files, cand_added)
    if processed_files:
        archive_inbox_files(processed_files, today_str)
        print(f"  [完成歸檔] {len(processed_files)} 份已完成檔案已移至 inbox_done/{today_str}/，更新日誌：{log_path.name}")
    else:
        print(f"  [進度已存] 已寫入部分擷取成果，原檔保留在 inbox/ 待續跑，更新日誌：{log_path.name}")

    # 3. 若指定 --push，自動部署至 GitHub Pages
    if args.push:
        if touched or ui_upgraded:
            print("\n開始推送至 GitHub Pages...")
            git_push_updates(today_str, len(applied_log))
            print("部署指令完成！約 1～2 分鐘後 GitHub Pages 就會顯示最新動態。")
        else:
            print("\n本次無資料變動，略過 GitHub 推送。")


if __name__ == "__main__":
    _orig_argv = list(sys.argv)
    _clean_argv, _wl_ind_map, _withheld_push = _extract_watchlist_ind_assignments(_orig_argv)
    sys.argv = _clean_argv
    main()
    if "--dry-run" not in _orig_argv:
        if _wl_ind_map:
            _n_enlisted = enlist_watchlist_to_industry(_wl_ind_map)
            if _withheld_push and _n_enlisted > 0 and "git_push_updates" in globals():
                git_push_updates(now_tw().strftime("%Y-%m-%d"), _n_enlisted)
        if "prune_enlisted_candidates" in globals():
            prune_enlisted_candidates()
