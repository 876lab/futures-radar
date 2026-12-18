#!/usr/bin/env python3
"""Builds news.json for Futures Radar: headlines, Fear & Greed, the VIX, and upcoming economic events.

Runs on GitHub Actions every 15 minutes. Uses only the standard library.
Every source is optional; failures are recorded in the output instead of stopping the run.
"""
import datetime as dt
import email.utils
import html
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

MAX_BYTES = 5 * 1024 * 1024
UA = "Mozilla/5.0 (compatible; FuturesRadarNews/1.0; +https://github.com/876lab/futures-radar)"

# (name, url, topic) — topic: crypto | markets | official
FEEDS = [
    ("CoinDesk", "https://www.coindesk.com/arc/outboundfeeds/rss/", "crypto"),
    ("Cointelegraph", "https://cointelegraph.com/rss", "crypto"),
    ("The Block", "https://www.theblock.co/rss.xml", "crypto"),
    ("Decrypt", "https://decrypt.co/feed", "crypto"),
    ("Bitcoin Magazine", "https://bitcoinmagazine.com/feed", "crypto"),
    ("CNBC Markets", "https://www.cnbc.com/id/20910258/device/rss/rss.html", "markets"),
    ("CNBC Top News", "https://www.cnbc.com/id/100003114/device/rss/rss.html", "markets"),
    ("MarketWatch", "https://feeds.content.dowjones.io/public/rss/mw_marketpulse", "markets"),
    ("Federal Reserve", "https://www.federalreserve.gov/feeds/press_all.xml", "official"),
    ("SEC", "https://www.sec.gov/news/pressreleases.rss", "official"),
]

# ticker -> extra names; tickers match in UPPERCASE only, names match any case
COINS = {
    "BTC": ["bitcoin"], "ETH": ["ethereum", "ether"], "SOL": ["solana"], "XRP": ["ripple"], "BNB": ["binance coin"],
    "DOGE": ["dogecoin"], "ADA": ["cardano"], "AVAX": ["avalanche"], "LINK": ["chainlink"], "DOT": ["polkadot"],
    "LTC": ["litecoin"], "TRX": ["tron"], "SUI": [], "TON": ["toncoin"], "SHIB": ["shiba inu"], "PEPE": [],
    "HYPE": ["hyperliquid"], "ENA": ["ethena"], "WLD": ["worldcoin"], "NEAR": ["near protocol"], "APT": ["aptos"],
    "ARB": ["arbitrum"], "OP": ["optimism"], "TAO": ["bittensor"], "FET": [], "RENDER": [], "BCH": ["bitcoin cash"],
    "XLM": ["stellar"], "HBAR": ["hedera"], "ATOM": ["cosmos"], "UNI": ["uniswap"], "AAVE": ["aave"], "FIL": ["filecoin"],
    "INJ": ["injective"], "SEI": [], "TIA": ["celestia"], "ONDO": [], "JUP": ["jupiter"], "WIF": ["dogwifhat"],
    "BONK": [], "TRUMP": ["official trump"], "PENGU": ["pudgy penguins"], "FARTCOIN": [], "VIRTUAL": ["virtuals protocol"],
    "XAU": ["gold price", "gold prices", "gold futures", "spot gold"], "XAG": ["silver price", "silver prices", "silver futures"],
    "WTI": ["crude oil", "oil prices", "brent"], "NATGAS": ["natural gas"],
    "TSLA": ["tesla"], "NVDA": ["nvidia"], "AAPL": ["apple inc", "apple's", "apple’s", "iphone"], "MSFT": ["microsoft"], "AMZN": ["amazon"],
    "META": ["meta platforms"], "GOOGL": ["alphabet"], "COIN": ["coinbase global"], "MSTR": ["microstrategy", "strategy inc"],
    "HOOD": ["robinhood"], "CRCL": ["circle internet"],
}
# tickers that are also ordinary words or acronyms: only match by name or as $CASHTAG
WEAK = {"OP", "ARB", "LINK", "DOT", "TON", "SUI", "SEI", "UNI", "ONDO", "FET", "ENA", "COIN", "META", "TRUMP", "HYPE", "NEAR", "APT", "JUP", "WIF", "VIRTUAL", "RENDER", "ATOM"}

TAGS = [
    ("Regulation", r"\b(SEC|CFTC|regulat\w*|lawsuit|court|judge|ban(s|ned)?|senate|congress|MiCA|stablecoin law|compliance|sanction\w*)\b"),
    ("Macro", r"\b(Fed|FOMC|Powell|rate (cut|hike)s?|interest rates?|inflation|CPI|PCE|jobs report|payrolls|unemployment|GDP|tariffs?|recession|treasury yields?|bond yields?)\b"),
    ("ETF", r"\bETFs?\b"),
    ("Hack", r"\b(hack(ed|er|ers)?|exploit(ed)?|breach|stolen|drain(ed)?|heist|phishing)\b"),
    ("Listing", r"\b(lists|listing|listed|delist\w*|launch(es)? (perpetual|futures)|new trading pair)\b"),
    ("Liquidations", r"\bliquidat\w*\b"),
]


# general-news feeds: keep only headlines that are about markets or the economy
MARKET_WORDS = re.compile(r"\b(stocks?|stock market|shares|equities|Dow|S&P|Nasdaq|futures|crude|oil prices?|gold|silver|dollar|yields?|"
                          r"bonds?|treasur\w+|crypto\w*|bitcoin|ether\w*|economy|inflation|Fed|interest rates?|rate cuts?|earnings|"
                          r"tariffs?|GDP|payrolls|sanctions|traders?|rally|sell-?off|slump|Wall Street)\b", re.I)


def fetch(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, application/json, text/xml, */*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:  # a feed this big is broken or hostile; skip it rather than run out of memory
        raise ValueError("response too large")
    return data


def clean(s, limit=None):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    if limit and len(s) > limit:
        s = s[: limit - 1].rsplit(" ", 1)[0] + "…"
    return s


def parse_date(s):
    if not s:
        return None
    s = s.strip()
    try:
        d = email.utils.parsedate_to_datetime(s)
    except Exception:
        try:
            d = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
        except Exception:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=dt.timezone.utc)
    return int(d.timestamp())


def parse_feed(data):
    """Returns [(title, link, date, summary)] for RSS or Atom; falls back to regex when XML is malformed."""
    out = []
    txt = data.decode("utf-8", "replace")
    try:
        fixed = re.sub(r"&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)", "&amp;", txt)
        root = ET.fromstring(fixed.encode("utf-8"))
        A = "{http://www.w3.org/2005/Atom}"
        DC = "{http://purl.org/dc/elements/1.1/}"
        for it in root.iter("item"):
            g = lambda tag: (it.findtext(tag) or "").strip()
            out.append((g("title"), g("link") or g("guid"), parse_date(g("pubDate") or g(DC + "date")), g("description")))
        for it in root.iter(A + "entry"):
            link = ""
            for l in it.findall(A + "link"):
                if l.get("rel", "alternate") == "alternate":
                    link = l.get("href", "")
                    break
            out.append(((it.findtext(A + "title") or "").strip(), link,
                        parse_date(it.findtext(A + "published") or it.findtext(A + "updated")),
                        it.findtext(A + "summary") or it.findtext(A + "content") or ""))
        if out:
            return out
    except ET.ParseError:
        pass
    for block in re.findall(r"<item\b.*?</item>", txt, re.S | re.I):
        f = lambda tag: (re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", block, re.S | re.I) or [None, ""])[1]
        unc = lambda s: re.sub(r"^<!\[CDATA\[(.*)\]\]>$", r"\1", s.strip(), flags=re.S)
        out.append((unc(f("title")), unc(f("link")), parse_date(unc(f("pubDate"))), unc(f("description"))))
    return out


def coins_in(text):
    found = []
    for t, names in COINS.items():
        hit = re.search(rf"\${t}\b", text) is not None
        if not hit and t not in WEAK and re.search(rf"(?<![A-Za-z$]){t}(?![A-Za-z])", text):
            hit = True
        if not hit:
            low = text.lower()
            hit = any(re.search(rf"\b{re.escape(n)}\b", low) for n in names)
        if hit:
            found.append(t)
    return found[:6]


# ---- delisting headlines: kept for 45 days so a delisting announced weeks ago still shows in the app ----
DELIST_RX = re.compile(r"\bdelist", re.I)
EXCHANGES = ["Binance", "Bybit", "Gate", "OKX", "Coinbase", "Kraken", "KuCoin", "Bitget", "Upbit", "Bithumb", "MEXC", "HTX", "Robinhood"]
DL_STOP = set("THE AND FOR WITH WILL TO ON OF IN AT BY AS IS ARE USDT USDC USD BUSD FDUSD TRY EUR BRL SPOT PERP PERPS PERPETUAL "
              "PERPETUALS FUTURES CONTRACT CONTRACTS PAIR PAIRS TRADING TOKEN TOKENS COIN COINS DELIST DELISTS DELISTING DELISTED "
              "NOTICE UPDATE BREAKING NEWS SEC CFTC CEO ETF ETFS NFT DEX CEX AI US UK EU UTC API MARGIN".split())
DL_STOP |= {e.upper() for e in EXCHANGES}
MONTHS = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}


def delist_tickers(title):
    """Upper-case tickers named in a delisting headline, e.g. 'Binance will delist EPIC and QUICK' -> ['EPIC', 'QUICK']."""
    if not DELIST_RX.search(title or ""):
        return []
    out = []
    for m in re.finditer(r"\$?\b((?:1000000|100000|10000|1000)?[A-Z][A-Z0-9]{1,11})\b", title):
        t = re.sub(r"(USDT|USDC|PERP)$", "", m.group(1))
        t = re.sub(r"^(1000000|100000|10000|1000)(?=[A-Z])", "", t)
        if len(t) >= 2 and t not in DL_STOP and t not in out:
            out.append(t)
    return out[:12]


def delist_date(text, now):
    """'on October 28' / 'Oct. 28, 2026' -> UTC midnight timestamp, or None."""
    m = re.search(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(20\d\d))?", text or "", re.I)
    if not m:
        return None
    try:
        y = int(m.group(3)) if m.group(3) else dt.datetime.fromtimestamp(now, dt.timezone.utc).year
        d = dt.datetime(y, MONTHS[m.group(1).lower()[:3]], int(m.group(2)), tzinfo=dt.timezone.utc)
        if not m.group(3) and d.timestamp() < now - 60 * 86400:
            d = d.replace(year=y + 1)
        return int(d.timestamp())
    except ValueError:
        return None


def previous_delist():
    repo = os.environ.get("GITHUB_REPOSITORY", "876lab/futures-radar")
    try:
        j = json.loads(fetch(f"https://raw.githubusercontent.com/{repo}/news-data/news.json"))
        return [e for e in j.get("delist", []) if isinstance(e, dict) and isinstance(e.get("d"), int)]
    except Exception:
        return []


def merge_delist(items, prev, now):
    out = {}
    for e in prev:
        if isinstance(e.get("u"), str) and now - e["d"] <= 45 * 86400:
            out[e["u"]] = e
    for it in items:
        x = delist_tickers(it["t"])
        if not x:
            continue
        text = f"{it['t']} {it.get('x', '')}"
        out[it["u"]] = {"t": it["t"], "u": it["u"], "s": it["s"], "d": it["d"], "x": x,
                        "e": [n for n in EXCHANGES if re.search(rf"\b{n}\b", text, re.I)], "at": delist_date(it["t"], it["d"])}
    return sorted(out.values(), key=lambda e: -e["d"])[:80]


def tags_in(text):
    return [name for name, rx in TAGS if re.search(rx, text, re.I if name not in ("Regulation", "Macro", "ETF") else 0)]


def parse_vix_csv(text):
    """Daily VIX closes, oldest first, as (UTC midnight epoch, close). Reads Cboe's VIX_History.csv
    (DATE,OPEN,HIGH,LOW,CLOSE with MM/DD/YYYY dates) and FRED's VIXCLS (observation_date,VIXCLS; '.' = no value)."""
    out = []
    for line in text.splitlines()[1:]:
        p = [x.strip() for x in line.split(",")]
        if len(p) < 2:
            continue
        try:
            if "/" in p[0]:
                m, d, y = (int(x) for x in p[0].split("/"))
            else:
                y, m, d = (int(x) for x in p[0].split("-"))
            v = float(p[4] if len(p) >= 5 else p[1])
        except (ValueError, IndexError):
            continue
        if 0 < v < 200:
            out.append((int(dt.datetime(y, m, d, tzinfo=dt.timezone.utc).timestamp()), round(v, 2)))
    out.sort()
    return out


def vix_summary(rows, src):
    """Last close, previous close, close 5 trading days ago and the last 60 closes for the News page."""
    if len(rows) < 2:
        return None
    return {"v": rows[-1][1], "d": rows[-1][0], "prev": rows[-2][1], "w": rows[-6][1] if len(rows) >= 6 else None,
            "hist": [[d, v] for d, v in rows[-60:]], "src": src}


def _utc_day(y, m, d):
    return int(dt.datetime(y, m, d, tzinfo=dt.timezone.utc).timestamp())


def parse_treasury_csv(text):
    """US Treasury daily par yield curve CSV (Date,"1 Mo",...,"2 Yr",...,"10 Yr",...; MM/DD/YYYY, newest first)
    -> [(UTC midnight epoch, 2-year, 10-year)], oldest first. Columns are found by name; rows missing either are skipped."""
    lines = [l for l in text.splitlines() if l.strip()]
    if not lines:
        return []
    head = [h.strip().strip('"').lower() for h in lines[0].split(",")]
    try:
        i2, i10 = head.index("2 yr"), head.index("10 yr")
    except ValueError:
        return []
    out = []
    for line in lines[1:]:
        p = [x.strip().strip('"') for x in line.split(",")]
        try:
            m, d, y = (int(x) for x in p[0].split("/"))
            a, b = float(p[i2]), float(p[i10])
        except (ValueError, IndexError):
            continue
        if -5 < a < 30 and -5 < b < 30:
            out.append((_utc_day(y, m, d), a, b))
    return sorted(set(out))


def parse_treasury_real_csv(text):
    """US Treasury daily par REAL yield curve CSV (Date,"5 YR","7 YR","10 YR","20 YR","30 YR"; TIPS yields after inflation)
    -> [(UTC midnight epoch, 10-year real yield)], oldest first. Column found by name, any case; junk rows skipped."""
    lines = [l for l in text.splitlines() if l.strip()]
    if not lines:
        return []
    head = [h.strip().strip('"').lower() for h in lines[0].split(",")]
    try:
        i10 = head.index("10 yr")
    except ValueError:
        return []
    out = []
    for line in lines[1:]:
        p = [x.strip().strip('"') for x in line.split(",")]
        try:
            m, d, y = (int(x) for x in p[0].split("/"))
            v = float(p[i10])
        except (ValueError, IndexError):
            continue
        if -10 < v < 20:
            out.append((_utc_day(y, m, d), v))
    return sorted(set(out))


def parse_fred_csv(text):
    """FRED fredgraph.csv (observation_date,SERIES; '.' = no value) -> {UTC midnight epoch: value}."""
    out = {}
    for line in text.splitlines()[1:]:
        p = [x.strip() for x in line.split(",")]
        try:
            y, m, d = (int(x) for x in p[0].split("-"))
            out[_utc_day(y, m, d)] = float(p[1])
        except (ValueError, IndexError):
            continue
    return out


# ICE US Dollar Index formula: 50.14348112 x EURUSD^-0.576 x USDJPY^0.136 x GBPUSD^-0.119 x USDCAD^0.091
# x USDSEK^0.042 x USDCHF^0.036 (ICE Futures U.S.). Worked out here from the ECB's daily euro reference rates.
def dxy_from_ecb(r):
    """r: units of each currency per 1 euro (ECB). Returns the dollar index, or None if a rate is missing."""
    try:
        usd = r["USD"]
        return round(50.14348112 * usd ** -0.576 * (r["JPY"] / usd) ** 0.136 * (usd / r["GBP"]) ** -0.119
                     * (r["CAD"] / usd) ** 0.091 * (r["SEK"] / usd) ** 0.042 * (r["CHF"] / usd) ** 0.036, 3)
    except (KeyError, ZeroDivisionError, TypeError, ValueError):
        return None


def parse_ecb_xml(text):
    """ECB eurofxref XML (<Cube time="YYYY-MM-DD"><Cube currency="USD" rate="1.08"/>...) -> [(epoch, dollar index)], oldest first."""
    out = []
    for chunk in re.split(r"<Cube\s+time=", text)[1:]:
        day = re.match(r'["\'](\d{4})-(\d\d)-(\d\d)["\']', chunk)
        if not day:
            continue
        rates = {}
        for cur, rate in re.findall(r'currency=["\']([A-Z]{3})["\']\s+rate=["\']([0-9.]+)["\']', chunk):
            try:
                rates[cur] = float(rate)
            except ValueError:
                pass
        v = dxy_from_ecb(rates)
        if v and 50 < v < 200:
            out.append((_utc_day(*(int(x) for x in day.groups())), v))
    return sorted(set(out))


def macro_data(now):
    """Bonds & dollar card (owner request, 17 Dec 2026): US 2-year and 10-year Treasury yields (Treasury, FRED as a fallback),
    the dollar index worked out from ECB rates, and Bitcoin daily closes (Gate) so the app can measure how they moved together."""
    out, ok = {}, []
    year = dt.datetime.fromtimestamp(now, dt.timezone.utc).year
    rows = []
    for y in (year, year - 1):
        try:
            url = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
                   f"{y}/all?type=daily_treasury_yield_curve&field_tdr_date_value={y}&page&_format=csv")
            rows = sorted(set(rows + parse_treasury_csv(fetch(url).decode("utf-8", "replace"))))
        except Exception:
            pass
        if len(rows) >= 130:
            break
    src = "Treasury"
    if len(rows) < 30:
        try:
            a = parse_fred_csv(fetch("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS2").decode("utf-8", "replace"))
            b = parse_fred_csv(fetch("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10").decode("utf-8", "replace"))
            rows, src = sorted((d, a[d], b[d]) for d in a if d in b), "FRED"
        except Exception:
            rows = []
    if len(rows) >= 2:
        out["y"] = {"src": src, "hist": [[d, a, b] for d, a, b in rows[-130:]]}
    ok.append(("Treasury yields", len(rows) >= 2))
    # 10-year real yield (TIPS, after inflation; nightly run 18 Dec 2026): Treasury par real yield curve, FRED DFII10 as a fallback
    real = []
    for y in (year, year - 1):
        try:
            url = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"
                   f"{y}/all?type=daily_treasury_real_yield_curve&field_tdr_date_value={y}&page&_format=csv")
            real = sorted(set(real + parse_treasury_real_csv(fetch(url).decode("utf-8", "replace"))))
        except Exception:
            pass
        if len(real) >= 130:
            break
    rsrc = "Treasury"
    if len(real) < 30:
        try:
            a = parse_fred_csv(fetch("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFII10").decode("utf-8", "replace"))
            real, rsrc = sorted((d, v) for d, v in a.items() if -10 < v < 20), "FRED"
        except Exception:
            real = []
    if len(real) >= 2:
        out["real"] = {"src": rsrc, "hist": [[d, v] for d, v in real[-130:]]}
    ok.append(("Real yield (TIPS)", len(real) >= 2))
    try:
        dx = parse_ecb_xml(fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml").decode("utf-8", "replace"))
        if len(dx) >= 2:
            out["dxy"] = {"src": "ECB", "hist": [[d, v] for d, v in dx[-130:]]}
    except Exception:
        pass
    ok.append(("Dollar index (ECB)", "dxy" in out))
    try:
        k = json.loads(fetch("https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=BTC_USDT&interval=1d&limit=140"))
        btc = sorted({(int(float(x[0])), round(float(x[2]), 2)) for x in k if isinstance(x, list) and len(x) > 2 and float(x[2]) > 0})
        if len(btc) >= 2:
            out["btc"] = [[d, v] for d, v in btc[-140:]]
    except Exception:
        pass
    ok.append(("Bitcoin daily (Gate)", "btc" in out))
    return (out or None), ok


def build():
    now = int(dt.datetime.now(dt.timezone.utc).timestamp())
    items, sources, seen = [], [], set()
    for name, url, topic in FEEDS:
        try:
            rows = parse_feed(fetch(url))
            n = 0
            for title, link, d, summary in rows:
                title = clean(title)
                link = (link or "").strip()
                if not title or not re.match(r"https?://", link, re.I):  # only real web links reach the app
                    continue
                key = re.sub(r"\W+", "", title.lower())[:80]
                if key in seen:
                    continue
                d = d or now
                if d > now + 3600 or now - d > 72 * 3600:
                    continue
                seen.add(key)
                body = clean(summary, 240)
                text = f"{title} {body}"
                if topic == "markets" and not MARKET_WORDS.search(text):
                    continue
                items.append({"t": title, "u": link[:2000], "s": name, "k": topic, "d": d, "x": body,
                              "c": coins_in(text), "g": tags_in(text)})
                n += 1
            sources.append({"name": name, "ok": True, "n": n})
        except Exception as e:  # keep going; report the failure
            sources.append({"name": name, "ok": False, "err": type(e).__name__})
    items.sort(key=lambda x: -x["d"])
    items = items[:250]
    delist = merge_delist(items, previous_delist(), now)

    fng = None
    try:
        j = json.loads(fetch("https://api.alternative.me/fng/?limit=2"))
        d = j.get("data") or []
        if d:
            fng = {"v": int(d[0]["value"]), "l": d[0]["value_classification"], "d": int(d[0]["timestamp"]),
                   "prev": int(d[1]["value"]) if len(d) > 1 else None}
        sources.append({"name": "Fear & Greed", "ok": fng is not None})
    except Exception as e:
        sources.append({"name": "Fear & Greed", "ok": False, "err": type(e).__name__})

    # VIX: Cboe's own daily history file (official), with FRED's copy as a fallback; daily closes only
    vix = None
    for name, url in (("Cboe", "https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv"),
                      ("FRED", "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS")):
        try:
            vix = vix_summary(parse_vix_csv(fetch(url).decode("utf-8", "replace")), name)
            if vix:
                break
        except Exception:
            continue
    sources.append({"name": "VIX", "ok": vix is not None})

    macro, mok = macro_data(now)
    sources += [{"name": n_, "ok": v_} for n_, v_ in mok]

    cal = []
    try:
        rows = json.loads(fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json"))
        try:
            rows += json.loads(fetch("https://nfs.faireconomy.media/ff_calendar_nextweek.json"))
        except Exception:
            pass  # next week's file is not always published yet
        for r in rows:
            imp = r.get("impact", "")
            if not (imp == "High" or (imp == "Medium" and r.get("country") == "USD")):
                continue
            d = parse_date(r.get("date"))
            if d is None or d < now - 3 * 3600:
                continue
            cal.append({"t": r.get("title", ""), "c": r.get("country", ""), "d": d, "i": imp,
                        "f": r.get("forecast", ""), "p": r.get("previous", "")})
        cal.sort(key=lambda x: x["d"])
        sources.append({"name": "Economic calendar", "ok": True, "n": len(cal)})
    except Exception as e:
        sources.append({"name": "Economic calendar", "ok": False, "err": type(e).__name__})

    return {"v": 1, "updated": now, "items": items, "fng": fng, "vix": vix, "macro": macro, "calendar": cal[:30], "sources": sources, "delist": delist}


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "news.json"
    data = build()
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    ok = sum(1 for s in data["sources"] if s["ok"])
    print(f"{len(data['items'])} headlines, {ok}/{len(data['sources'])} sources ok")
    for s in data["sources"]:
        print(("  ok   " if s["ok"] else "  FAIL ") + s["name"] + (f" ({s.get('n')})" if s.get("n") is not None else "") + (f" {s.get('err')}" if s.get("err") else ""))
