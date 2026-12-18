"""Checks the news job's delisting-headline parser (tickers, exchanges, dates) without any network."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import fetch_news as f

now = 1792800000  # 23 Oct 2026
bad = []
def check(cond, msg):
    if not cond: bad.append(msg)

check(f.delist_tickers("Binance will delist EPIC and QUICK on October 28") == ["EPIC", "QUICK"], "binance spot headline")
check(f.delist_tickers("Delisting of 1000PEPEUSDT and EPICUSDT Perpetual Contracts") == ["PEPE", "EPIC"], "bybit-style contract names")
check(f.delist_tickers("Bitcoin rallies as ETF inflows grow") == [], "no 'delist' word, no tickers")
check(f.delist_tickers("OKX to delist USDT pairs for MiCA") == [], "stop words and exchange names are not tickers")
check(f.delist_date("Binance will delist EPIC on October 28", now) == 1793145600, "date without year")
check(f.delist_date("Delisting on Jan. 5, 2027", now) == 1799107200, "date with year")
check(f.delist_date("no date here", now) is None, "no date")
m = f.merge_delist([{"t": "Binance will delist EPIC and QUICK on October 28", "u": "https://a.example/1", "s": "CoinDesk", "d": now, "x": ""},
                    {"t": "Bitcoin up", "u": "https://a.example/2", "s": "CoinDesk", "d": now, "x": ""}],
                   [{"t": "old", "u": "https://a.example/old", "s": "X", "d": now - 50 * 86400, "x": ["OLD"]},
                    {"t": "kept", "u": "https://a.example/k", "s": "X", "d": now - 10 * 86400, "x": ["KEEP"]}], now)
check([e["u"] for e in m] == ["https://a.example/1", "https://a.example/k"], "merge keeps new + recent, drops 45+ days and non-delist")
check(m[0]["e"] == ["Binance"] and m[0]["x"] == ["EPIC", "QUICK"], "merge fields")
# VIX parsing: Cboe and FRED formats, junk lines skipped, summary
cb = f.parse_vix_csv("DATE,OPEN,HIGH,LOW,CLOSE\n11/04/2026,18.1,19.0,17.5,18.40\n11/05/2026,18.4,22.1,18.0,21.75\nbad,line\n11/06/2026,21.0,21.5,19.8,20.10\n")
check([v for _, v in cb] == [18.4, 21.75, 20.1] and cb[0][0] == 1793750400, "cboe vix csv")
fr = f.parse_vix_csv("observation_date,VIXCLS\n2026-11-04,18.40\n2026-11-05,.\n2026-11-06,20.10\n")
check([v for _, v in fr] == [18.4, 20.1], "fred vix csv, '.' skipped")
s = f.vix_summary(cb, "Cboe")
check(s["v"] == 20.1 and s["prev"] == 21.75 and s["w"] is None and len(s["hist"]) == 3 and s["src"] == "Cboe", "vix summary")
check(f.vix_summary(cb[:1], "Cboe") is None, "vix summary needs two closes")
# Bonds & dollar: Treasury par yield CSV (columns by name, newest first), FRED fallback, ECB rates -> dollar index
tr = f.parse_treasury_csv('Date,"1 Mo","1.5 Month","2 Mo","3 Mo","4 Mo","6 Mo","1 Yr","2 Yr","3 Yr","5 Yr","7 Yr","10 Yr","20 Yr","30 Yr"\n'
                          '12/15/2026,4.30,4.34,4.39,4.39,4.49,4.58,4.67,4.67,4.66,4.66,4.73,4.84,5.27,5.24\n'
                          '12/14/2026,4.29,4.34,4.39,4.39,4.50,4.58,4.69,4.72,4.70,4.70,4.76,4.86,5.28,5.24\nbad,row\n')
check(tr == [(1797206400, 4.72, 4.86), (1797292800, 4.67, 4.84)], "treasury csv: 2-year and 10-year by column name, oldest first %r" % tr)
check(f.parse_treasury_csv("Date,1 Mo\n12/15/2026,4.3\n") == [], "treasury csv without the columns gives nothing")
rr = f.parse_treasury_real_csv('Date,"5 YR","7 YR","10 YR","20 YR","30 YR"\n12/15/2026,1.62,1.85,2.04,2.38,2.55\n'
                                '12/14/2026,1.66,1.88,2.07,2.40,2.57\n12/13/2026,N/A,N/A,,,\nbad,row\n')
check(rr == [(1797206400, 2.07), (1797292800, 2.04)], "treasury real csv: 10-year by name (upper case), oldest first, blanks skipped %r" % rr)
check(f.parse_treasury_real_csv('Date,"5 YR"\n12/15/2026,1.6\n') == [] and f.parse_treasury_real_csv("") == [], "real csv without a 10-year column gives nothing")
check(f.parse_fred_csv("observation_date,DGS10\n2026-12-14,4.86\n2026-12-15,.\n") == {1797206400: 4.86}, "fred csv, '.' skipped")
ecb = ('<gesmes:Envelope><Cube><Cube time="2026-12-11"><Cube currency="USD" rate="1.082"/><Cube currency="JPY" rate="174.42"/>'
       '<Cube currency="GBP" rate="0.83505"/><Cube currency="CAD" rate="1.5524"/><Cube currency="SEK" rate="11.2785"/><Cube currency="CHF" rate="0.9297"/></Cube>'
       '<Cube time="2026-12-10"><Cube currency="USD" rate="1.09"/></Cube></Cube></gesmes:Envelope>')
dx = f.parse_ecb_xml(ecb)
# hand check: 50.14348112 * 1.082^-0.576 * (174.42/1.082)^0.136 * (1.082/0.83505)^-0.119 * (1.5524/1.082)^0.091 * (11.2785/1.082)^0.042 * (0.9297/1.082)^0.036
want = 50.14348112 * 1.082 ** -0.576 * (174.42 / 1.082) ** 0.136 * (1.082 / 0.83505) ** -0.119 * (1.5524 / 1.082) ** 0.091 * (11.2785 / 1.082) ** 0.042 * (0.9297 / 1.082) ** 0.036
check(len(dx) == 1 and dx[0][0] == 1796947200 and abs(dx[0][1] - want) < 0.01 and 90 < dx[0][1] < 110, "ecb rates -> dollar index; a day missing currencies is skipped %r" % dx)
check(f.dxy_from_ecb({"USD": 1.0}) is None, "dollar index needs all six currencies")
if bad:
    print("news delist test FAILED:"); [print("  - " + b) for b in bad]; sys.exit(1)
print("news delist test passed")
