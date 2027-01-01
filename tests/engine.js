// Engine tests: no look-ahead, trade rules, and a backtest stress run on sample data.
// The app's code is sliced by its section comments, so keep these markers in index.html:
//   "const DAY", "/* ---------- network", "/* ---------- sample data", "/* ---------- loading",
//   "/* ---------- indicators", "/* ---------- charts"
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); if (i < 0 || j < 0 || j < i) throw new Error('marker missing: ' + (i < 0 ? a : b)); return src.slice(i, j); };
global.location = { hostname: '876lab.github.io', pathname: '/futures-radar/' };
let code = cut('const DAY', '/* ---------- network').replace(/const LS=.*\n/, 'const LS={get:(k,d)=>d,set(){}};\n');
code += cut('/* ---------- sample data', '/* ---------- loading') + cut('/* ---------- indicators', '/* ---------- charts');
// the Fibonacci card's text (a broken card once stopped 4H/1D charts from drawing, 13 Nov 2026), with the helpers it needs
code += src.slice(src.indexOf('const esc='), src.indexOf('const DAY')) .replace(/const \$=.*\n/, '') + cut('function fibHTML(', 'function srHTML(');
code += `
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('FAIL:',m)}};
// 1. no look-ahead: a signal at a past candle must equal a fresh calculation on candles up to that point
state.pairs=demoPairs();state.mode='demo';buildGroups();
for(const p of state.pairs.slice(0,8))for(const tf of ['15m','1h']){
  const cs=demoCandles(p,tf,700),S=computeSeries(cs);
  for(let t=0;t<12;t++){const L=60+Math.floor(Math.random()*(cs.length-61));
    const a=analyzeAt(cs,S,L),b=analyze(cs.slice(0,L+1)),ra=recommend(a,cs,null,tf),rb=recommend(b,cs.slice(0,L+1),null,tf);
    ok(JSON.stringify([a.score,a.support,a.resist,ra.rec,ra.conf,ra.levels&&ra.levels.stop])===JSON.stringify([b.score,b.support,b.resist,rb.rec,rb.conf,rb.levels&&rb.levels.stop]),'look-ahead mismatch '+p.id+' '+tf+' L='+L);
    // neutral wording: the reading describes the chart, never tells the user what to do (labels only; rules unchanged)
    ok(({long:'Long setup',short:'Short setup',hold:'Wait',avoid:'No setup'})[ra.rec]===ra.headline,'neutral headline for '+ra.rec+': '+ra.headline);
    ok(!/\b(buy|sell|you should|hold\.|take profit)\b/i.test(ra.text),'imperative wording in reading text: '+ra.text)}}
// delisting dates from the exchanges' market lists
{const now=Date.UTC(2026,9,23),D=864e5,di=delistInfo;
ok(di('binance',{contractType:'PERPETUAL',deliveryDate:4133404800000},now)===null,'binance: 2100 placeholder is not a delisting');
ok(di('binance',{contractType:'PERPETUAL',deliveryDate:now+5*D},now).at===now+5*D,'binance: perpetual deliveryDate before 2100 is the delisting time');
ok(di('binance',{contractType:'CURRENT_QUARTER',deliveryDate:now+5*D},now)===null,'binance: quarterly expiry is not a delisting');
ok(di('binance',{contractType:'PERPETUAL',deliveryDate:now-D},now)===null,'binance: past date ignored');
ok(di('bybit',{contractType:'LinearPerpetual',deliveryTime:'0'},now)===null,'bybit: 0 means no delisting');
ok(di('bybit',{contractType:'LinearPerpetual',deliveryTime:String(now+3*D)},now).at===now+3*D,'bybit: perpetual deliveryTime is the delisting time');
ok(di('bybit',{contractType:'LinearFutures',deliveryTime:String(now+3*D)},now)===null,'bybit: dated futures delivery is not a delisting');
let g=di('gate',{delisting_time:(now+2*D)/1000,delisted_time:(now+3*D)/1000},now);ok(g&&g.at===now+3*D&&g.ro===now+2*D,'gate: delisted_time with reduce-only from delisting_time');
g=di('gate',{delisting_time:0,delisted_time:0},now);ok(g===null,'gate: zero times mean no delisting');
g=di('gate',{delisting_time:(now+2*D)/1000},now);ok(g&&g.at===now+2*D&&g.ro===null,'gate: only reduce-only time known');
ok(di('gate',{delisted_time:'junk'},now)===null&&di('binance',null,now)===null&&di('bybit',{deliveryTime:now+3000*D},now)===null,'junk, missing and far-future values ignored');}
// confirmation rule (owner's choice 24 Oct 2026): at least one of 4H/1D agrees and no delisting; liquidity and range are context
{const base={dir:1,tf:'15m',dirs:{'4h':1,'1d':1},range:0.08,vol:50e6,delisting:false};
let c=confirmSetup(base);ok(c.ok&&!c.pending,'confirm: both agree');
c=confirmSetup({...base,dirs:{'4h':1,'1d':-1}});ok(c.ok,'confirm: one agreeing is enough');
c=confirmSetup({...base,dirs:{'4h':-1,'1d':0}});ok(!c.ok&&!c.pending&&c.why==='bigger','confirm: neither agrees fails');
c=confirmSetup({...base,dir:-1,dirs:{'4h':1,'1d':-1}});ok(c.ok,'confirm: short with 1D down');
c=confirmSetup({...base,delisting:true});ok(!c.ok&&c.why==='delisting','confirm: delisting fails');
c=confirmSetup({...base,vol:750e3,range:0.42});ok(c.ok&&c.checks.filter(x=>x.state==='mid').length===2,'confirm: liquidity and range are context only');
c=confirmSetup({...base,dirs:{}});ok(!c.ok&&c.pending,'confirm: nothing loaded is pending');
c=confirmSetup({...base,dirs:{'4h':-1}});ok(!c.ok&&c.pending,'confirm: one disagreeing and one missing is pending');
c=confirmSetup({...base,dirs:{'1d':1}});ok(c.ok&&!c.pending,'confirm: one agreeing is enough even if the other is missing');
// EPIC on 23 Oct 2026: 15m long, 4H and 1D down, delisting announced
c=confirmSetup({dir:1,tf:'15m',dirs:{'4h':-1,'1d':-1},range:0.4253,vol:758e3,delisting:true});ok(!c.ok,'confirm: EPIC example not confirmed');
ok(Math.abs(range24([{time:0,high:2,low:1},{time:86400,high:1.2,low:1.1},{time:90000,high:1.3,low:1.0}])-0.3)<1e-9,'range24 uses only the last 24 hours');
ok(range24([])===null&&range24(null)===null,'range24 empty');
ok(JSON.stringify(delistTickers('Delisting of 1000PEPEUSDT and EPICUSDT Perpetual Contracts'))==='["PEPE","EPIC"]','delistTickers: contract names');
ok(JSON.stringify(delistTickers('Bybit Will Delist the EPIC/USDT Spot Trading Pair'))==='["EPIC"]','delistTickers: spot pair');
ok(delistTickers('New listing: EPICUSDT').length===0,'delistTickers: needs the word delist');}
// nightly backtest helpers
{const [lo,hi]=wilson(58,100);ok(Math.abs(lo-0.4821)<0.001&&Math.abs(hi-0.6719)<0.001,'wilson 58/100');
ok(wilson(0,0)[0]===0&&wilson(0,0)[1]===0,'wilson with no trades');
const s=btStat([{reach:true,r:1.2},{reach:false,r:-1},{reach:true,r:0.5},{reach:false,r:0.1}]);ok(s.n===4&&s.reach===0.5&&s.win===0.75&&Math.abs(s.avgR-0.2)<1e-9&&s.lo<0.5&&s.hi>0.5,'btStat');
ok(btStat([]).n===0,'btStat empty');
// company filings: tickers cleaned, links go to sec.gov EDGAR
ok(cleanTicker(' $sofi ')==='SOFI'&&cleanTicker('BRK.B')==='BRK.B'&&cleanTicker('<x>')===null&&cleanTicker('TOOLONGX')===null&&cleanTicker('')===null,'filings: ticker cleaning');
ok(cleanFilList(['googl','GOOGL','<b>',7,'sofi']).join()==='GOOGL,SOFI'&&cleanFilList('x').length===0,'filings: saved list cleaned');
ok(edgarURL('SOFI','10-Q')==='https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=SOFI&type=10-Q&dateb=&owner=include&count=40'&&!edgarURL('GOOGL','').includes('type='),'filings: EDGAR links');
// weekly / monthly candles (Gate builds them from daily ones) and the market light
{const D=86400,mon=Date.UTC(2026,9,26)/1000;
ok(barStart('1w',Date.UTC(2026,9,29,15)/1000)===mon&&barStart('1w',mon)===mon&&barStart('1w',mon-1)===mon-7*D,'barStart: weeks start Monday 00:00 UTC');
ok(barStart('1M',Date.UTC(2026,9,31,23)/1000)===Date.UTC(2026,9,1)/1000&&barStart('1M',Date.UTC(2026,10,1)/1000)===Date.UTC(2026,10,1)/1000&&barStart('1h',7300)===7200,'barStart: months start on the 1st; others unchanged');
const day=Array.from({length:10},(_,i)=>({time:Date.UTC(2026,9,23)/1000+i*D,open:100+i,high:105+i,low:95+i,close:101+i,volume:10}));
const w=aggCandles(day,'1w');ok(w.length===2&&w[0].time===mon-7*D&&w[0].open===100&&w[0].close===103&&w[0].high===107&&w[0].low===95&&w[0].volume===30&&w[1].time===mon&&w[1].open===103&&w[1].close===110&&w[1].volume===70,'aggCandles: Fri-Sun then a full week');
const m=aggCandles(day,'1M');ok(m.length===2&&m[0].close===109&&m[1].time===Date.UTC(2026,10,1)/1000&&m[1].open===109,'aggCandles: months split on the 1st');
ok(demoCandles(state.pairs[0],'1M',400).every((k,i,a)=>!i||k.time>a[i-1].time),'demo monthly candles are in order');
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const mk=steps=>{let p=100,t=Date.UTC(2025,0,1)/1000;return steps.map(r=>{const o=p;p=p*(1+r);const k={time:t,open:o,high:Math.max(o,p)*1.004,low:Math.min(o,p)*0.996,close:p,volume:1};t+=D;return k})};
const calm=Array.from({length:300},()=>(rnd()-0.5)*0.02);
const rally=mk([...calm,...Array.from({length:30},()=>0.016)]),crash=mk([...calm,...Array.from({length:12},()=>-0.03)]),
  storm=mk([...calm,...Array.from({length:20},(_,i)=>i%2?0.07:-0.065)]),flat=mk([...calm,...Array.from({length:20},()=>(rnd()-0.5)*0.01)]);
const at=(cs,ext)=>lightAt(cs,lightSeries(cs),cs.length-1,ext);
const a=at(rally,{fng:80,cycle:50}),b=at(crash,{fng:10,cycle:25}),c=at(storm,{fng:50,cycle:50}),f=at(flat,{fng:50,cycle:50});
ok(a&&a.k==='red'&&a.hot>=3,'light: fast rally with greed is red ('+(a&&a.k+' '+a.hot+'/'+a.cold)+')');
ok(b&&b.k==='green'&&b.cold>=3&&b.why.includes('dd'),'light: hard fall with fear is green ('+(b&&b.k+' '+b.hot+'/'+b.cold)+')');
ok(c&&c.k==='purple'&&c.storm&&c.hot<3&&c.cold<3,'light: big swings without an extreme are purple ('+(c&&c.k+' '+c.volPct)+')');
ok(f&&f.k==='amber'&&!f.storm,'light: calm sideways is amber ('+(f&&f.k+' '+f.volPct)+')');
ok(at(crash,{})&&at(crash,{}).fng===null&&lightAt(crash.slice(0,100),lightSeries(crash.slice(0,100)),99)===null,'light: works without Fear & Greed; needs 120+ days');
const S=lightSeries(storm);let same=true;for(const i of [150,200,250,300,315]){const x=lightAt(storm,S,i,{cycle:40}),y=lightAt(storm.slice(0,i+1),lightSeries(storm.slice(0,i+1)),i,{cycle:40});if(JSON.stringify(x)!==JSON.stringify(y))same=false}
ok(same,'light: no look-ahead (same reading on data cut at that day)');
const h=lightHistory(storm,null),tot=Object.values(h).reduce((s,x)=>s+x.days,0);
ok(tot===storm.length-120&&Object.values(h).every(x=>x.eps>=1&&x.eps<=x.days&&(!x.f30||x.f30.up>=0&&x.f30.up<=1)),'light history: every day counted once, sane stats ('+tot+')');}
// support and resistance zones from swing points (information only)
{const bar=(t,h,l)=>({time:t*3600,open:(h+l)/2,high:h,low:l,close:(h+l)/2,volume:1});
// price bounces between ~90 (floor) and ~110 (ceiling) three times, then sits at 100
const path=[];for(let r=0;r<3;r++){for(let i=0;i<10;i++)path.push(90+i*2);for(let i=0;i<10;i++)path.push(110-i*2)}for(let i=0;i<10;i++)path.push(100);
const cs=path.map((m,i)=>bar(i,m+1,m-1));
const P=pivots(cs,5,0);ok(P.hi.length>=3&&P.lo.length>=2&&P.hi.every(x=>Math.abs(x.p-111)<1e-9),'pivots: swing highs at the ceiling ('+P.hi.length+' highs, '+P.lo.length+' lows)');
const r=srLevels(cs,2);
ok(r&&r.res.length===1&&Math.abs(r.res[0].p-111)<1e-9&&r.res[0].tests===3&&r.sup.length===2&&r.sup.some(z=>Math.abs(z.p-89)<0.01&&z.tests>=2)&&Math.abs(r.sup[0].p-91)<0.01,'sr: ceiling is resistance tested 3 times, floor is support ('+JSON.stringify(r&&[r.res.map(z=>[z.p,z.tests]),r.sup.map(z=>[z.p,z.tests])])+')');
ok(r.res[0].dist>0&&r.sup.every(z=>z.dist<0&&!z.flip)&&!r.at,'sr: distances, nearest first, no flip on a plain floor');
// break above the ceiling: old resistance (111) becomes support marked as a flip
const up=[...path,...[104,108,112,116,120,124,126,122,118,116,118,120,122,124,123,122].map(x=>x)],cs2=up.map((m,i)=>bar(i,m+1,m-1)),r2=srLevels(cs2,2);
const old=r2&&r2.sup.find(z=>Math.abs(z.p-111)<1);ok(old&&old.flip,'sr: broken resistance listed as support that was resistance');
// price sitting inside a zone is "being tested"
const cs3=[...cs,bar(60,111.4,110.6)],r3=srLevels(cs3,2);ok(r3&&r3.at&&Math.abs(r3.at.p-111)<1e-9,'sr: price at the ceiling is testing it');
ok(srLevels(cs.slice(0,12),2)===null&&srLevels(cs,0)===null,'sr: needs enough candles and an ATR');
// no look-ahead: levels at a past candle equal levels computed on candles cut there
let conf=true;for(const L of [25,30,40,50,61]){const q=pivots(cs2.slice(0,L+1),5,0);if([...q.hi,...q.lo].some(x=>x.i>L-5))conf=false}
ok(conf,'sr: a turning point counts only after 5 later candles confirm it');}
// price alerts (kept on the device)
{const t0=Date.UTC(2026,10,3,12);
const up=newAlert('INTC','INTC',40,36.5,t0),dn=newAlert('BTC','BTC',60000,78000,t0);
ok(up.d===1&&dn.d===-1&&up.hit===null&&newAlert('X','X',10,10,t0)===null&&newAlert('X','X',0,10,t0)===null&&newAlert('X','X',5,0,t0)===null,'alerts: direction from price now; no alert at the current price, zero or no price');
ok(!alertHit(up,39.99)&&alertHit(up,40)&&alertHit(up,41)&&!alertHit(dn,60000.01)&&alertHit(dn,59000),'alerts: rings at or past the price in its direction');
ok(!alertHit(Object.assign({},up,{hit:t0}),45),'alerts: a reached alert does not ring again');
const H=3600,cs=[{time:t0/1000-H,high:41,low:35},{time:t0/1000,high:39,low:36},{time:t0/1000+H,high:40.2,low:38},{time:t0/1000+2*H,high:42,low:39}];
const hit=alertTouched(up,cs);ok(hit&&hit.at===t0+H*1000,'alerts: closed-app check ignores candles before the alert, finds the first after');
ok(alertTouched(newAlert('INTC','INTC',30,36.5,t0),cs)===null&&alertTouched(Object.assign({},up,{hit:1}),cs)===null,'alerts: nothing touched, or already reached');
const many=Array.from({length:70},(_,i)=>newAlert('M'+i,'M',10+i,5,t0));
const cl=cleanAlerts([up,up,dn,null,'x',{k:'<b>',p:-1,d:1,t:1},{k:'A',p:5,d:2,t:1},{k:'A',p:5,d:1,t:'1'},{...up,p:41,id:'bad id <x>'}]);
{const d2=cleanAlerts([up,{...up,id:'other-id',t:up.t+1},{...up,id:'hit-copy',hit:5}]);ok(d2.length===2&&d2[0].id===up.id&&d2[1].id==='hit-copy','alerts: the same waiting alert twice is kept once ('+d2.length+')');}
ok(cl.length===3&&cl[0].id===up.id&&cl[2].id!==up.id&&!cl[2].id.includes('<')&&cleanAlerts(many).length===AL_MAX&&cleanAlerts('x').length===0,'alerts: saved list cleaned, duplicates dropped, capped at '+AL_MAX+' ('+cl.length+')');}
// price alerts: far-away prices and typo suggestions (owner typed $132.90 for ZEC at $1,133)
ok(alertFar(132.9,1133.5)&&!alertFar(40,36.5)&&!alertFar(74900,76706)&&!alertFar(0,10),'alerts: far from price (over 25%) is flagged');
ok(alertTypo(132.9,1133.5)[0]===1132.9&&alertTypo(7490,76706).join()==='77490,74900'&&alertTypo(767060,76806)[0]===76706&&alertTypo(1.85,0.1855)[0]===0.185&&alertTypo(11133.5,1135)[0]===1133.5&&!alertTypo(11335,1133.5).length,'alerts: typo suggestions (missing digit, extra digit, decimal point)');
ok(!alertTypo(40,36.5).length&&!alertTypo(5,36.5).length&&!alertTypo(0,1).length,'alerts: no suggestion when nothing lands near the price');
// company profiles for stock futures and US market hours
{const miss=[...STOCKS].filter(t=>!CO[t]||!CO_EX[CO[t][0]]||typeof CO[t][1]!=='string');
ok(!miss.length,'company profiles: every stock has an exchange and description (missing: '+miss.join(' ')+')');
ok(Object.values(CO).every(c=>c[1].length>=30&&c[1].length<=260&&!/\b(buy|sell|undervalued|cheap|should)\b/i.test(c[1])),'company profiles: short, factual wording');
ok(CO.WMT[0]==='N'&&CO.SHOP[0]==='N'&&CO.BMNR[0]==='Y'&&CO.INTC[0]==='N'&&CO.JPM[0]==='Y'&&CO.PLTR[0]==='N','company profiles: listings checked 4 Nov 2026');
const ny=(y,m,d,h,mi)=>Date.UTC(y,m,d,h+5,mi);   // November: New York is UTC-5
ok(usMarket(ny(2026,10,4,10,0)).open&&!usMarket(ny(2026,10,4,9,29)).open&&usMarket(ny(2026,10,4,9,30)).open&&!usMarket(ny(2026,10,4,16,0)).open,'US market hours: 9:30am to 4pm New York time');
ok(!usMarket(ny(2026,10,7,12,0)).open&&!usMarket(ny(2026,10,8,12,0)).open,'US market hours: closed at weekends');
ok(usMarket(Date.UTC(2026,6,1,13,45)).open&&!usMarket(Date.UTC(2026,6,1,20,30)).open,'US market hours follow New York summer time');}
// 200-week EMA lookup: own week on the 1W chart, last completed week elsewhere
{const W0=Date.UTC(2021,0,4)/1000,wk=Array.from({length:260},(_,i)=>({time:W0+i*604800,open:100+i,high:101+i,low:99+i,close:100+i,volume:1}));
ok(w200Series(wk.slice(0,199))===null,'200W EMA: needs 200 weeks');
const W=w200Series(wk),last=wk[259].time,e=ema(wk.map(k=>k.close),200);
ok(Math.abs(w200At(W,last,true)-e[259])<1e-9&&Math.abs(w200At(W,last+3*86400,false)-e[258])<1e-9&&Math.abs(w200At(W,last+3*86400+3600,false)-e[258])<1e-9,'200W EMA: 1W uses its own week, smaller candles use the last completed week');
ok(w200At(W,wk[199].time,false)===null&&w200At(W,wk[200].time+60,false)===e[199],'200W EMA: nothing before the first full 200 weeks');
ok(w200At(W,last+30*86400,false)===e[259],'200W EMA: after the last weekly candle, the latest value');}
// simulator in dollars (plain summary)
{const T=(r,cost,how,t0,t1)=>({r,cost,how,t0,t1});
const tr=[T(-1.05,0.05,'stop',0,3600),T(0.68,0.07,'breakeven',3600,7200),T(2.9,0.1,'target',7200,86400*3),T(0.04,0.06,'time',100,200),T(-1.04,0.04,'stop',300,400)];
const M=simMoney(tr,1000,2);
ok(M.risk===20&&M.n===5&&M.wins===2&&M.losses===2&&M.even===1,'sim money: $20 risk, 2 won, 2 lost, 1 even');
ok(Math.abs(M.net-(-1.05+0.68+2.9+0.04-1.04)*20)<1e-9&&Math.abs(M.fees-0.32*20)<1e-9&&Math.abs(M.beforeFees-M.net-M.fees)<1e-9&&Math.abs(M.end-1000-M.net)<1e-9,'sim money: net, fees and end balance');
ok(Math.abs(M.avgWin-(0.68+2.9)/2*20)<1e-9&&Math.abs(M.avgLoss-(-1.045*20))<1e-9&&M.how.stop===2&&Math.abs(M.days-3)<1e-9,'sim money: typical win and loss, exits, days covered');
ok(simMoney([],100,2).n===0&&simMoney([],100,2).net===0,'sim money: no trades');
ok(fmtDur(1800)==='30 min'&&fmtDur(3600)==='1 hour'&&fmtDur(5*3600)==='5 hours'&&fmtDur(30*3600)==='30 hours'&&fmtDur(3*86400)==='3 days','durations in words');}
// RSI divergence (information only): regular bearish/bullish divergence, known 3 candles after the second swing
{const H=3600,mk=(arr,rs)=>arr.map((m,i)=>({time:i*H,open:m,high:m+0.5,low:m-0.5,close:m,volume:1}));
// two rising price highs at i=10 and i=30, with RSI lower at the second: bearish
const prices=[],rsi=[];for(let i=0;i<45;i++){const peak1=10-Math.abs(i-10),peak2=12-Math.abs(i-30);const p=i<20?100+Math.max(0,peak1):100+Math.max(0,peak2);prices.push(p);rsi.push(i<20?50+Math.max(0,peak1)*2.5:50+Math.max(0,peak2)*1.2)}
const cs=mk(prices),d=rsiDivergences(cs,rsi,0);
ok(d.length===1&&d[0].dir===-1&&d[0].a.i===10&&d[0].b.i===30&&d[0].at===33,'divergence: higher high with lower RSI high is bearish, known 3 candles later ('+JSON.stringify(d.map(x=>[x.dir,x.a.i,x.b.i,x.at]))+')');
ok(divAt(d,32,20)===null&&divAt(d,33,20)===d[0]&&divAt(d,53,20)===d[0]&&divAt(d,54,20)===null,'divergence: only from its confirmation candle, for 20 candles');
const r2=rsi.map((v,i)=>i<20?v:50+(v-50)*3);ok(rsiDivergences(cs,r2,0).length===0,'divergence: no divergence when RSI confirms the new high');
const inv=mk(prices.map(p=>200-p)),rinv=rsi.map(v=>100-v);const d2=rsiDivergences(inv,rinv,0);ok(d2.length===1&&d2[0].dir===1,'divergence: lower low with higher RSI low is bullish');
let same=true;for(const L of [33,36,44]){const a=rsiDivergences(cs.slice(0,L+1),rsi.slice(0,L+1),0),b=d.filter(x=>x.at<=L);if(JSON.stringify(a)!==JSON.stringify(b))same=false}
ok(same,'divergence: no look-ahead (same result on data cut at each candle)');
// chart marks sit on the candle where each divergence was spotted (owner request 10 Dec 2026), never on the swing itself
const Tm=cs.map(k=>k.time+5),dm=divMarkList(d.concat(d2),Tm,'#reg','#hid');
ok(dm.length===2&&dm[0].time===Tm[33]&&dm[0].time!==Tm[30]&&dm[0].position==='aboveBar'&&dm[0].text==='Div'&&dm[0].color==='#reg'&&dm[1].position==='belowBar','divergence marks: on the confirmation candle ('+JSON.stringify(dm.map(m=>[m.time,m.position]))+')');
ok(divMarkList([{kind:'hidden',dir:1,at:2}],Tm,'#reg','#hid')[0].text==='HDiv'&&divMarkList([{kind:'hidden',dir:1,at:2}],Tm,'#reg','#hid')[0].color==='#hid'&&divMarkList([{dir:1,at:999}],Tm,'a','b').length===0&&divMarkList(null,Tm,'a','b').length===0,'divergence marks: hidden in its own colour, marks past the chart dropped');}
// backtest lab: picks must beat today's rules on both halves
{const base={f:'Confirmed setups (what Setups shows)',e:"Today's stop and targets",n:2000,avgR:-0.1,older:-0.05,newer:-0.15,nOld:1000,nNew:1000};
const a={f:'4H only, confirmed',e:'x',n:600,avgR:0.05,older:0.02,newer:0.08,nOld:300,nNew:300},b={f:'y',e:'x',n:600,avgR:0.2,older:0.5,newer:-0.2,nOld:300,nNew:300},c={f:'z',e:'x',n:90,avgR:0.5,older:0.5,newer:0.5,nOld:45,nNew:45};
const L=cleanLab({rows:[base,a,b,c,{f:'bad'}],div:{'1h':{n:10,turn:0.6},'15m':{n:3,turn:0.5},'5m':{n:1,turn:1}},flip:{},base:{},divGroup:[]});
const P=labPicks(L,200);ok(L.rows.length===4&&P.base&&P.picks.length===1&&P.picks[0].f==='4H only, confirmed'&&L.div['15m'].n===3&&!L.div['5m'],'lab: only ideas better on both halves with enough trades are picked');
ok(cleanLab(null)===null&&cleanLab({rows:[]})===null,'lab: missing or empty');
// wave dots on 4H (measured only, 20 Nov 2026): the 4H numbers and 4H holds survive cleaning, junk is dropped, old files still read
const W4=cleanLab({rows:[base],waveUp:{'1d':{n:40,turn:0.5},'4h':{n:300,turn:0.52}},waveDn:{'4h':{n:'x',turn:2}},waveHold4h:{up:{30:{n:50,pos:0.6,med:0.02},45:{n:5,pos:1,med:1}},dn:{60:{n:20,pos:7,med:0.01}},base:null}});
ok(cleanLab({rows:[base],waveHold1h:{up:{30:{n:12,pos:0.5,med:0.01}}}}).waveHold1h.up[30].n===12,'lab: 1H wave holds kept');
ok(W4.waveUp['4h'].n===300&&W4.waveUp['1d'].n===40&&!W4.waveDn['4h']&&W4.waveHold4h.up[30].pos===0.6&&!W4.waveHold4h.up[45]&&W4.waveHold4h.dn[60].pos===1&&Object.keys(W4.waveHold4h.base).length===0,'lab: 4H wave numbers and holds kept and clamped');
ok(Object.keys(L.waveHold4h.up).length===0&&Object.keys(L.waveHold.up).length===0,'lab: files without wave holds still read');
// bubble stages measured nightly (24 Nov 2026 review): known stages and 'all' kept and clamped, unknown keys dropped, old files read
const BH=cleanLab({rows:[base],bubbleHold:{greed:{30:{n:40,pos:0.4,med:-0.05},60:{n:'x',pos:1,med:0}},all:{90:{n:900,pos:3,med:50}},hack:{30:{n:5,pos:0.5,med:0}},despair:null}}).bubbleHold;
ok(BH.greed[30].pos===0.4&&!BH.greed[60]&&BH.all[90].pos===1&&BH.all[90].med===20&&!BH.hack&&!BH.despair,'lab: bubble-stage holds kept, clamped, unknown stages dropped');
ok(Object.keys(L.bubbleHold).length===0,'lab: files without bubble stages still read');}
// bubbleSamples: every 7th closed day, stage from candles up to that day only, 'all' = every sampled day, no-trading days skipped
{const d=demoCandles(state.pairs[0],'1d',700),S=computeSeries(d),W=waveSignals(d,S.at,1),B=bubbleSamples(d,S,W,7,40);
const tot=h=>Object.keys(B).filter(k=>k!=='all').reduce((a,k)=>a+((B[k][h]||[]).length),0);
ok(B.all&&B.all[30].length>20&&tot(30)===B.all[30].length&&tot(90)===B.all[90].length&&Object.keys(B).every(k=>k==='all'||BUBBLE[k]),'bubble samples: every sampled day has one known stage');
let same=true;for(const L of [301,399,504,602]){const cut=d.slice(0,L+1),a=bubbleStage(cut,computeSeries(cut),waveSignals(cut,computeSeries(cut).at,1)),b=bubbleStage(d.slice(0,L+1),S,W);if(!a||!b||a.k!==b.k)same=false}
ok(same,'bubble samples: stage on a past day equals a fresh reading on candles up to that day (no look-ahead)');
const i0=Math.ceil(300/7)*7,r=bubbleStage(d.slice(0,i0+1),S,W),mv=d[i0+30].close/d[i0].close-1;
ok(r&&B[r.k][30].some(x=>Math.abs(x-mv)<1e-12),'bubble samples: 30-day move recorded under the stage of that day');
const fl=d.map((k,i)=>i===i0?Object.assign({},k,{high:k.close,low:k.close,open:k.close}):k),Bf=bubbleSamples(fl,S,W,7,40);
ok(Bf.all[30].length===B.all[30].length-1,'bubble samples: a day with no trading is skipped');
ok(Object.keys(bubbleSamples(d,S,{len:0},7)).length===0&&Object.keys(bubbleSamples(null,S,W,7)).length===0,'bubble samples: nothing without a long average or candles');}
// halving clock (owner request 22 Nov 2026): days since block 840,000, days to block 1,050,000 from the block pace
{const D=86400,now=HALVING_T+946*D+3600,h={height:976000,tipT:now-600,sec:600},c=halvingClock(now,h);
ok(c.since===946&&c.live&&c.blocks===74000&&Math.abs(c.nextT-(now-600+74000*600))<1&&c.left===Math.ceil((74000*600-600)/D),'halving: days since, blocks left and estimated date ('+c.since+' / '+c.left+')');
ok(c.pct>0.6&&c.pct<0.7,'halving: share of the way through the cycle ('+c.pct.toFixed(3)+')');
const f=halvingClock(now,null);ok(!f.live&&f.nextT===NEXT_HALVING/1000&&f.since===946&&f.blocks===null,'halving: fixed April 2028 estimate without block data');
ok(!halvingClock(now,{height:976000,tipT:now,sec:90}).live&&!halvingClock(now,{height:5,tipT:now,sec:600}).live,'halving: implausible block data ignored');
const d=halvingClock(now,{height:1050003,tipT:now-100,sec:600});ok(d.done&&d.left===0,'halving: next halving reached');}
// 52-week range (owner request 20 Nov 2026): wicks count, only the last 365 days, live price included, short history flagged
{const D=86400,now=1000*D,mk=(t,h,l,c)=>({time:t,open:c,high:h,low:l,close:c}),cs=[mk(now-500*D,500,1,100),mk(now-300*D,180,90,150),mk(now-100*D,140,60,80),mk(now-D,110,95,100),mk(now,104,99,100)];
const Y=yearRange(cs,100,now);ok(Y.hi===180&&Y.lo===60&&Y.hiT===now-300*D&&Y.loT===now-100*D&&!Y.short,'52w: high and low from wicks of the last 365 days only');
ok(Math.abs(Y.pos-1/3)<1e-9&&Math.abs(Y.fromHi+80/180)<1e-9&&Math.abs(Y.fromLo-40/60)<1e-9,'52w: place in the range and distance from high/low');
const U=yearRange(cs,200,now);ok(U.hi===200&&U.hiT===now&&U.pos===1,'52w: a live price above the old high is the new high');
const S=yearRange(cs.slice(2),100,now);ok(S.short&&S.days===100&&S.lo===60,'52w: under a year of history reads "since listing"');
ok(yearRange([],1,now)===null&&yearRange(null,1,now)===null,'52w: nothing without candles');
const tx=x=>x.split('<').map(q=>q.slice(q.indexOf('>')+1)).join(' ').split(' ').filter(Boolean).join(' '),h=tx(yearHTML(Y)),hs=tx(yearHTML(S));
ok(h.includes('52-week range')&&h.includes('44% under the high')&&h.includes('67% above the low')&&!h.includes('NaN')&&!h.includes('undefined')&&hs.includes('since listing (100 days)'),'52w: text ('+h.slice(0,140)+')');}
// price tags (owner report 20 Nov 2026): close tags merge into the more important one, Entry always shows, tags on the live price keep only their name
{const T=(name,y)=>({name,y}),P=tagPlan([T('Entry',100),T('Stop',40),T('R2',45),T('R1',70),T('S1',160),T('Box bottom',150),T('TP1',220),T('S2',300)],98,17);
ok(P[0].label&&P[0].title==='Entry','tags: Entry always shown even on the live price');
ok(P[1].label&&P[1].title==='Stop · R2'&&!P[2].label&&P[2].title==='','tags: R2 two pixels from Stop merges into "Stop · R2"');
ok(P[3].label&&P[4].label&&P[4].title==='S1 · Box bottom'&&!P[5].label&&P[6].label&&P[7].label,'tags: far-apart tags all shown, near ones merged ('+JSON.stringify(P.map(x=>x.title))+')');
const Q=tagPlan([T('R1',112),T('S1',86)],100,17);ok(Q[0].label&&Q[0].title==='R1'&&Q[1].label&&Q[1].title==='S1','tags: R1 and S1 right next to the live price keep their tags (owner report 21 Nov)');
const R=tagPlan([T('Stop',50),T('R1',52),T('R2',54),T('S1',56)],null,17);ok(R[0].title==='Stop · R1 +2'&&R.filter(x=>x.label).length===1,'tags: three merged names shown as "+2"');
const N=tagPlan([T('R1',null),T('S1',NaN)],null,17);ok(N[0].label&&N[1].label,'tags: off-screen tags left alone');
const idx=new Map([[10,0],[11,1],[12,2],[13,3],[14,4]]),mk=[{time:10,text:'Hunt'},{time:12,text:'Div'},{time:14,text:'B'}],E=edgeMarks(mk,idx,0.5);
ok(E[0].text===''&&E[1].text===''&&E[2].text==='B'&&mk[0].text==='Hunt'&&E.length===3,'chart marks: text dropped only at the left edge, marks kept');}
// wave dots on 4H candles: same rules as 1D (20 vs 200 candles), no look-ahead
{const d4=demoCandles(state.pairs[1],'4h',600),S4=computeSeries(d4),W=waveSignals(d4,S4.at,1);let same=true;
for(const L of [260,400,520,599]){const a=waveSignals(d4.slice(0,L+1),S4.at.slice(0,L+1),1).sig,b=W.sig.filter(w=>w.i<=L);if(JSON.stringify(a)!==JSON.stringify(b))same=false}
ok(W.len===200&&same,'wave 4H: 200-candle average and no look-ahead ('+W.sig.length+' dots on sample data)');}
// hidden divergence and stop-hunts (information only)
{const H=3600,mk=arr=>arr.map((m,i)=>({time:i*H,open:m,high:m+0.5,low:m-0.5,close:m,volume:1}));
// uptrend pullbacks: lows at i=10 (100) and i=30 (103, a higher low) while RSI lows go 40 -> 34: hidden bullish
const pr=[],rs=[];for(let i=0;i<45;i++){const d1=Math.abs(i-10),d2=Math.abs(i-30);pr.push(i<20?100+Math.min(d1,10)*0.8:103+Math.min(d2,10)*0.8);rs.push(i<20?40+Math.min(d1,10)*2:34+Math.min(d2,10)*2.5)}
const cs=mk(pr),e50=pr.map(()=>95),d=rsiDivergences(cs,rs,0,e50),hd=d.filter(x=>x.kind==='hidden');
ok(hd.length===1&&hd[0].dir===1&&hd[0].a.i===10&&hd[0].b.i===30&&hd[0].at===33,'hidden divergence: higher low with lower RSI low in an uptrend ('+JSON.stringify(d.map(x=>[x.kind,x.dir,x.a.i,x.b.i]))+')');
ok(rsiDivergences(cs,rs,0,pr.map(()=>110)).filter(x=>x.kind==='hidden').length===0&&rsiDivergences(cs,rs,0).filter(x=>x.kind==='hidden').length===0,'hidden divergence: only with price above its 50-candle average (and only when it is passed)');
ok(divAt(d,40,20)===null&&divAt(d,40,20,'hidden')===hd[0],'divAt keeps regular and hidden apart');
// stop-hunt: swing high 110 at i=10, closes stay below it, then i=30 spikes to 111 and closes at 107
const c=[];for(let i=0;i<40;i++){const m=i===10?109:104+Math.sin(i)*1.5;c.push({time:i*H,open:m,high:i===10?110:m+0.6,low:m-0.6,close:m,volume:1})}
c[30]={time:30*H,open:106,high:111,low:105.5,close:107,volume:1};const atr=c.map(()=>2);
const h=stopHunts(c,atr,0),bear=h.filter(x=>x.dir<0);
ok(bear.length===1&&bear[0].i===30&&bear[0].level===110&&bear[0].j===10&&bear[0].ext===111,'stop-hunt: wick above a swing high that closes back below ('+JSON.stringify(h)+')');
const c2=c.map(k=>({...k}));c2[30]={...c2[30],close:110.5};ok(stopHunts(c2,atr,0).filter(x=>x.dir<0).length===0,'stop-hunt: a close above the high is a breakout, not a hunt');
const c3=c.map(k=>({...k}));c3[20]={...c3[20],close:110.2,high:110.4};{const h3=stopHunts(c3,atr,0).filter(x=>x.dir<0);ok(!h3.some(x=>x.level===110)&&h3.some(x=>x.level===110.4),'stop-hunt: a level already closed past is not reused (the newer swing high is)')}
const c4=c.map(k=>({...k}));c4[30]={...c4[30],high:110.2};ok(stopHunts(c4,atr,0).filter(x=>x.dir<0).length===0,'stop-hunt: needs a wick at least 0.15 ATR past the level');
let same=true;for(const L of [29,30,35]){const a=stopHunts(c.slice(0,L+1),atr.slice(0,L+1),0),b=h.filter(x=>x.at<=L);if(JSON.stringify(a)!==JSON.stringify(b))same=false}
ok(same,'stop-hunt: no look-ahead');}
// wave signals (1D, owner request 7 Nov 2026): WaveTrend maths, long-average fallback, rules, no look-ahead
{ok(waveLen(400)===200&&waveLen(220)===200&&waveLen(219)===100&&waveLen(120)===100&&waveLen(119)===50&&waveLen(70)===50&&waveLen(69)===0,'wave: long average 200 → 100 → 50 → none by history');
const flat=Array.from({length:80},(_,i)=>({time:i*86400,open:100,high:101,low:99,close:100})),wf=waveTrend(flat);
ok(wf.w1[79]!=null&&Math.abs(wf.w1[79])<1e-9&&Math.abs(wf.w2[79])<1e-9,'wave: flat prices give a zero wave');
const rise=Array.from({length:80},(_,i)=>({time:i*86400,open:100+i,high:101+i,low:99+i,close:100+i})),wr=waveTrend(rise);ok(wr.w1[79]>WAVE_OB,'wave: a steady rise reads overheated ('+wr.w1[79].toFixed(1)+')');
// a long rise, a slide back to the long average, then a sharp drop and bounce: a low-wave dot, and none while above the average
const cs=[];let p=100;for(let i=0;i<300;i++){p=i<200?p*1.004:i<285?p*0.994:i<290?p*0.97:p*1.02;cs.push({time:i*86400,open:p,high:p*1.01,low:p*0.99,close:p})}
const at=computeSeries(cs).at,W=waveSignals(cs,at,1),up=W.sig.filter(w=>w.dir>0);
ok(W.len===200&&up.length>=1&&up.every(w=>w.i>=285&&w.w<=WAVE_OS&&W.e20[w.i]<=W.eL[w.i]*1.01),'wave: low-wave dot after the drop, with the 20-day at the 200-day ('+JSON.stringify(up.map(w=>w.i))+')');
const hi=W.sig.filter(w=>w.dir<0);ok(hi.every(w=>cs[w.i].close>=W.eL[w.i]+3*at[w.i]&&w.w>=WAVE_OB),'wave: high-wave dots only when stretched 3 ATR above the average');
const sp=W.sig.filter(w=>w.dir>0).map(w=>w.i);ok(sp.every((v,k)=>!k||v-sp[k-1]>5),'wave: same-side dots at least 6 days apart');
const d=demoCandles(state.pairs[0],'1d',400),Sd=computeSeries(d),Wd=waveSignals(d,Sd.at,1);let same=true;
for(const L of [250,300,350,399]){const a=waveSignals(d.slice(0,L+1),Sd.at.slice(0,L+1),1).sig,b=Wd.sig.filter(w=>w.i<=L);if(JSON.stringify(a)!==JSON.stringify(b))same=false}
{const g0=up[0].i,s1=waveStatus(cs.slice(0,g0+4),14),s2=waveStatus(cs.slice(0,g0+30),14);
ok(s1&&s1.dot&&s1.dot.ago===3&&s1.dot.price===cs[g0].close&&Math.abs(s1.dot.since-(cs[g0+3].close/cs[g0].close-1))<1e-12&&!s1.near,'oversold tab: green dot 3 days ago, price and move since');
ok(s2&&(!s2.dot||s2.dot.ago<=14),'oversold tab: dots older than 14 days drop off');
ok(waveStatus(cs.slice(0,60),14)===null&&waveStatus(null,14)===null,'oversold tab: no status without enough history');
const it=[{g:'a',st:{dot:{w:-60,ago:2}}},{g:'b',st:{dot:{w:-75,ago:9}}},{g:'c',st:{near:true,w:-58}},{g:'d',st:{near:true,w:-70}},{g:'e',st:null},{g:'f',st:{dot:null,near:false,w:10}}];
const rk=waveRank(it,10);ok(rk.dots.map(x=>x.g).join()==='b,a'&&rk.near.map(x=>x.g).join()==='d,c'&&waveRank(it,1).dots.length===1,'oversold tab: deepest dot first, lowest wave first, capped');}
// chart breakdown (1D): sections, neutral wording, falling-market reading
{const dc=[];let q=1800;for(let j=0;j<260;j++){q=j<200?q*1.002:j<255?q*0.985:q*0.93;dc.push({time:j*86400,open:q*1.01,high:q*1.02,low:q*0.97,close:q,volume:j===257?9e6:1e6})}
const Sb=computeSeries(dc),Wb=waveSignals(dc,Sb.at,1),B=chartBrief(dc,Sb,{wave:Wb,divs:[],hunts:[],sr:srLevels(dc,Sb.at[259]),rc:{headline:'No setup'},acct:1000,risk:2});
const txt=B?B.sections.map(x=>x.h+' '+x.lines.join(' ')).join(' '):'';
ok(B&&B.trend==='down'&&B.sections.map(x=>x.h).join('|')==='Trend|Latest move|Signals on this chart|How stretched|Key levels|The two sides|Sizing example','chart brief: sections in order, downtrend ('+(B&&B.trend)+')');
ok(/Strong downtrend/.test(txt)&&/heavy selling/.test(txt)&&/very stretched/.test(txt)&&txt.includes('risks $20.00'),'chart brief: reads the crash, the volume, the stretch and the $20 risk');
ok(!/\b(you should|buy now|sell now|go long|go short|enter)\b/i.test(txt)&&!/undefined|NaN|Infinity/.test(txt),'chart brief: descriptive wording, no broken numbers');
ok(chartBrief(dc.slice(0,40),computeSeries(dc.slice(0,40)),{})===null,'chart brief: needs 60 days');
{const B1=chartBrief(dc,Sb,{tf:'1h',divs:[],hunts:[],acct:1000,risk:2}),t1=B1.sections.map(x=>x.lines.join(' ')).join(' ');
ok(t1.includes('30 candles (30 hours)')&&/20-candle average/.test(t1)&&/1H trend/.test(t1)&&!/20-day|Today's candle|daily/.test(t1)&&!/undefined|NaN/.test(t1),'chart brief: worded in candles on 1H');
const Bw=chartBrief(dc,Sb,{tf:'1w',acct:1000,risk:2});ok(Bw&&!/undefined|NaN/.test(Bw.sections.map(x=>x.lines.join(' ')).join(' ')),'chart brief: works on weekly candles');}}
// breakout tab: a tightening range under resistance (coiling), then a close above it on 4x volume, then a failed break
{const cs=[];let t=0;const add=(c,amp,v)=>{cs.push({time:(t++)*86400,open:c-amp*0.3,high:c+amp,low:c-amp,close:c,volume:v||1000})};
for(let j=0;j<150;j++)add(50+j/3,1.5);for(let j=0;j<60;j++){const a=6*Math.exp(-j/25);add(100+a*Math.sin(j*0.7)+1,0.6+a*0.15)}
const c1=breakoutStatus(cs,computeSeries(cs));ok(c1&&c1.coil&&!c1.bo&&c1.sq<=0.25&&c1.level&&c1.level.tests>=2&&c1.checks.trend,'breakout: coiling in a tight squeeze under resistance');
add(112,1.5,4000);const S2=computeSeries(cs),b1=breakoutStatus(cs,S2);ok(b1&&b1.bo&&b1.bo.ago===0&&b1.bo.vr>=4&&!b1.coil&&b1.bo.level<112,'breakout: close above tested resistance on strong volume');
const thin=cs.map((k,j)=>j===cs.length-1?{...k,volume:1000}:k);ok(!breakoutStatus(thin,computeSeries(thin)).bo,'breakout: needs 1.5x volume');
const L=cs.length-1;ok(JSON.stringify(breakoutStatus(cs.slice(0,L),computeSeries(cs.slice(0,L))))===JSON.stringify(breakoutStatus(cs.slice(0,L),S2)),'breakout: no look-ahead (full-series indicators give the same answer)');
add(101,1.5);const f=breakoutStatus(cs,computeSeries(cs));ok(f&&!f.bo,'breakout: a close back under the level drops it');
const rk=breakoutRank([{g:'a',st:{bo:{ago:2,vr:2}}},{g:'b',st:{bo:{ago:0,vr:1.6}}},{g:'c',st:{coil:true,score:1,sq:0.1}},{g:'d',st:{coil:true,score:3,sq:0.2}},{g:'e',st:null}],10);
ok(rk.bo.map(x=>x.g).join()==='b,a'&&rk.coil.map(x=>x.g).join()==='d,c','breakout: newest breakouts first, most checks first');
ok(breakoutStatus(cs.slice(0,100),computeSeries(cs.slice(0,100)))===null,'breakout: needs 130 candles');}
// bubble stage (1D/1W): a made-up bubble walks through the stages in the theory's order
{const r=[];const seg=(n,d)=>{for(let k=0;k<n;k++)r.push(d)};seg(220,0);seg(60,0.004);seg(12,-0.006);seg(60,0.008);seg(30,0.02);seg(15,0.04);seg(10,-0.035);seg(8,0.02);seg(25,-0.03);seg(20,-0.025);seg(60,-0.001);seg(60,0.004);
const bc=[];let q=100;r.forEach((d,j)=>{const w=Math.sin(j*1.7)*0.004;q=q*(1+d+w);bc.push({time:j*86400,open:q*(1-d/2),high:q*1.012,low:q*0.988,close:q,volume:1})});
const at=L=>{const c=bc.slice(0,L+1),S=computeSeries(c);return bubbleStage(c,S,waveSignals(c,S.at,1))};
const seq=[290,350,410,416,450,530,560].map(L=>at(L).k);
ok(seq.join()==='beartrap,delusion,denial,bulltrap,capitulation,despair,mean','bubble stage: bear trap, mania, denial, bull trap, capitulation, despair, return to the mean ('+seq.join()+')');
const B=at(450);ok(B.label==='Capitulation'&&B.dev<0&&B.dd<-0.3&&isFinite(B.dA)&&B.x>0&&B.y>0,'bubble stage: numbers and curve position');
ok(bubbleStage(bc.slice(0,40),computeSeries(bc.slice(0,40)),null)===null,'bubble stage: needs a long average');
{const c=bc.slice(0,531),S=computeSeries(c),W=waveSignals(c,S.at,1),t=c[530].time;
const open=bubbleNow(c,S,W,86400,(t+43200)*1000),closed=bubbleNow(c,S,W,86400,(t+86400)*1000);
ok(open&&open.closedT===c[529].time&&closed.closedT===t,'bubble stage: the candle still forming is left out');
ok(closed.k==='despair'&&closed.prev==='Capitulation'&&closed.held>=1&&closed.sinceT<=t,'bubble stage: since when and the stage before ('+closed.k+', was '+closed.prev+', '+closed.held+' closes)');}
{const hs=waveStatus(bc.slice(0,351),30);ok(hs&&(hs.hot||hs.red)&&!hs.dot&&!hs.near&&hs.stretch>3,'overheated tab: a mania top reads overheated or has a red dot');
const ds=waveStatus(bc.slice(0,451),30);ok(ds&&!ds.hot&&typeof ds.hot==='boolean','overheated tab: not overheated in a crash');
const it=[{g:'a',st:{red:{w:60,ago:2}}},{g:'b',st:{red:{w:80,ago:9}}},{g:'c',st:{hot:true,w:58}},{g:'d',st:{hot:true,w:75}},{g:'e',st:null},{g:'f',st:{red:null,hot:false,w:-10}}];
const rk=waveRankHot(it,10);ok(rk.dots.map(x=>x.g).join()==='b,a'&&rk.near.map(x=>x.g).join()==='d,c'&&waveRankHot(it,1).near.length===1,'overheated tab: highest wave first, capped');}
ok(Object.values(BUBBLE).every(v=>!/\b(you should|buy now|sell now)\b/i.test(v[1])),'bubble stage: descriptive wording');}
{const c5=[100,110,90,120,80].map((x,i)=>({time:i,close:x}));ok(Math.abs(holdReturn(c5,0,3)-0.2)<1e-12&&holdReturn(c5,2,3)===null,'wave hold: return after h days, none past the end');
const hs=holdStat([0.1,-0.2,0.3,0.05],1),hd=holdStat([0.1,-0.2,0.3,0.05],-1);ok(hs.n===4&&hs.pos===0.75&&Math.abs(hs.med-0.075)<1e-9&&hd.pos===0.25&&Math.abs(hd.med+0.075)<1e-9&&holdStat([],1)===null,'wave hold: share going the dot way and median, both directions');}
ok(same,'wave: no look-ahead ('+Wd.sig.length+' signals on sample data)');
ok(waveSignals(d.slice(0,60),Sd.at.slice(0,60),1).len===0&&waveSignals(d.slice(0,60),Sd.at.slice(0,60),1).sig.length===0,'wave: no dots without a long average');}
// public track record: cleaning and stats (losses and unscored records kept, junk dropped)
{const rec=(o)=>Object.assign({m:'BTC',tf:'1h',dir:1,conf:72,confirmed:true,t0:Date.UTC(2026,9,27)/1000,entry:100,stop:98,how:'stop',r:-1.02,reach:false,t1:Date.UTC(2026,9,27,5)/1000},o);
const raw={start:1,updated:2,source:'Gate',markets:['BTC'],open:[rec({how:undefined}),{m:'X'}],closed:[rec(),rec({how:'target',r:2.1,reach:true,dir:-1,stop:102,confirmed:false}),
  rec({how:'breakeven',r:0.68,reach:true,tf:'4h',t0:Date.UTC(2026,10,2)/1000}),rec({how:'nodata',r:null,t1:Date.UTC(2026,10,9)/1000}),rec({how:'win!'}),rec({r:'1'}),rec({tf:'15m'}),null,'x',rec({r:99})]};
const d=cleanTrack(raw);ok(d&&d.open.length===1&&d.closed.length===5,'track: junk records dropped ('+(d&&d.closed.length)+')');
ok(d.closed[4].r===5&&d.closed[3].how==='nodata'&&d.closed[3].r===null,'track: wild R capped, unscored record kept');
ok(cleanTrack({open:[]})===null&&cleanTrack('x')===null&&cleanTrack(null)===null,'track: not a track record');
const s=trackStats(d.closed.slice(0,4));ok(s.overall.n===3&&s.nodata===1&&Math.abs(s.overall.reach-2/3)<1e-9&&Math.abs(s.overall.avgR-(-1.02+2.1+0.68)/3)<1e-9,'track: stats leave out unscored records only');
ok(s.month.map(r=>r.k+':'+r.n).join()==='Nov 2026:1,Oct 2026:2','track: by month, newest first');
// CSV download of finished records (RFC 4180 quoting; formula-looking text neutralised; numbers and unscored rows kept)
{const csv=trackCSV(d.closed.slice(0,4)),L=csv.split('\\r\\n');
ok(L.length===6&&L[5]===''&&L[0]===TR_CSV_HEAD.join(','),'track csv: header, one line per record, CRLF ('+L.length+')');
ok(L[1]==='BTC,1H,long,72,yes,2026-10-27T00:00:00Z,100,98,,,2026-10-27T05:00:00Z,stop,-1.02,no,','track csv: first row, oldest first ('+L[1]+')');
ok(L[3].startsWith('BTC,1H,long')&&L[3].endsWith(',no price data,,,')&&L[4].includes(',4H,'),'track csv: unscored record kept with empty result');
const c2=cleanTrack({open:[],closed:[rec({m:'=HYPERLINK("x")',tp1:103,tp2:106,exit:103.5,how:'target',r:2.4,reach:true})]}),L2=trackCSV(c2.closed).split('\\r\\n');
ok(L2[1].startsWith('"'+"'"+'=HYPERLINK(""x"")",')&&L2[1].endsWith(',103,106,2026-10-27T05:00:00Z,target 2,2.4,yes,103.5'),'track csv: formula guard, quotes doubled, targets and exit ('+L2[1]+')');
ok(csvCell(-1.5)==='-1.5'&&csvCell('-x')==="'"+'-x'&&csvCell('a,b')==='"a,b"'&&csvCell(null)===''&&csvCell(NaN)==='','track csv: cells');}
ok(s.side.map(r=>r.k+r.n).join()==='Long2,Short1'&&s.tf.map(r=>r.k+r.n).join()==='1H2,4H1'&&s.confirmed[1].n===1,'track: by side, candle size, confirmed');
ok(s.latest.length===4&&s.latest[0].how==='nodata'&&s.latest.some(r=>r.r<0),'track: latest list keeps losses and unscored records');}
// live track record beside the past win rate: narrowest group with enough finished setups
{const mk=(n,o)=>Array.from({length:n},(_,i)=>Object.assign({m:'BTC',tf:'1h',dir:-1,confirmed:true,t0:i,t1:i+1,how:i%3?'stop':'breakeven',r:i%3?-1:0.7,reach:!(i%3)},o));
const cl=[...mk(120),...mk(60,{dir:1}),...mk(50,{dir:1,confirmed:false}),...mk(40,{tf:'4h'}),...mk(30,{how:'nodata',r:null,reach:false})];
const a=trackLike(cl,'1h',-1,true,100);ok(a.exact&&a.st.n===120&&a.label==='confirmed 1H short setups'&&Math.abs(a.st.reach-40/120)<1e-9,'track like: exact group when it has enough ('+(a.st&&a.st.n)+')');
const b=trackLike(cl,'1h',1,true,100);ok(!b.exact&&b.st.n===180&&b.label==='confirmed 1H setups','track like: falls back to same size and confirmation');
const c=trackLike(cl,'1h',1,false,100);ok(c.st.n===230&&c.label==='all 1H setups','track like: then same candle size');
const e=trackLike(cl,'4h',-1,true,100);ok(e.st.n===270&&e.label==='all 1H and 4H setups'&&e.all===270,'track like: then everything, unscored left out');
ok(trackLike(cl,'4h',-1,true,500).st===null&&trackLike(cl,'15m',1,true,100)===null,'track like: nothing under the minimum, no 15m');}
// trading box (owner request 15 Nov 2026): found in a sideways stretch, not in a steady trend, breakouts flagged, no look-ahead
{const mk=closes=>{const out=[];let prev=closes[0];closes.forEach((c,i)=>{out.push({time:i*3600,open:prev,close:c,high:Math.max(prev,c)+0.5,low:Math.min(prev,c)-0.5,volume:1});prev=c});return out};
const rise=Array.from({length:20},(_,i)=>62+i*2),side=Array.from({length:40},(_,i)=>105+5*Math.sin(i*0.6));
const b=rangeBox(mk(rise.concat(side)),3);
ok(b&&b.status==='inside'&&Math.abs(b.top-110)<0.6&&Math.abs(b.bot-100)<2.1&&b.len>=35&&b.topTests>=2&&b.botTests>=2,'box: sideways stretch after a rise '+JSON.stringify(b&&{t:b.top,b:b.bot,l:b.len,s:b.status}));
ok(b&&b.from>=18,'box: does not reach back into the rise ('+(b&&b.from)+')');
ok(rangeBox(mk(Array.from({length:80},(_,i)=>60+i)),3)===null,'box: none in a steady uptrend');
const bo=rangeBox(mk(rise.concat(side,[112,118])),3);ok(bo&&bo.status==='above'&&bo.top<112,'box: breakout above flagged '+JSON.stringify(bo&&{t:bo.top,s:bo.status}));
const bd=rangeBox(mk(rise.concat(side,[97,92])),3);ok(bd&&bd.status==='below','box: breakdown below flagged');
ok(bo.mm&&Math.abs(bo.mm.t1-(bo.top+(bo.top-bo.bot)))<1e-9&&Math.abs(bo.mm.t2-(bo.top+2*(bo.top-bo.bot)))<1e-9&&bo.mm.ext>=118,'box: measured-move targets above a breakout');
ok(bd.mm&&Math.abs(bd.mm.t1-(bd.bot-(bd.top-bd.bot)))<1e-9&&b.mm===undefined,'box: targets below a breakdown, none while inside');
{const far=rangeBox(mk(rise.concat(side,[112,140])),3);ok(far&&far.mm&&far.mm.hit1&&far.mm.hit2===(far.mm.ext>=far.mm.t2),'box: 1× marked as reached ('+(far&&far.mm&&far.mm.t1)+')');}
ok(rangeBox(mk(side.slice(0,10)),3)===null&&rangeBox(mk(side),0)===null,'box: too few candles or no ATR');
const cs=mk(rise.concat(side,[118,120,125])),b1=rangeBox(cs.slice(0,62),3),b2=rangeBox(cs,3);ok(b1&&b2&&b1.top===b2.top||(b1&&b1.status==='above'),'box: later candles do not change an earlier box');
const h=boxHTML(b,'4h'),h2=boxHTML(bo,'1d');ok(/Trading box/.test(h)&&/\\d+ candles/.test(h)&&/tested/.test(h)&&/closed above the box/.test(h2)&&/measured move/.test(h2)&&/78%/.test(h2)&&!/undefined|NaN/.test(h+h2),'box: card text');}
// B/S alerts on Starred (owner request 15 Nov 2026): same flips as the chart's marks, closed candles only, only after 'after'
{state.pairs=demoPairs();const p=state.pairs[0],cs=demoCandles(p,'1h',400),now=cs[cs.length-1].time+60;   // last candle still forming
const all=stFlips(cs,'1h',now,0),S=computeSeries(cs.slice(0,-1)),marks=[];for(let i=1;i<cs.length-1;i++){const a=S.st.dir[i-1],b=S.st.dir[i];if(a!=null&&b!=null&&a!==b)marks.push(cs[i].time)}
ok(all.flips.length>0&&JSON.stringify(all.flips.map(f=>f.time))===JSON.stringify(marks),'bs: flips match the chart marks on closed candles ('+all.flips.length+')');
ok(all.last===cs[cs.length-2].time,'bs: the forming candle is left out');
const mid=all.flips[Math.floor(all.flips.length/2)].time,later=stFlips(cs,'1h',now,mid);ok(later.flips.every(f=>f.time>mid)&&later.flips.length===all.flips.filter(f=>f.time>mid).length,'bs: only flips after the last check');
ok(stFlips(cs,'1h',now,Infinity).flips.length===0&&stFlips(cs.slice(0,10),'1h',now,0).flips.length===0,'bs: first look and too few candles give nothing');
const ev=cleanBsEv([{k:'BTC',root:'BTC',tf:'1h',dir:1,t:100,p:5,at:1},{k:'BTC',tf:'1h',dir:1,t:100,at:2},{k:'X',tf:'2h',dir:1,t:1,at:1},{k:'Y',tf:'4h',dir:0,t:1,at:1},null,'x',{k:'Z',tf:'1d',dir:-1,t:5,at:3,p:-1,seen:true}]);
ok(ev.length===2&&ev[0].id==='BTC|1h|100'&&ev[1].p===null&&ev[1].seen===true&&ev[1].root==='Z','bs: stored events cleaned, duplicates dropped');
ok(cleanBsEv('junk').length===0&&Object.keys(cleanBsLast({'a|1h':5,'b|2h':5,'c|4h':'x','d|1d':-1,e:1})).join()==='a|1h'&&Object.keys(cleanBsLast([1])).length===0,'bs: last-checked times cleaned');}
// fair value gaps (owner request 20 Nov 2026): gap between candle 1 and candle 3, filled once traded through, nearest first
{const K=(o,h,l,c,i)=>({time:i*3600,open:o,high:h,low:l,close:c,volume:1});
const base=[];for(let i=0;i<10;i++)base.push(K(100,101,99,100,i));
const up=base.concat([K(100,101,99,100.5,10),K(100.5,112,100.4,111,11),K(111,113,106,112,12),K(112,113,110,112,13),K(112,113,109,111,14)]);   // gap 101–106, dipped to 109 only
let f=fvgZones(up,2);ok(f&&f.bull.length===1&&f.bull[0].lo===101&&f.bull[0].hi===106&&f.bull[0].fill===0&&f.bear.length===0,'fvg: bullish gap found '+JSON.stringify(f&&f.bull));
f=fvgZones(up.concat([K(111,111,104,105,15),K(105,107,104.5,106,16)]),2);ok(f&&f.bull.length===1&&Math.abs(f.bull[0].fill-0.4)<1e-9,'fvg: partly filled (40%)');
f=fvgZones(up.concat([K(111,111,100,101,15),K(101,103,100.5,102,16)]),2);ok(f&&f.bull.length===0,'fvg: filled once price trades through it');
const dn=base.concat([K(100,101,99,99.5,10),K(99.5,99.6,88,89,11),K(89,94,87,88,12),K(88,90,86,87,13),K(87,89,86,88,14)]);   // gap 94–99
f=fvgZones(dn,2);ok(f&&f.bear.length===1&&f.bear[0].lo===94&&f.bear[0].hi===99&&f.bull.length===0,'fvg: bearish gap found');
ok(fvgZones(up,20).bull.length===0,'fvg: gaps under 0.3 ATR ignored');
f=fvgZones(up.slice(0,13),2);ok(f&&f.bull.length===0,'fvg: candle 3 must be closed (not the latest candle)');
ok(fvgZones(up.slice(0,3),2)===null&&fvgZones(up,0)===null,'fvg: too few candles or no ATR');
const g=fvgZones(up.concat(dn.slice(10).map((k,i)=>({...k,time:(15+i)*3600}))),2),h=fvgHTML(g,'1h',null,{top:106,bot:101});
ok(/Fair value gaps/.test(h)&&/lines up with the box/.test(h)&&!/undefined|NaN/.test(h),'fvg: card text');}
// stretched / blow-off risk and unusual activity (owner request 10 Dec 2026)
{const mk=f=>{const cs=[];let p=100;for(let i=0;i<120;i++){const k=f(i,p);cs.push({time:i*3600,open:p,high:Math.max(p,k.c)+(k.wu||0.2),low:Math.min(p,k.c)-0.2,close:k.c,volume:k.v||100});p=k.c}return cs};
const flat=mk((i,p)=>({c:100+(i%2?0.3:-0.3)}));
let S=computeSeries(flat),st=stretchStatus(flat,S,119);ok(st&&!st.level&&Math.abs(st.atrs)<2,'stretch: a flat market is not stretched ('+(st&&st.atrs.toFixed(2))+')');
const run=mk((i,p)=>i<100?{c:100+(i%2?0.3:-0.3)}:{c:p*1.06});S=computeSeries(run);st=stretchStatus(run,S,119);
ok(st&&st.dir===1&&st.level==='blowoff'&&st.atrs>=4&&st.r6>=85,'stretch: a 20-candle straight run is blow-off risk ('+(st&&[st.atrs.toFixed(1),Math.round(st.r6)])+')');
const drop=mk((i,p)=>i<100?{c:100+(i%2?0.3:-0.3)}:{c:p*0.95});S=computeSeries(drop);st=stretchStatus(drop,S,119);ok(st&&st.dir===-1&&st.level,'stretch: a straight drop is stretched down');
const clx=mk((i,p)=>i<100?{c:100+(i%2?0.3:-0.3)}:i<119?{c:p*1.012}:{c:p*1.005,wu:6,v:5000});S=computeSeries(clx);st=stretchStatus(clx,S,119);
ok(st&&st.climax&&st.climax.j===119,'stretch: record volume with a long upper wick is a climax candle');
ok(stretchStatus(flat,S,10)===null&&stretchStatus(null,S,5)===null,'stretch: too early or no data');
const spk=mk((i,p)=>i<119?{c:100+(i%2?0.3:-0.3)}:{c:103,v:900});S=computeSeries(spk);let u=unusualStatus(spk,S,119);
ok(u&&u.flag&&u.brk===1&&u.vr>=8&&u.tight&&u.dir===1,'unusual: 9x volume closing above the 2-day high out of a tight range '+JSON.stringify(u&&[u.vr,u.brk,u.tight]));
const quiet=mk((i,p)=>i<119?{c:100+(i%2?0.3:-0.3)}:{c:103,v:120});S=computeSeries(quiet);u=unusualStatus(quiet,S,119);ok(u&&!u.flag&&u.sudden,'unusual: a big candle on normal volume is a sudden move, not a spike');
const noise=mk((i,p)=>i<119?{c:100+(i%2?0.3:-0.3)}:{c:100.1,v:900});S=computeSeries(noise);u=unusualStatus(noise,S,119);ok(u&&!u.flag&&!u.sudden,'unusual: volume alone without a breakout or big candle is not flagged');}
// Bitcoin bottom conditions (owner request 6 Dec 2026): stretches under the realized price and the six checks
{const D=86400,rows=[];const add=(n,f)=>{for(let i=0;i<n;i++)rows.push({t:rows.length*D,p:f(i),rp:100})};
add(10,()=>110);add(20,i=>100-i);add(10,()=>105);add(5,()=>90);add(40,()=>120);add(3,()=>95);
let E=rpEpisodes(rows);
ok(E.length===2&&E[0].days===24&&Math.abs(E[0].low+0.19)<1e-9&&E[0].lowT===29*D&&!E[0].open,'bottom: a short trip back above (10 days) stays in the same stretch '+JSON.stringify(E.map(e=>[e.days,e.low])));
ok(E[1].days===3&&E[1].open&&Math.abs(E[1].low+0.05)<1e-9,'bottom: the latest stretch is still open');
ok(rpEpisodes([{t:0,p:0,rp:1},null,{t:1,p:1,rp:0}]).length===0&&rpEpisodes('x').length===0,'bottom: junk rows ignored');
const cs=[];for(let i=0;i<1500;i++)cs.push({time:i*D,close:i<1300?100+i*0.1:230-(i-1300)*0.7});   // long rise, then a 200-day slide
let B=bottomChecks({cs,rp:120,fng:[10,12,15,9,20,18,11,40],funding:-0.0001});
const g=k=>B.checks.find(c=>c.k===k);
ok(B.checks.map(c=>c.k).join()===BOTTOM_KEYS.join()&&B.known===6,'bottom: six checks, all known');
ok(g('rp').ok===true&&Math.abs(g('rp').v-(cs[1499].close/120-1))<1e-9,'bottom: latest price compared with the realized price');
ok(g('mayer').ok===true&&g('mayer').v<0.8,'bottom: Mayer multiple under 0.8 after the slide ('+g('mayer').v.toFixed(3)+')');
ok(g('wrsi').ok===true&&g('fng').ok===true&&g('fund').ok===true,'bottom: weekly RSI, a week of extreme fear and negative funding');
ok(bottomChecks({cs,rp:120,fng:[10,12,15,9,21,18,11]}).checks.find(c=>c.k==='fng').ok===false,'bottom: one day above 20 breaks the fear streak');
B=bottomChecks({cs:cs.slice(0,300)});ok(B.known===2&&B.checks.find(c=>c.k==='w200').ok===null&&B.checks.find(c=>c.k==='rp').ok===null,'bottom: missing data is "no data", not "no" ('+B.known+' known)');
ok(B.met===0&&bottomChecks({}).known===0,'bottom: empty input');}
// estimated liquidation levels (owner request 13 Nov 2026): new open interest split half long / half short over 10-100x
{const K=(i,h,l)=>({time:i*3600,open:100,high:h||100.2,low:l||99.8,close:100,volume:1}),cs=[];for(let i=0;i<20;i++)cs.push(K(i));
const oi=[];for(let i=0;i<20;i++)oi.push({t:i*3600,usd:i<10?1e6:2e6});
let L=liqEstimate(oi,cs),near=(a,b)=>Math.abs(a-b)<1e-6*Math.max(1,Math.abs(b));
ok(L&&near(L.total,1e6)&&L.above.length===2&&L.below.length===2,'liq: 1M of new positions all mapped '+JSON.stringify(L&&[L.total,L.above.length]));
ok(L&&near(L.above[0].usd,175000)&&L.above[0].lo<=109.5&&L.above[0].hi>109.5&&L.above[0].side===-1,'liq: biggest short cluster at 10x (≈109.5)');
ok(L&&near(L.below[0].usd,175000)&&L.below[0].lo<=90.5&&L.below[0].hi>90.5&&L.below[0].side===1&&L.below[0].dist<0&&L.above[0].dist>0,'liq: biggest long cluster at 10x (≈90.5)');
ok(L&&L.bins.every(z=>z.side>0?z.hi<=100+1e-9:z.lo>=100-1e-9),'liq: longs below price, shorts above');
const spike=cs.slice();spike[15]=K(15,102,99.8);L=liqEstimate(oi,spike);
ok(L&&near(L.total,1e6-0.5e6*(0.15+0.2)),'liq: levels price traded through are removed (100x and 50x shorts)');
const half=oi.map((x,i)=>i>=15?{t:x.t,usd:1e6}:x);L=liqEstimate(half,cs);
ok(L&&near(L.total,0.5e6),'liq: falling open interest shrinks the estimates');
ok(liqEstimate(oi.map(x=>({t:x.t,usd:1e6})),cs)===null,'liq: flat open interest gives no map');
ok(liqEstimate(null,cs)===null&&liqEstimate([{t:'x',usd:1},null,{}],cs)===null&&liqEstimate(oi,[])===null,'liq: junk input');}
// live vs replay check (track record follow-up a): counts per reading, same score within 0.05R, averages over scored rows only
{const c=replayCheck([{tf:'1h',read:'same',long:'same',r:1.2,rr:1.2},{tf:'1h',read:'same',long:'levels',r:-1.05,rr:-0.98},{tf:'4h',read:'none',long:'other',r:0.6,rr:-1},
  {tf:'4h',read:'nocandle',long:'nocandle',r:null,rr:null},{tf:'1h',read:'bogus',long:'same',r:0.3,rr:null}]);
ok(c.n===5&&c.read.same===2&&c.read.none===1&&c.read.nocandle===1&&c.read.levels===0&&c.long.same===2&&c.long.levels===1&&c.long.other===1,'replay check: reading counts '+JSON.stringify(c));
ok(c.scored===3&&c.scoreSame===1&&Math.abs(c.liveR-(1.2-1.05+0.6)/3)<1e-9&&Math.abs(c.replayR-(1.2-0.98-1)/3)<1e-9,'replay check: scores compared on rows with both results only');
const z=replayCheck([]);ok(z.n===0&&z.scored===0&&z.liveR===null&&z.replayR===null,'replay check: empty input');}
// crypto cycle gauge (information only)
{const D=86400,mk=(n,f)=>Array.from({length:n},(_,i)=>{const c=f(i);return{time:1.5e9+i*D,open:c,high:c*1.01,low:c*0.99,close:c,volume:1}});
let c=cycleAt(mk(1500,()=>100),1499);
ok(c.m.w200.s===0&&Math.abs(c.m.mayer.v-1)<1e-9&&c.m.pi.s===Math.round((0.5-0.45)/0.55*100),'cycle: flat price = 1x averages');
ok(Math.abs(c.m.dd.v-(1-100/101))<1e-9,'cycle: drawdown measured from the highest high');
c=cycleAt(mk(1500,i=>i<1300?100:100*Math.pow(1.01,i-1299)),1499);   // a steep run-up at the end
ok(c.m.mayer.s>=90&&c.m.dd.s>=95&&c.score>=70,'cycle: steep run-up reads hot ('+c.score+')');
c=cycleAt(mk(1500,i=>i<1200?100*Math.pow(1.003,i):100*Math.pow(1.003,1199)*Math.pow(0.996,i-1199)),1499);   // long rise then a deep fall
ok(c.m.dd.v>0.6&&c.score<45,'cycle: deep fall reads cool ('+c.score+')');
ok(cycleAt(mk(150,()=>1),149).m.w200===null&&cycleAt(mk(150,()=>1),149).score===null,'cycle: short history gives no score');
ok(cycleZone(10)[0]==='cold'&&cycleZone(50)[0]==='mid'&&cycleZone(85)[0]==='hot'&&cycleZone(null)===null,'cycle zones');
const ph=t=>cyclePhase(Date.UTC(2024,3,20)+t*864e5);
ok(ph(100).k==='early'&&ph(500).k==='peak'&&ph(700).k==='post'&&ph(919).k==='bottom'&&ph(1200).k==='recovery'&&ph(919).days===919,'cycle phases by days since halving');
ok(cyclePhase(Date.UTC(2017,11,17)).k==='peak'&&cyclePhase(Date.UTC(2021,10,10)).k==='peak'&&cyclePhase(Date.UTC(2018,11,15)).k==='bottom'&&cyclePhase(Date.UTC(2022,10,21)).k==='bottom','cycle phases match past tops and lows');
ok(cyclePhase(Date.UTC(2010,0,1))===null,'cycle: before the first halving');}
// Fibonacci levels (information only): swings, the measured move, retracement maths and look-ahead
{const mkc=ps=>ps.map((p,i)=>({time:i*3600,open:p,high:p+0.5,low:p-0.5,close:p,volume:1}));
const path=[];for(let i=0;i<20;i++)path.push(100);for(let i=0;i<=20;i++)path.push(100+i*5);for(let i=1;i<=8;i++)path.push(200-i*5);   // flat, up 100 -> 200, back to 160
const cs=mkc(path);
const z=zigzag(cs,20,0);ok(z.length>=2&&Math.abs(z[z.length-1].p-159.5)<1e-9&&z[z.length-1].open,'zigzag: last swing is the open pullback low');
let f=fibLevels(cs,5);   // threshold 15
ok(f&&f.dir===1&&Math.abs(f.a.p-99.5)<1e-9&&Math.abs(f.b.p-200.5)<1e-9,'fib: measures the main up-move, not the smaller pullback');
const l618=f.levels.find(l=>l.r===0.618),x16=f.levels.find(l=>l.ext&&Math.abs(l.r+0.618)<1e-9);
ok(Math.abs(l618.p-(200.5-101*0.618))<1e-9&&Math.abs(x16.p-(99.5+101*1.618))<1e-9,'fib: 61.8% retracement and 161.8% extension prices');
{const bz=f.levels.filter(l=>l.beyond);ok(bz.length===2&&bz.every(l=>l.p<f.a.p&&l.p>0),'fib: levels below the swing low, none at or below $0');
const b1=bz.find(l=>Math.abs(l.r-1.272)<1e-9),b2=bz.find(l=>l.r===2);ok(b1&&Math.abs(b1.p-(200.5-101*1.272))<1e-9&&!b2,'fib: 127.2% below the swing low; 200% would be below $0 and is left out ('+bz.map(l=>l.name+'='+l.p.toFixed(2)).join()+')');}
ok(Math.abs(f.retr-(200.5-160)/101)<1e-9&&fibZone(f.retr)==='38.2–50%','fib: price has given back about 40% (38.2–50% zone)');
ok(f.above&&f.above.name==='38.2%'&&f.below&&f.below.name==='50%','fib: next levels above and below');
// a pullback bigger than the move becomes the new main move (down)
const p2=path.concat(Array.from({length:30},(_,i)=>155-i*5));f=fibLevels(mkc(p2),5);
ok(f&&f.dir===-1&&Math.abs(f.b.p-(10-0.5))<1e-9,'fib: once the drop is bigger than the up-move, the drop is measured');
// breakout past the swing high reads as an extension
const p3=path.concat(Array.from({length:12},(_,i)=>165+i*5));f=fibLevels(mkc(p3),5);
ok(f&&f.dir===1&&Math.abs(f.a.p-159.5)<1e-9&&Math.abs(f.b.p-220.5)<1e-9&&f.breakout&&Math.abs(f.brk-200.5)<1e-9,'fib: new high past the old swing high reads as a breakout');
ok(fibLevels(cs,5).breakout===false,'fib: a pullback is not a breakout');
// the card's text renders for every depth of pullback, including past 61.8% where it names the levels below the swing low
for(const end of [180,150,125,104]){const pp=path.slice(0,41).concat(Array.from({length:12},(_,i)=>200-(200-end)*(i+1)/12));const ff=fibLevels(mkc(pp),5);
  let h='';try{h=fibHTML(ff,'4h')}catch(e){h='ERR '+e.message}
  ok(ff&&h.includes('Fibonacci levels')&&!/ERR|undefined|NaN/.test(h)&&(ff.retr<0.618||h.includes('below the swing low')),'fib card: renders at '+Math.round((ff?ff.retr:0)*100)+'% pullback'+(h.startsWith('ERR')?' ('+h+')':''));}
ok(fibLevels(mkc(path.slice(0,30)),5)===null,'fib: under 40 candles gives nothing');ok(fibLevels(cs,0)===null&&fibLevels([],5)===null,'fib: no ATR or no candles gives nothing');
ok(fibZone(-0.1)==='Past the swing end'&&fibZone(0.1)==='Under 23.6%'&&fibZone(0.7)==='61.8–78.6%'&&fibZone(1.2)==='Past 100%'&&fibZone(NaN)===null,'fibZone bands');
// no look-ahead: levels at a past candle equal levels computed on candles up to that point
const p=state.pairs[0],dc=demoCandles(p,'1h',600),S=computeSeries(dc);let same=true;
for(const L of [250,333,420,599]){const a=fibLevels(dc.slice(0,L+1),S.at[L]),b=fibLevels(dc.slice(0,L+1).map(k=>({...k})),S.at[L]);if(JSON.stringify(a)!==JSON.stringify(b))same=false;
  if(a)for(const l of a.levels)if(!(isFinite(l.p)&&l.p>0))same=false;
  if(a&&(a.a.i>L||a.b.i>L))same=false}
ok(same,'fib: uses only candles up to the reading, all prices finite');}
ok(oddsKey('15m',1,72,true)==='15m|long|70+|1'&&oddsKey('4h',-1,49,false)==='4h|short|<50|0'&&oddsKey('1h',1,50,false)==='1h|long|50-69|0','oddsKey');
// the onEntry hook only observes: same trades with and without it
const p=demoPairs()[2],cs=demoCandles(p,'1h',900),hcs=demoCandles(p,'4h',900),o={plan:'split',minConf:0,fee:0.0005,slip:0.0002,maxHold:96};
let seen=0;const a=backtestSeries(cs,hcs,p,'1h',o),b=backtestSeries(cs,hcs,p,'1h',Object.assign({},o,{onEntry:(t,x)=>{if(x.an&&x.rc&&x.i===t.i)seen++}}));
ok(a.length>0&&JSON.stringify(a)===JSON.stringify(b)&&seen===b.length,'onEntry hook does not change the backtest');}
// order book summary
{const b=bookStats([[99.5,1000],[98.5,2000],[97,5000]],[[100.5,1500],[101.5,500],[103,9000]]);
ok(b&&Math.abs(b.mid-100)<1e-9&&Math.abs(b.spread-0.01)<1e-12,'bookStats: mid and spread');
ok(b.d1.bid===1000&&b.d1.ask===1500&&b.d2.bid===3000&&b.d2.ask===2000,'bookStats: depth within 1% and 2%');
ok(Math.abs(b.covered-0.03)<1e-9,'bookStats: how far the loaded levels reach');
ok(bookStats([[101,5]],[[100,5]])===null&&bookStats([],[[1,1]])===null&&bookStats([[1,NaN]],[[2,1]])===null,'bookStats: crossed, empty or junk book');
const lv=(s,k)=>[100*(1+s*0.001*(k+1)),k===4?20000:1000],w=bookStats(Array.from({length:10},(_,k)=>lv(-1,k)),Array.from({length:10},(_,k)=>lv(1,k)));
ok(w.walls.length===2&&w.walls.every(x=>x.usd===20000)&&w.walls.some(x=>x.side==='buy')&&w.walls.some(x=>x.side==='sell'),'bookStats: finds one large order on each side');
ok(bookStats([[99,1000],[98,1100]],[[101,900],[102,1000]]).walls.length===0,'bookStats: no walls in an even book');}
// 2. trade rules
const C=(o,h,l,c)=>({time:0,open:o,high:h,low:l,close:c,volume:1}),base={plan:'tp1',fee:0,slip:0,maxHold:50},L1={dir:1,conf:60,levels:{R:1}},S1={dir:-1,conf:60,levels:{R:1}};
let t=simTrade([C(100,100,100,100),C(100,100.5,99.5,100.2),C(100.2,101.6,100,101.4),C(101,101,101,101)],0,L1,base);ok(t.how==='target'&&Math.abs(t.r-1.5)<1e-9,'long target 1');
t=simTrade([C(100,100,100,100),C(100,101.6,98.9,100),C(100,100,100,100)],0,L1,base);ok(t.how==='stop'&&Math.abs(t.r+1)<1e-9,'stop first when both touched');
t=simTrade([C(100,100,100,100),C(100,100.5,99,99.2),C(99,99,96.9,97),C(97,97,97,97)],0,S1,{...base,plan:'tp2'});ok(t.how==='target'&&Math.abs(t.r-3)<1e-9,'short target 2');
t=simTrade([C(100,100,100,100),C(100,101.6,99.5,101),C(101,101,99.9,100),C(100,100,100,100)],0,L1,{...base,plan:'split'});ok(t.how==='breakeven'&&Math.abs(t.r-0.75)<1e-9,'split then breakeven');
t=simTrade([C(100,100,100,100),C(100,101.6,99.5,101),C(101,103.1,100.5,103),C(103,103,103,103)],0,L1,{...base,plan:'split'});ok(Math.abs(t.r-2.25)<1e-9,'split both targets');
t=simTrade([C(100,100,100,100),C(100,101.6,99.5,101),C(101,101,101,101)],0,L1,{...base,fee:0.001});ok(Math.abs(t.r-(1.5-0.2015))<1e-9,'fees');
const flat=[C(100,100,100,100)];for(let k=0;k<10;k++)flat.push(C(100,100.4,99.6,100.3));
t=simTrade(flat,0,L1,{...base,maxHold:5});ok(t.how==='time'&&t.exitIdx===5,'time exit');
t=simTrade(flat,5,L1,{...base,maxHold:50});ok(t.unfinished===true,'unfinished trade not counted');
// 3. stress run: every trade valid, no overlapping trades per market
const o={plan:'split',minConf:0,fee:0.0005,slip:0.0002,risk:2,maxHold:96};let n=0;const t0=Date.now();
for(const g of state.groups.filter(g=>g.kind==='perp').slice(0,12))for(const tf of ['15m','1h','4h']){
  const cs=demoCandles(g.primary,tf,1000),h=HTF[tf]?demoCandles(g.primary,HTF[tf],1000):null,tr=backtestSeries(cs,h,g.primary,tf,o);n+=tr.length;
  tr.forEach((x,k)=>{ok(x.exitIdx>x.i&&isFinite(x.r)&&x.t1>=x.t0,'invalid trade');if(k)ok(x.i>=tr[k-1].exitIdx,'overlapping trades')})}
// 4. max-loss guard (position sizing)
let z=sizeTrade(1000,2,0.02,0);ok(Math.abs(z.loss-20)<1e-9&&Math.abs(z.size-1000)<1e-9&&!z.over,'sizing without cap');
z=sizeTrade(1000,2,0.02,25);ok(!z.over,'under cap is not flagged');
z=sizeTrade(1000,2,0.02,20);ok(!z.over,'exactly at cap is not flagged');
z=sizeTrade(5000,10,0.01,200);ok(z.over&&Math.abs(z.loss-500)<1e-9&&Math.abs(z.fitSize-20000)<1e-6&&Math.abs(z.fitRisk-4)<1e-9&&Math.abs(z.fitSize*0.01-200)<1e-9,'over cap: size that fits loses exactly the cap');
z=sizeTrade(300,50,0.05,100);ok(z.over&&Math.abs(z.fitLev-100/0.05/300)<1e-9,'fit leverage');
// economic event guard
const N0=1e9,ev=(t,c,dt,i)=>({t,c,d:N0+dt,i:i||'High'});
ok(eventGuard([],N0)===null&&eventGuard(null,N0)===null,'no calendar, no warning');
ok(eventGuard([ev('CPI m/m','USD',31*60)],N0)===null,'31 min ahead is outside the window');
let gd=eventGuard([ev('CPI m/m','USD',30*60)],N0);ok(gd&&gd.mins===30&&gd.until===N0+3600,'exactly 30 min ahead warns');
gd=eventGuard([ev('Non-Farm Employment Change','USD',-12*60)],N0);ok(gd&&gd.mins===-12,'12 min after still warns');
ok(eventGuard([ev('CPI y/y','GBP',60),ev('Retail Sales','USD',60,'Medium')],N0)===null,'only high-impact US events count');
gd=eventGuard([ev('FOMC Statement','USD',25*60),ev('CPI m/m','USD',5*60),ev('Core CPI m/m','USD',5*60),ev('CPI m/m','USD',5*60)],N0);
ok(gd&&gd.mins===5&&gd.names.join('|')==='CPI m/m|Core CPI m/m','nearest event wins and same-minute events group');
ok(eventGuard([ev('BOJ Policy Rate','JPY',10*60)],N0)===null,'Japan news ignored by default');
gd=eventGuard([ev('BOJ Policy Rate','JPY',10*60),ev('Main Refinancing Rate','EUR',10*60)],N0,0,EV_CC_ALL);ok(gd&&gd.mins===10&&gd.cc.join('|')==='JPY|EUR','other countries count when switched on');
ok(eventGuard([ev('CPI y/y','GBP',60)],N0,0,EV_CC_ALL)===null,'UK still ignored with the wider list');
// news data cleaner (hostile or broken news.json)
ok(cleanNews(null)===null&&cleanNews({items:'x'})===null,'news without an item list is rejected');
let cn=cleanNews({items:[null,5,{t:'ok',d:N0,u:'https://a',c:'BTC',g:['Hack',7,{}],x:{}},{t:'',d:N0},{t:'no date',d:'today'},{t:'x'.repeat(999),d:N0,s:['a']}],
  calendar:[{t:'CPI',c:'USD',d:N0,i:'High'},{t:'bad',d:'x'},null],fng:{v:'50'},sources:'nope'});
ok(cn.items.length===2&&cn.items[0].c.length===0&&cn.items[0].g.join()==='Hack'&&cn.items[0].x===''&&cn.items[1].t.length===300&&cn.items[1].s==='','news items cleaned to plain strings and arrays');
ok(cn.calendar.length===1&&cn.fng===null&&Array.isArray(cn.sources)&&cn.sources.length===0,'calendar, fear & greed and sources cleaned');
// later-today planner
let lt=eventsLater([ev('FOMC Statement','USD',5*3600),ev('CPI m/m','USD',2*3600),ev('Core CPI m/m','USD',2*3600),ev('Retail Sales','USD',3*3600,'Medium')],N0,N0+6*3600);
ok(lt.length===2&&lt[0].d===N0+7200&&lt[0].names.length===2&&lt[1].names[0]==='FOMC Statement','later today: grouped, soonest first, high impact only');
ok(eventsLater([ev('CPI m/m','USD',20*60),ev('CPI m/m','USD',-3600)],N0,N0+6*3600).length===0,'inside the warning window or past is not listed');
ok(eventsLater([ev('CPI m/m','USD',7*3600)],N0,N0+6*3600).length===0,'after midnight is not listed');
ok(eventsLater([ev('BOJ Policy Rate','JPY',3600)],N0,N0+6*3600).length===0&&eventsLater([ev('BOJ Policy Rate','JPY',3600)],N0,N0+6*3600,0,EV_CC_ALL).length===1,'later today follows the country switch');
// import my trades: tolerant CSV parsing and stats (all on the device)
{let rows=parseCSV('a,"b,c",d\\r\\n"x ""y""",2,\\n\\n3;4');ok(rows.length===3&&rows[0][1]==='b,c'&&rows[1][0]==='x "y"'&&rows[1][2]==='','csv: quotes, escaped quotes, CRLF, blank lines');
ok(parseCSV('﻿a;b;c\\n1;2;3')[1].join('|')==='1|2|3','csv: BOM and semicolons');
ok(parseCSV('a\\tb\\n1\\t2')[1][1]==='2','csv: tabs');
let c=tradeCols(['Contract','Side','Open Time','Close Time','Position Size','Avg. Entry Price','Avg. Close Price','Realized PnL (USDT)','Fee']);
ok(c.contract===0&&c.side===1&&c.open===2&&c.close===3&&c.size===4&&c.entry===5&&c.exit===6&&c.pnl===7&&c.fee===8,'columns matched by meaning: '+JSON.stringify(c));
c=tradeCols(['time','contract','side','pnl','pnl_pnl','pnl_fund','pnl_fee','text','max_size','first_open_time','long_price','short_price']);
ok(c.close===0&&c.pnl===3&&c.fee===6&&c.open===9&&c.size===8&&c.longp===10&&c.shortp===11,'Gate API position_close names: '+JSON.stringify(c));
ok(tradeNum('1,038.50')===1038.5&&tradeNum('−602.1 USDT')===-602.1&&tradeNum('(12.5)')===-12.5&&tradeNum('+3')===3&&isNaN(tradeNum('')),'numbers: commas, unicode minus, brackets, units');
ok(tradeTime('1760000000')===1760000000000&&tradeTime('1760000000123')===1760000000123,'times: seconds and milliseconds');
ok(tradeTime('2026-10-19 14:32:10 UTC')===Date.UTC(2026,9,19,14,32,10)&&tradeTime('2026/10/19 14:32')===new Date(2026,9,19,14,32).getTime()&&isNaN(tradeTime('soon')),'times: text dates (UTC and local)');
ok(tradeRoot('BTC_USDT')==='BTC'&&tradeRoot('ETHUSDT Perpetual')==='ETH'&&tradeRoot('1000PEPE-USDT')==='1000PEPE'&&tradeRoot('SOL/USDT')==='SOL','contract names to coin');
ok(tradeSide('Short')==='short'&&tradeSide('dual_long')==='long'&&tradeSide('Close Long')==='long'&&tradeSide('',-5)==='short'&&tradeSide('?',0)===null,'sides from words or size sign');
let csv='Gate futures export\\nContract,Side,Open Time,Close Time,Size,Entry Price,Close Price,Realized PnL,Fee\\n'+
  'BTC_USDT,Long,2026-10-05 01:00:00 UTC,2026-10-05 08:00:00 UTC,1,60000,60600,60.00,-1.2\\n'+
  'ETH_USDT,Short,2026-10-06 13:00:00 UTC,2026-10-06 13:30:00 UTC,2,2500,2510,-20,-1\\n'+
  'ETH_USDT,Short,2026-10-07 13:00:00 UTC,2026-10-07 15:00:00 UTC,2,2500,2400,"1,000.00",-1\\n'+
  'SOL_USDT,Long,,2026-10-08 20:00:00 UTC,5,150,140,-1038,-2\\n'+
  ',Long,2026-10-08 20:00:00 UTC,2026-10-08 20:00:00 UTC,1,1,1,5,0\\nXRP_USDT,Long,2026-10-08,soon,1,1,1,abc,0\\n';
let r=parseTrades(csv),T=r.trades;
ok(T.length===4&&r.skipped===2&&!r.error,'parse: 4 trades, 2 broken rows skipped ('+T.length+','+r.skipped+')');
ok(T[0].root==='BTC'&&T[0].side==='long'&&T[0].entry===60000&&T[0].exit===60600&&T[0].fee===1.2&&T[0].t0===Date.UTC(2026,9,5,1),'parse: fields read');
ok(T[3].t0===null&&T[3].t1===Date.UTC(2026,9,8,20),'parse: missing open time kept as unknown');
r=parseTrades('contract,side,long_price,short_price,pnl,time\\nBTC_USDT,short,100,110,-5,1760000000');
ok(r.trades.length===1&&r.trades[0].entry===110&&r.trades[0].exit===100,'parse: Gate long_price/short_price mapped by side');
ok(parseTrades('a,b\\n1,2').error&&parseTrades('').trades.length===0,'parse: unknown file gives a plain error');
let s=tradeStats(T,t=>{const d=new Date(t);return{h:d.getUTCHours(),w:(d.getUTCDay()+6)%7}});
ok(s.n===4&&Math.abs(s.win-0.5)<1e-9&&Math.abs(s.pnl-2)<1e-9&&s.worst.root==='SOL'&&Math.abs(s.fees-5.2)<1e-9,'stats: win rate, total, worst loss, fees');
ok(Math.abs(s.avgWin-530)<1e-9&&Math.abs(s.avgLoss-529)<1e-9&&Math.abs(s.rr-530/529)<1e-9,'stats: average win vs loss');
ok(s.side.map(x=>x.k+x.n).join()==='Long2,Short2'&&s.coin[0].k==='ETH'&&s.coin[0].n===2,'stats: by side and coin');
ok(s.hold.map(x=>x.k+x.n).join()==='Under 1 hour1,1–4 hours1,4–12 hours1','stats: holding time (unknown open time left out)');
ok(s.hour.find(x=>x.k==='12am–4am').n===1&&s.day.find(x=>x.k==='Mon').n===1&&s.day.find(x=>x.k==='Thu').n===1,'stats: hour band and weekday of opening');
ok(readingVsSide('long','long')==='Reading agreed'&&readingVsSide('long','short')==='Reading pointed the other way'&&readingVsSide('short','hold')==='Wait or no setup'&&readingVsSide('short','')===null,'reading vs side');
T[0].r1h='long';T[1].r1h='long';s=tradeStats(T);ok(s.r1h.length===2&&s.r1h[0].k==='Reading agreed'&&s.r1h[1].n===1,'stats: grouped by the 1H reading');
let cl=cleanTrades([null,{root:'BTC',side:'long',pnl:5,t1:1e12,t0:2e12,fee:-1,r1h:7},{root:'X',side:'up',pnl:1,t1:1},{root:'Y',side:'short',pnl:'5',t1:1},'x']);
ok(cl.length===1&&cl[0].t0===null&&cl[0].fee===1&&cl[0].r1h===undefined&&cleanTrades('junk').length===0,'saved trades cleaned');}
const st=simStats([],2);ok(st.n===0,'empty stats');
// Bonds & dollar card (owner request 17 Dec 2026): changes, headwind/tailwind, measured link with Bitcoin, cleaning
{const D=86400,d0=1790000000-1790000000%D,days=[];for(let k=0;k<70;k++)days.push(d0+k*D);
const yh=days.map((d,k)=>[d,4.0,4.5+k*0.01]),dh=days.map((d,k)=>[d,100+k*0.1]);
// Bitcoin falls 2% on days the dollar rises and rises 1% otherwise; yields rise every day
let b=50000;const bt=days.map((d,k)=>{if(k)b*=k%2?0.98:1.01;return [d,b]});const dh2=days.map((d,k)=>[d,100*(1+(k%2?0.005:-0.004))**1]);
let dv=100;const dx=days.map((d,k)=>{if(k)dv*=k%2?1.005:0.996;return [d,dv]});
const R=macroRead({y:{src:'Treasury',hist:yh},dxy:{src:'ECB',hist:dx},btc:bt});
ok(Math.abs(R.y.y10-(4.5+69*0.01))<1e-9&&Math.abs(R.y.month-0.2)<1e-9&&Math.abs(R.y.day-0.01)<1e-9&&Math.abs(R.y.gap-(R.y.y10-4))<1e-9&&R.y.hist.length===60,'macro: 10-year level, day and 20-day change, gap');
ok(R.sy===1&&R.press===R.sy+R.sd,'macro: 10-year up 0.2 points in a month counts as rising');
ok(R.corrD&&R.corrD.n===60&&R.corrD.r<-0.99,'macro: Bitcoin falling on dollar-up days gives a strong negative link ('+(R.corrD&&R.corrD.r)+')');
ok(/fall on days the dollar rose/.test(corrWords(R.corrD,'the dollar'))&&/no clear link/.test(corrWords({r:0.05,n:60},'x'))&&/a weak link/.test(corrWords({r:0.2,n:60},'x'))&&corrWords(null,'x')==='','macro: link in words');
const up=macroRead({y:{hist:yh},dxy:{hist:dh.map(h=>[h[0],h[1]])},btc:[]});ok(up.press===2&&!up.corrY&&!up.corrD,'macro: both rising = headwind (2); no Bitcoin data, no link shown');
const dn=macroRead({y:{hist:yh.map(h=>[h[0],h[1],9-h[2]])},dxy:{hist:dh.map(h=>[h[0],300-h[1]])},btc:[]});ok(dn.press===-2,'macro: both falling = tailwind (-2)');
ok(pearson([1,2,3],[2,4,6])>0.999&&pearson([1,1,1],[1,2,3])===null&&pearson([1],[1])===null,'pearson: perfect, flat and too short');
const pm=pairedMoves([[1,100],[2,110],[4,121]],[[1,10],[2,11],[3,12],[4,10]],true,60);ok(pm.x.length===2&&Math.abs(pm.x[0]-10)<1e-9&&Math.abs(pm.y[1]+9.0909)<1e-3,'paired moves: only days both have, missing day skipped');
ok(macroRead({y:{hist:yh.slice(0,1)},dxy:null,btc:[]}).y===undefined&&macroRead(null)===null,'macro: one day only shows nothing');
const h=macroHTML({y:{src:'Treasury',hist:yh},dxy:{src:'ECB',hist:dx},btc:bt});ok(/Bonds &amp; dollar/.test(h)&&/US 10-year yield/.test(h)&&/Dollar index/.test(h)&&/Headwind|tailwind|Neutral/i.test(h)&&!/NaN|undefined|Infinity/.test(h),'macro card text without NaN');
ok(macroHTML(null)===''&&macroHTML({y:null,dxy:null,btc:[]})==='','macro card hidden without data');
const cm=cleanNews({items:[],macro:{y:{src:'Treasury',hist:[[3,4,5],[1,4.1,4.6],['x',1,1],[2,99,4]]},dxy:{hist:[[1,'99'],[2,101]]},btc:[[1,-5],[2,60000]]}}).macro;
ok(cm.y.hist.length===2&&cm.y.hist[0][0]===1&&cm.dxy.hist.length===1&&cm.btc.length===1,'macro cleaning: junk rows dropped, sorted by date');
ok(sgnFix(0.001,2)==='0.00'&&sgnFix(-0.004,2)==='0.00'&&sgnFix(0.15,2)==='+0.15'&&sgnFix(-0.2,1)==='−0.2','macro: signs only on numbers that show as non-zero');
{const yy=Array.from({length:21},(_,k)=>[k,4,4.5+k*0.0074995]),dd=Array.from({length:21},(_,k)=>[k,100]);ok(macroRead({y:{hist:yy},dxy:{hist:dd},btc:[]}).sy===1,'macro: a change shown as +0.15 counts as rising')}
ok(cleanNews({items:[]}).macro===null,'macro cleaning: older news files without it still read');
// quiet Bonds & dollar line on Setups (follow-up (c), 1 Jan 2027)
{const fresh=(days[69]+D)*1000,L=macroLineHTML({y:{hist:yh},dxy:{hist:dh},btc:[]},fresh);
ok(/Bonds &amp; dollar: Headwind for crypto/.test(L)&&/10-year yield [+]0[.]20/.test(L)&&/dollar [+]1[.]9%/.test(L)&&/data-go="news"/.test(L)&&!/NaN|undefined|Infinity/.test(L),'setups line: headwind with the month changes, opens News');
ok(/Tailwind for crypto/.test(macroLineHTML({y:{hist:yh.map(h=>[h[0],h[1],9-h[2]])},dxy:{hist:dh.map(h=>[h[0],300-h[1]])},btc:[]},fresh)),'setups line: tailwind');
ok(macroLineHTML({y:{hist:yh},dxy:{hist:dh},btc:[]},(days[69]+11*D)*1000)==='','setups line: hidden when the data is over 10 days old');
ok(macroLineHTML({y:{hist:yh},dxy:{hist:dh.slice(0,60)},btc:[]},fresh)==='','setups line: hidden when the dollar is stale even if yields are fresh');
ok(macroLineHTML({y:{hist:yh},dxy:null,btc:[]},fresh)===''&&macroLineHTML(null,fresh)==='','setups line: hidden without both series');}
// 10-year real yield row (nightly run 18 Dec 2026): level, day and 20-day change; not part of the headwind read; cleaning
{const rh=days.map((d,k)=>[d,1.5+k*0.02]),RR=macroRead({y:{hist:yh},dxy:{hist:dx},real:{src:'Treasury',hist:rh},btc:[]});
ok(Math.abs(RR.real.v-(1.5+69*0.02))<1e-9&&Math.abs(RR.real.day-0.02)<1e-9&&Math.abs(RR.real.month-0.4)<1e-9,'real yield: level, day and month change');
ok(RR.press===macroRead({y:{hist:yh},dxy:{hist:dx},btc:[]}).press,'real yield does not change the headwind/tailwind read');
const hr=macroHTML({y:{src:'Treasury',hist:yh},dxy:{src:'ECB',hist:dx},real:{src:'FRED',hist:rh},btc:[]});
ok(/US 10-year real yield/.test(hr)&&/2[.]88%/.test(hr)&&/2%[+] is high/.test(hr)&&/via FRED/.test(hr)&&!/NaN|undefined|Infinity/.test(hr),'real yield row on the card');
ok(/below 0 = cheap money/.test(macroHTML({y:{hist:yh},dxy:{hist:dx},real:{hist:rh.map(h=>[h[0],-0.5])},btc:[]})),'negative real yield explained');
ok(!/US 10-year real yield/.test(macroHTML({y:{hist:yh},dxy:{hist:dx},btc:[]})),'no real-yield row without data');
const cr=cleanNews({items:[],macro:{real:{src:'Treasury',hist:[[3,2.1],[1,2.0],['x',1],[2,99],[4,'2']]}}}).macro;
ok(cr.real.hist.length===2&&cr.real.hist[0][0]===1&&cr.real.hist[1][1]===2.1,'real yield cleaning: junk dropped, sorted');
// breakeven inflation and the real yield's link with Bitcoin (nightly run 25 Dec 2026)
ok(Math.abs(RR.bei.v-((4.5+69*0.01)-(1.5+69*0.02)))<1e-9&&Math.abs(RR.bei.month-(-0.2))<1e-9&&RR.bei.d===days[69],'breakeven: 10-year minus real yield, month change');
{const rg=rh.filter((h,k)=>k!==69&&k%7!==3),Bg=macroRead({y:{hist:yh},real:{hist:rg},btc:[]}).bei;ok(Bg.d===days[68]&&Math.abs(Bg.v-((4.5+68*0.01)-(1.5+68*0.02)))<1e-9,'breakeven: only days both series have')}
ok(!macroRead({y:{hist:yh},dxy:{hist:dx},btc:[]}).bei&&!macroRead({real:{hist:rh},btc:[]}).bei,'breakeven: needs both yields');
ok(/Inflation the market expects/.test(hr)&&/2[.]31%/.test(hr)&&/Fed aims for 2%/.test(hr),'breakeven row on the card');
let rv=1.5;const rr=days.map((d,k)=>{if(k)rv+=k%2?0.05:-0.04;return [d,rv]});const RC=macroRead({y:{hist:yh},dxy:{hist:dx},real:{hist:rr},btc:bt});
ok(RC.corrR&&RC.corrR.n===60&&RC.corrR.r<-0.99,'real yield link: Bitcoin falling on real-yield-up days gives a strong negative link');
ok(!macroRead({y:{hist:yh},dxy:{hist:dx},real:{hist:rr},btc:[]}).corrR,'real yield link: none without Bitcoin data');
const hc=macroHTML({y:{hist:yh},dxy:{hist:dx},real:{hist:rr},btc:bt});ok(/fall on days the real yield rose/.test(hc)&&/Last 60 trading days/.test(hc)&&!/NaN|undefined|Infinity/.test(hc),'real yield link on the card')}}
ok(n>50,'backtest produced too few trades: '+n);
console.log('engine tests: '+pass+' passed, '+fail+' failed ('+n+' simulated trades in '+(Date.now()-t0)+' ms)');
if(fail)process.exit(1);
`;
eval(code);
