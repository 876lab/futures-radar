// Crypto cycle gauge (information only): Bitcoin's daily history from Gate (BTC/USDT spot), scored with the app's own
// cycleAt / cyclePhase (sliced from index.html, like tests/engine.js), written to cycle.json for the News page.
//   node scripts/cycle.js index.html out/cycle.json          live Gate data (GitHub Actions)
//   node scripts/cycle.js index.html out/cycle.json --demo   built-in sample candles, no network (tests)
'use strict';
const fs = require('fs');
const [, , PAGE = 'index.html', OUT = 'cycle.json', MODE] = process.argv;
const DEMO = MODE === '--demo';
const src = fs.readFileSync(PAGE, 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); if (i < 0 || j < 0 || j < i) throw new Error('marker missing: ' + (i < 0 ? a : b)); return src.slice(i, j); };
global.location = { hostname: '876lab.github.io', pathname: '/futures-radar/' };
const engine = cut('const DAY', '/* ---------- network').replace(/const LS=.*\n/, 'const LS={get:(k,d)=>d,set(){}};\n') +
  cut('/* ---------- sample data', '/* ---------- loading') + cut('/* ---------- indicators', '/* ---------- charts');
const G = 'https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=BTC_USDT&interval=1d';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJSON(url) {
  for (let k = 0; k < 3; k++) {
    try { const r = await fetch(url, { headers: { 'user-agent': 'futures-radar-cycle' } }); if (r.ok) return await r.json(); if (r.status < 500 && r.status !== 429) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120)); }
    catch (e) { if (k === 2) throw e; }
    await sleep(1500 * (k + 1));
  }
}

// eslint-disable-next-line no-eval
eval(engine + `
// Gate spot candles: [time, quote volume, close, high, low, open, base volume, closed] (strings); at most 1000 per request
function parseGate(r) {
  return (Array.isArray(r) ? r : []).map(k => Array.isArray(k) ? { time: +k[0], close: +k[2], high: +k[3], low: +k[4], open: +k[5] }
    : { time: +k.t, close: +k.c, high: +k.h, low: +k.l, open: +k.o }).filter(k => k.time > 0 && k.close > 0 && k.high > 0);
}
async function gateHistory() {
  const now = Math.floor(Date.now() / 1000), step = 900 * 86400, out = new Map();
  for (let from = Date.UTC(2013, 0, 1) / 1000; from < now; from += step) {
    const to = Math.min(now, from + step - 86400);
    let r; try { r = await getJSON(G + '&from=' + from + '&to=' + to); } catch (e) { console.error('window ' + new Date(from * 1000).toISOString().slice(0, 10) + ': ' + e.message); continue; }
    for (const k of parseGate(r)) out.set(k.time, k);
    await sleep(250);
  }
  return [...out.values()].sort((a, b) => a.time - b.time);
}
const day = s => new Date(s * 1000).toISOString().slice(0, 10);
// halving clock: block count from mempool.space (Blockstream's Esplora API as a fallback), both documented at
// https://mempool.space/docs/api and https://github.com/Blockstream/esplora/blob/master/API.md:
// GET /blocks/tip/height, GET /block-height/:height (hash), GET /block/:hash (timestamp). Never stops the gauge.
async function getText(url) { const r = await fetch(url, { headers: { 'user-agent': 'futures-radar-cycle' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return (await r.text()).trim(); }
async function halvingData() {
  for (const B of ['https://mempool.space/api', 'https://blockstream.info/api']) {
    try {
      const height = parseInt(await getText(B + '/blocks/tip/height'), 10); if (!(height > HALVING_H)) throw new Error('bad height');
      const tipB = await getJSON(B + '/block/' + encodeURIComponent(await getText(B + '/block-height/' + height)));
      const tipT = +tipB.timestamp; if (!(tipT > HALVING_T)) throw new Error('bad timestamp');
      const sec = (tipT - HALVING_T) / (height - HALVING_H);
      return { height, tipT, sec: +sec.toFixed(1), src: B.replace('https://', '').split('/')[0] };
    } catch (e) { console.error('halving data from ' + B + ': ' + e.message); }
  }
  return null;
}
// ---- Bitcoin bottom conditions (owner request 6 Dec 2026; information only) ----
// Realized price: Coin Metrics Community API (no key; data licensed CC BY-NC 4.0, credited in the app as "Coin Metrics"),
// GET /v4/timeseries/asset-metrics?assets=btc&metrics=CapRealUSD,SplyCur,PriceUSD&frequency=1d
// https://docs.coinmetrics.io/api/v4/ . Realized price = CapRealUSD / SplyCur.
// The community tier refuses CapRealUSD (403, checked 6 Dec 2026), so MVRV (market cap ÷ realized cap) is tried next:
// realized price = PriceUSD ÷ CapMVRVCur.
async function realizedRows() {
  const H = 'https://community-api.coinmetrics.io', base = '/v4/timeseries/asset-metrics?assets=btc&frequency=1d&start_time=2010-07-18&page_size=10000&metrics=';
  const tries = [[H, 'CapRealUSD,SplyCur,PriceUSD'], [H, 'CapMVRVCur,PriceUSD']];
  for (const [host, metrics] of tries) {
    try {
      const rows = []; let url = host + base + metrics;
      for (let k = 0; url && k < 5; k++) {
        const j = await getJSON(url);
        for (const d of (j && Array.isArray(j.data) ? j.data : [])) {
          const p = +d.PriceUSD, t = Math.floor(Date.parse(d.time) / 1000);
          const rp = +d.CapRealUSD > 0 && +d.SplyCur > 0 ? +d.CapRealUSD / +d.SplyCur : +d.CapMVRVCur > 0 ? p / +d.CapMVRVCur : null;
          if (rp > 0 && p > 0 && t > 0) rows.push({ t, p, rp });
        }
        url = j && j.next_page_url; await sleep(800);
      }
      if (rows.length > 1000) return { rows: rows.sort((a, b) => a.t - b.t), src: 'Coin Metrics ' + metrics.split(',')[0] };
      console.error('realized price via ' + metrics + ': only ' + rows.length + ' rows');
    } catch (e) { console.error('realized price via ' + metrics + ': ' + e.message.slice(0, 200)); }
  }
  return null;
}
// Fear & Greed history (alternative.me, the same source as the News page), newest first
async function fngHistory() {
  try { const j = await getJSON('https://api.alternative.me/fng/?limit=10'); return (j && Array.isArray(j.data) ? j.data : []).map(d => +d.value).filter(v => v >= 0 && v <= 100); }
  catch (e) { console.error('fear & greed: ' + e.message); return []; }
}
// Funding: average rate of the 30 busiest USDT perpetuals on each exchange that answers (GitHub's servers can't reach
// Binance or Bybit; the cloud server can). Gate /futures/usdt/tickers, Bybit /v5/market/tickers, Binance /fapi/v1/premiumIndex + ticker/24hr.
async function fundingNow() {
  const top = a => { const s = a.filter(x => isFinite(x.f) && x.v > 0).sort((x, y) => y.v - x.v).slice(0, 30); return s.length >= 10 ? s.reduce((t, x) => t + x.f, 0) / s.length : null; };
  const out = {};
  try { const g = await getJSON('https://api.gateio.ws/api/v4/futures/usdt/tickers'); out.gate = top((g || []).map(t => ({ f: parseFloat(t.funding_rate), v: +t.volume_24h_quote }))); } catch (e) { console.error('gate funding: ' + e.message); }
  try { const b = await getJSON('https://api.bybit.com/v5/market/tickers?category=linear'); out.bybit = top(((b && b.result && b.result.list) || []).filter(t => /USDT$/.test(t.symbol)).map(t => ({ f: parseFloat(t.fundingRate), v: +t.turnover24h }))); } catch (e) { console.error('bybit funding: ' + e.message); }
  try { const [pi, tk] = await Promise.all([getJSON('https://fapi.binance.com/fapi/v1/premiumIndex'), getJSON('https://fapi.binance.com/fapi/v1/ticker/24hr')]);
    const vol = new Map((tk || []).map(t => [t.symbol, +t.quoteVolume])); out.binance = top((pi || []).filter(t => /USDT$/.test(t.symbol)).map(t => ({ f: parseFloat(t.lastFundingRate), v: vol.get(t.symbol) || 0 }))); } catch (e) { console.error('binance funding: ' + e.message); }
  for (const k in out) if (out[k] == null) delete out[k];
  const v = Object.values(out); return { by: out, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
}
function bottomReport(cs, R, fng, fund) {
  const rows = R ? R.rows : [], last = rows.length ? rows[rows.length - 1] : null;
  const B = bottomChecks({ cs, rp: last && last.rp, fng, funding: fund && fund.avg });
  let streak = 0; const price = cs[cs.length - 1].close;
  if (last && price < last.rp) { streak = 1; for (let i = rows.length - 1; i >= 0 && rows[i].p < rows[i].rp; i--) if (rows[i].t < cs[cs.length - 1].time) streak++; }
  const eps = rpEpisodes(rows.filter(r => r.t >= Date.UTC(2011, 0, 1) / 1000)).filter(e => e.days >= 5).slice(-8)
    .map(e => ({ from: e.from, to: e.to, days: e.days, low: +e.low.toFixed(4), lowT: e.lowT, open: !!e.open }));
  const r5 = v => v == null ? null : +v.toPrecision(5);
  return { rp: last ? r5(last.rp) : null, rpT: last ? last.t : null, rpSrc: R ? R.src : null, streak, eps, fng: fng.slice(0, 10),
    funding: fund ? { avg: fund.avg == null ? null : +fund.avg.toPrecision(4), by: Object.fromEntries(Object.entries(fund.by).map(([k, v]) => [k, +v.toPrecision(4)])) } : null,
    checks: B.checks.map(c => ({ k: c.k, ok: c.ok, v: c.v == null ? null : +c.v.toPrecision(5) })), met: B.met, known: B.known };
}
// the gauge on past turning points, so the app can show how it read then (only dates the data covers)
const MARKS = [['Top', '2017-12-17'], ['Low', '2018-12-15'], ['Top', '2021-11-10'], ['Low', '2022-11-21']];
function report(cs) {
  const L = cs.length - 1, now = cycleAt(cs, L);
  if (!now || now.score == null) throw new Error('not enough history (' + cs.length + ' days)');
  const hist = [];
  for (let i = L; i >= 0; i -= 7) { const c = cycleAt(cs, i); if (c && c.score != null) hist.push([c.t, c.score, +c.price.toPrecision(6)]); }
  hist.reverse();
  const marks = [];
  for (const [k, d] of MARKS) { const t = Date.parse(d) / 1000, i = cs.findIndex(x => x.time >= t);
    if (i > 0 && cs[i].time - t < 3 * 86400) { const c = cycleAt(cs, i); if (c && c.score != null) marks.push({ k, d, s: c.score, p: +c.price.toPrecision(6) }); } }
  // the latest all-time high counts as a top once price is 20% or more below it
  if (now.athT && now.price < now.ath * 0.8) { const i = cs.findIndex(x => x.time === now.athT), c = i >= 0 ? cycleAt(cs, i) : null;
    if (c && c.score != null && !marks.some(m => m.d === day(now.athT))) marks.push({ k: 'Top', d: day(now.athT), s: c.score, p: +c.price.toPrecision(6) }); }
  // market light: what Bitcoin did 7 and 30 days after each past colour (cycle score of that day, no Fear & Greed history)
  const cyS = cs.map((_, i) => { const c = cycleAt(cs, i); return c ? c.score : null; });
  const lh = lightHistory(cs, cyS), r4 = v => v == null ? null : +v.toFixed(4), sq = o => o && { n: o.n, up: r4(o.up), med: r4(o.med), worst: r4(o.worst) };
  const light = { from: cs[Math.min(120, L)].time, k: {} };
  for (const k in lh) light.k[k] = { days: lh[k].days, eps: lh[k].eps, f7: sq(lh[k].f7), f30: sq(lh[k].f30) };
  const ph = cyclePhase(now.t * 1000);
  const m = {}; for (const k in now.m) m[k] = now.m[k] ? { v: +now.m[k].v.toFixed(4), s: now.m[k].s } : null;
  return { v: 1, updated: Math.floor(Date.now() / 1000), source: DEMO ? 'sample data' : 'Gate BTC/USDT daily', from: cs[0].time, days: cs.length,
    t: now.t, price: now.price, ath: now.ath, athT: now.athT, score: now.score, m,
    phase: ph && { k: ph.k, name: ph.name, days: ph.days, toNext: ph.toNext }, marks, hist, light, halving: null, bottom: null };
}
async function main() {
  let cs;
  if (DEMO) { const p = demoPairs().find(x => x.root === 'BTC'); cs = demoCandles(p, '1d', 2600); }
  else cs = await gateHistory();
  if (!DEMO && cs.length < 1500) throw new Error('only ' + cs.length + ' days of history; not publishing');
  const r = report(cs);
  if (DEMO) {   // sample realized price (0.75 × the 1-year average) and sample funding / Fear & Greed, no network
    const rows = cs.map((k, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 364); j <= i; j++) { s += cs[j].close; n++; } return { t: k.time, p: k.close, rp: 0.75 * s / n }; });
    r.bottom = bottomReport(cs, { rows, src: 'sample' }, [12, 15, 18, 9, 14, 20, 11], { avg: -0.00004, by: { gate: -0.00003, bybit: -0.00005 } });
  } else r.bottom = bottomReport(cs, await realizedRows(), await fngHistory(), await fundingNow());
  console.log('bottom: ' + r.bottom.met + ' of ' + r.bottom.known + ' met; realized price ' + r.bottom.rp + ' (' + r.bottom.rpSrc + '), ' + r.bottom.streak + ' days below; ' +
    r.bottom.checks.map(c => c.k + '=' + c.ok + (c.v == null ? '' : '(' + c.v + ')')).join(', ') + '; stretches ' + r.bottom.eps.map(e => day(e.from) + ' ' + e.days + 'd ' + Math.round(e.low * 100) + '%').join(', '));
  r.halving = DEMO ? { height: 925000, tipT: HALVING_T + 85000 * 590, sec: 590, src: 'sample' } : await halvingData();
  if (r.halving) { const c = halvingClock(Math.floor(Date.now() / 1000), r.halving); console.log('halving: block ' + r.halving.height + ' (' + r.halving.src + '), ' + r.halving.sec + ' s per block; day ' + c.since + ' since, ~' + c.left + ' days to block 1,050,000 (' + day(c.nextT) + ')'); }
  fs.writeFileSync(OUT, JSON.stringify(r));
  console.log('cycle: ' + r.days + ' days from ' + day(r.from) + '; score ' + r.score + ' (' + cycleZone(r.score)[1] + '); ' +
    Object.entries(r.m).map(([k, v]) => k + ' ' + (v ? v.v.toFixed(2) + '→' + v.s : '—')).join(', ') + '; phase ' + (r.phase && r.phase.name + ' day ' + r.phase.days) +
    '; past turning points ' + r.marks.map(x => x.k + ' ' + x.d + ' = ' + x.s).join(', ') +
    '; light ' + Object.entries(r.light.k).map(([k, v]) => k + ' ' + v.days + 'd/' + v.eps + ' times, 30d up ' + (v.f30 ? Math.round(v.f30.up * 100) + '%' : '—')).join(', '));
}
main().catch(e => { console.error('cycle failed: ' + (e && e.stack || e)); process.exit(1); });
`);
