#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
每天自動透過 Gemini Google Search Grounding 檢查：
MSCI 調整、FOMC / 會議紀錄、台灣央行理監事、台指期結算順延、美國 PCE/CPI/PPI/非農/JOLTS
是否有官方改期或新公告；有差異時安全記錄至 calendar_diff.md（不直接覆蓋原有 JSON）。
"""

import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

TW_TZ = timezone(timedelta(hours=8))
ROOT = Path(__file__).resolve().parent.parent
CAL_JSON = ROOT / "data" / "market_calendar.json"
DIFF_MD = ROOT / "calendar_diff.md"


def load_upcoming_events(days: int = 45) -> list:
    if not CAL_JSON.is_file():
        return []
    raw = json.loads(CAL_JSON.read_text(encoding="utf-8-sig"))
    events = raw.get("events", []) if isinstance(raw, dict) else []
    today = datetime.now(TW_TZ).date()
    end = today + timedelta(days=days)
    out = []
    for ev in events:
        try:
            d = datetime.strptime(str(ev.get("date", "")), "%Y-%m-%d").date()
        except Exception:
            continue
        if today <= d <= end:
            out.append(ev)
    return out


def extract_grounding_urls(resp) -> list:
    urls = []
    seen = set()
    try:
        candidates = getattr(resp, "candidates", None) or []
        for cand in candidates:
            gm = getattr(cand, "grounding_metadata", None)
            chunks = getattr(gm, "grounding_chunks", None) or []
            for ch in chunks:
                web = getattr(ch, "web", None)
                uri = getattr(web, "uri", "") or ""
                title = getattr(web, "title", "") or uri
                if uri and uri not in seen:
                    seen.add(uri)
                    urls.append((title, uri))
    except Exception:
        pass
    return urls


def append_diff(today_str: str, body: str, urls: list):
    header = ""
    if not DIFF_MD.is_file():
        header = (
            "# 財經行事曆新聞差異與改期追蹤紀錄\n\n"
            "> 此檔由 GitHub Actions 每天自動搜尋官方公告與新聞後記錄。系統只做提醒與紀錄，不會直接覆蓋 `data/market_calendar.json`。\n\n"
        )
    lines = [
        f"## [{today_str}] 自動搜尋檢查結果",
        "",
        body.strip(),
        "",
    ]
    if urls:
        lines.append("### 參考來源連結")
        for title, uri in urls[:10]:
            lines.append(f"- [{title}]({uri})")
        lines.append("")
    lines.append("---\n")
    with DIFF_MD.open("a", encoding="utf-8") as fh:
        if header:
            fh.write(header)
        fh.write("\n".join(lines))


def main():
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("[略過] 未設定 GEMINI_API_KEY 環境變數，跳過新聞搜尋檢查。")
        return 0

    try:
        from google import genai
        from google.genai import types
    except Exception as e:
        print(f"[略過] 尚未安裝 google-genai 套件：{e}")
        return 0

    today_dt = datetime.now(TW_TZ)
    today_str = today_dt.strftime("%Y-%m-%d")
    upcoming = load_upcoming_events(45)
    ev_lines = [
        f"- {ev.get('date')} {ev.get('time', '')}｜{ev.get('cat')}｜{ev.get('title')}"
        for ev in upcoming[:40]
    ]
    ev_text = "\n".join(ev_lines) if ev_lines else "（未來 45 天內目前無排程項目）"

    prompt = (
        f"今天是 {today_str}（台灣時間）。請使用 Google Search 查詢以下官方排程與最新新聞，"
        "檢查未來 45 天內是否有「官方改期、順延、提前、新公布確定日期」或與下方現有清單不一致之處：\n"
        "1. MSCI 季度／半年度調整（公布日與生效日）\n"
        "2. 美國 FOMC 利率決議與會議紀錄（Minutes）\n"
        "3. 台灣央行理監事聯席會議\n"
        "4. 台灣期交所台指期／個股期結算順延、台股補假休市\n"
        "5. 美國 PCE、CPI、PPI、非農就業（NFP）、JOLTS 職缺公布時間\n\n"
        f"=== 現有清單（未來 45 天）===\n{ev_text}\n\n"
        "【回覆規則】\n"
        "1. 全面使用繁體中文，絕對不可使用簡體字。\n"
        "2. 若經搜尋確認「完全沒有任何改期、差異或新公布日期」，請只回覆一行：NO_CHANGES\n"
        "3. 若有發現差異、改期或新公布的確定日期，請條列清楚寫出：\n"
        "   - 事件名稱\n"
        "   - 原清單日期 vs 最新查到的官方日期／台灣時間\n"
        "   - 變更原因或重點摘要"
    )

    model_name = os.environ.get("GEMINI_CALENDAR_MODEL", "gemini-4-hydrogen").strip()
    client = genai.Client(api_key=api_key)
    config = types.GenerateContentConfig(
        temperature=0.1,
        tools=[{"google_search": {}}],
    )

    text = ""
    urls = []
    last_err = None
    for cur_model in [model_name, "gemini-3.5-flash-lite"]:
        try:
            resp = client.models.generate_content(
                model=cur_model,
                contents=prompt,
                config=config,
            )
            text = (resp.text or "").strip()
            urls = extract_grounding_urls(resp)
            break
        except Exception as e:
            last_err = e
            print(f"[切換備援] 模型 {cur_model} 呼叫失敗：{e}")

    if not text:
        print(f"[警告] Gemini 新聞搜尋檢查失敗，已保留舊資料：{last_err}")
        return 0

    if text.strip().upper() == "NO_CHANGES" or (
        "NO_CHANGES" in text.upper() and len(text) < 40
    ):
        print(f"[無變動] {today_str} 搜尋檢查完成，未來 45 天排程無改期或新公告。")
        return 0

    append_diff(today_str, text, urls)
    print(f"[已記錄] 偵測到行事曆差異或新公告，已寫入 {DIFF_MD.name}（附 {len(urls)} 筆來源連結）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
