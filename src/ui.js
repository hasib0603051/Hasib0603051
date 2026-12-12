// ---- UI ----
const $=s=>document.querySelector(s);
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f1=x=>isFinite(x)?(+x).toFixed(1):'–',f2=x=>isFinite(x)?(+x).toFixed(2):'–';
const tk=x=>isFinite(x)?Math.round(x).toLocaleString('en-IN'):'–';
const FIELDS=[
 ['Filters',[['minPrice','Min price (Tk)',1],['minValCr','Min avg daily value (crore Tk)',0.1],['valDays','Days for avg value',1],['useCat','Category A only','bool']]],
 ['Trend',[['ema2','Mid EMA (close must be above)',1],['ema3','Slow EMA (mid must be above)',1]]],
 ['Setup (either one)',[['ema1','Pullback EMA',1],['pullPct','Within % of pullback EMA',0.5],['rsiLen','RSI length',1],['rsiLo','RSI low',1],['rsiHi','RSI high',1],['rsiPrior','RSI was above',1],['rsiLook','…within last N days',1]]],
 ['Trigger',[['volMult','Volume ≥ this × average',0.1],['volDays','Days for avg volume',1]]],
 ['Trade plan',[['stopMode','Stop method','sel',[['wider','Wider of swing low / ATR (guess)'],['tighter','Tighter of the two'],['swing','Swing low only'],['atr','ATR only']]],['swingDays','Swing low lookback (days)',1],['atrLen','ATR length',1],['atrMult','ATR multiple',0.1],['targetR','Target (R multiple)',0.5]]],
 ['Money',[['capital','Capital (Tk)',1000],['riskPct','Risk per trade (% of capital)',0.25],['costPct','Cost per side % (guess: brokerage + fees)',0.05]]],
 ['Settlement and backtest',[['minHold','Settlement (when bought shares can be sold)','sel',[['0','Netting: sell the same day'],['1','T+1'],['2','T+2 (usual for A, B, N; check your broker)'],['3','T+3 (Z category)']]],['maxHold','Max holding days',1]]]];
let S={...DEF},DB={},CAT=new Set(),isDemo=false,SC=null,sel=null;
try{Object.assign(S,JSON.parse(localStorage.getItem('dse_s')||'{}'))}catch(e){}
try{CAT=new Set(JSON.parse(localStorage.getItem('dse_cat')||'[]'))}catch(e){}
const catSet=()=>isDemo?new Set(Object.keys(DB)):(useCatAuto()?new Set(AUTOCAT):CAT);
const saveS=()=>{try{const{_fn,...o}=S;localStorage.setItem('dse_s',JSON.stringify(o))}catch(e){}};
// IndexedDB for price data
const idb=()=>new Promise((ok,no)=>{try{const r=indexedDB.open('dse_scanner',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}catch(e){no(e)}});
async function put(k,v){try{const d=await idb();await new Promise((ok,no)=>{const t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=ok;t.onerror=()=>no(t.error)})}catch(e){}}
async function get(k){try{const d=await idb();return await new Promise((ok,no)=>{const r=d.transaction('kv').objectStore('kv').get(k);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}catch(e){return null}}

function renderFields(){
  $('#fieldsBox').innerHTML=FIELDS.map(([g,fs])=>`<h3>${g}</h3><div class="fields">${fs.map(([k,l,st,opt])=>
    st==='bool'?`<label><span>${l}</span><select id="f_${k}"><option value="1">Yes</option><option value="0">No</option></select></label>`:
    st==='sel'?`<label><span>${l}</span><select id="f_${k}">${opt.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>`:
    `<label><span>${l}</span><input id="f_${k}" type="number" step="${st}" inputmode="decimal"></label>`).join('')}</div>`).join('');
  syncFields();
  for(const[,fs]of FIELDS)for(const[k,,st]of fs){$('#f_'+k).addEventListener('change',e=>{const v=e.target.value;
    S[k]=st==='bool'?v==='1':st==='sel'?(isFinite(+v)&&v!==''?+v:v):(isFinite(+v)&&v!==''?+v:DEF[k]);saveS();run()})}
}
function syncFields(){for(const[,fs]of FIELDS)for(const[k,,st]of fs){const el=$('#f_'+k);el.value=st==='bool'?(S[k]?'1':'0'):S[k]}}

function compile(){S._fn=null;$('#scriptStatus').textContent='';if(S.scriptMode==='off'||!S.script.trim())return;
  try{S._fn=compileScript(S.script);$('#scriptStatus').textContent='Rule is on.'}catch(e){$('#scriptStatus').textContent='Error: '+e.message+'. Rule is off until fixed.'}}
function run(){compile();
  const n=Object.keys(DB).length;
  if(!n){$('#dataline').textContent='No data loaded yet.';$('#hitTable').innerHTML='';$('#allTable').innerHTML='';$('#planCard').innerHTML='<p class="muted">Load data in the Data section.</p>';return}
  const CS=catSet(),catOn=S.useCat&&CS.size>0;const S2={...S,useCat:catOn};
  SC=scan(DB,S2,CS);const{out,last}=SC;
  const hits=out.filter(o=>o.R.pass&&!o.stale).sort((a,b)=>b.volX-a.volX);
  $('#demoNote').hidden=!isDemo;
  const lastD=new Date(last+'T00:00:00');const age=Math.round((new Date()-lastD)/864e5);
  const warn=[];if(age>4)warn.push(`Your data ends on ${last}, ${age} days ago. Hits are for that date, not today.`);
  if(S.useCat&&!CS.size)warn.push('No category A list saved, so the category rule is OFF. Hits may include B, N or Z stocks. Add the list in the Data section.');
  const short=out.filter(o=>!o.R.warm).length;if(short)warn.push(`${short} of ${out.length} stocks have fewer than ${S.ema3} days of history, so they cannot pass the trend rule.`);
  $('#staleNote').hidden=!warn.length;$('#staleNote').innerHTML=warn.map(esc).join('<br>');
  $('#dataline').innerHTML=`<strong>${n}</strong> stocks · last date <strong>${esc(last)}</strong>${isDemo?' · demo data':''}`;
  $('#hitline').innerHTML=`<strong style="font-size:32px">${hits.length}</strong> hit${hits.length===1?'':'s'} today`;
  $('#hitTable').innerHTML=hits.length?`<thead><tr><th>Stock</th><th>Close</th><th>Entry</th><th>Stop</th><th>Target</th><th>Shares</th><th>Sell from</th><th>Setup</th></tr></thead><tbody>${hits.map(o=>{const z=size(o.P,S);
    return`<tr data-s="${esc(o.s)}"><td class="sym">${esc(o.s)}</td><td>${f1(o.c)}</td><td>${f1(o.P.entry)}</td><td>${f1(o.P.stop)}</td><td>${f1(o.P.target)}</td><td>${tk(z.sh)}</td><td>${addTradingDays(addTradingDays(o.d,1),S.minHold).slice(5)}</td><td style="text-align:left">${S._fn&&S.scriptMode==='replace'?'my rule':esc(o.R.setupWhy)}</td></tr>`}).join('')}</tbody>`
    :`<tbody><tr><td>No stock passes every rule on ${esc(last)}. That is normal: most days a strict scanner finds nothing, and that is the scanner protecting you. See “All stocks” for the closest ones.</td></tr></tbody>`;
  if(!sel||!out.find(o=>o.s===sel))sel=hits[0]?.s||null;
  renderPlan();renderAll();
}
function renderPlan(){
  const o=SC?.out.find(x=>x.s===sel);document.querySelectorAll('tr[data-s]').forEach(r=>r.classList.toggle('sel',r.dataset.s===sel));
  if(!o){$('#planCard').innerHTML='<p class="muted">No hit selected. Click any row here or in “All stocks”.</p>';return}
  const P=o.P,z=size(P,S),adj=SC.adj[o.s];
  const flags=[];
  if(!o.R.pass)flags.push(`<b>Not a hit.</b> Fails: ${['price','liq','cat','trend','setup','trigger'].filter(k=>!o.R[k]).join(', ')}${o.R.script===false?', your rule':''}.`);
  flags.push(`Tomorrow’s circuit band is ${f1(P.dn)} to ${f1(P.up)} (${P.cb}%). If it opens at the upper limit, do not chase it.`);
  flags.push(P.limDownR>1?`<span class="n">One lower-circuit day (−${P.cb}%) would cost ${f2(P.limDownR)}R, more than your planned loss. Your stop can be skipped if nobody is buying.</span>`:`One lower-circuit day would cost ${f2(P.limDownR)}R, so the stop sits inside one day’s limit.`);
  flags.push(`Target needs +${f1((P.target/P.entry-1)*100)}%: at least ${P.daysToTarget} limit-up day${P.daysToTarget>1?'s':''}; realistically one to four weeks.`);
  if(P.riskPctPx>12)flags.push(`<span class="n">Stop is ${f1(P.riskPctPx)}% away. That is wide; the position will be small.</span>`);
  {const buy=addTradingDays(o.d,1),sell=addTradingDays(buy,S.minHold);flags.push(`${S.minHold?"Settlement T+"+S.minHold:"Netting (same-day sell)"}: buy on ${buy}, earliest sell ${S.minHold?sell:buy} (trading days, holidays not counted). Until then your stop cannot be executed.`)}
  if(o.R.script!=null)flags.push(o.R.script?'Your own rule: passes.':'<span class="n">Your own rule: fails.</span>');
  if(z.capped)flags.push('Position is capped by your cash, not by risk.');
  if(adj)flags.push(`Prices were adjusted ${adj} time${adj>1?'s':''} for bonus/rights. Check the chart looks right.`);
  if(o.valCr<S.minValCr*2)flags.push('Liquidity is close to the minimum. Expect slippage when selling.');
  $('#planCard').innerHTML=`<h2>${esc(o.s)}</h2><div class="muted">${esc(o.d)} · close ${f1(o.c)} (${o.chg>=0?'+':''}${f1(o.chg)}%) · RSI ${f1(o.rsi)} · volume ${f2(o.volX)}× avg · value ${f2(o.valCr)} cr/day</div>
  <svg id="chart" role="img" aria-label="Price chart with EMAs and trade levels"></svg>
  <div class="kv"><div><small>Entry (near)</small><b>${f1(P.entry)}</b></div><div><small>Stop</small><b>${f1(P.stop)}</b></div><div class="a"><small>Target ${S.targetR}R</small><b>${f1(P.target)}</b></div>
  <div><small>Risk per share</small><b>${f2(P.risk)}</b></div><div><small>Shares at ${S.riskPct}% risk</small><b>${tk(z.sh)}</b></div><div><small>Cash needed</small><b>${tk(z.cash)}</b></div><div><small>Tk at risk</small><b>${tk(z.riskTk)}</b></div><div><small>At 2% risk</small><b>${tk(size(P,{...S,riskPct:2}).sh)}</b></div></div>
  <div class="muted">Swing-low stop ${f1(P.sSw)} · ATR stop ${f1(P.sAtr)} · method: ${esc(S.stopMode)}</div><ul class="flags">${flags.map(f=>`<li>${f}</li>`).join('')}</ul>`;
  const svg=$('#chart');const draw=()=>chart(svg,o);draw();const ro=new ResizeObserver(draw);ro.observe(svg);
}
function chart(svg,o){
  const W=svg.clientWidth||600,H=260,{I}=o;const n=I.B.length,a=Math.max(0,n-120);const k=o.P.k;
  const sl=(arr)=>arr.slice(a).map(x=>x/k);const c=sl(I.c),e1=sl(I.e1),e2=sl(I.e2),e3=sl(I.e3);
  const ys=[...c,o.P.stop,o.P.target,...e1,...e2,...e3].filter(isFinite);const lo=Math.min(...ys),hi=Math.max(...ys);const pad=30;
  const X=i=>6+i*(W-pad-12)/(c.length-1||1),Y=v=>10+(hi-v)/(hi-lo||1)*(H-30);
  const line=(arr,col,w,dash)=>{let d='';arr.forEach((v,i)=>{if(isFinite(v))d+=(d?'L':'M')+X(i).toFixed(1)+' '+Y(v).toFixed(1)});return`<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" ${dash?'stroke-dasharray="4 4"':''}/>`};
  const hl=(v,col,t)=>`<line x1="0" x2="${W-pad}" y1="${Y(v)}" y2="${Y(v)}" stroke="${col}" stroke-dasharray="5 4"/><text x="${W-pad+2}" y="${Y(v)+4}" font-size="11" fill="${col}">${t}</text>`;
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.innerHTML=line(e3,'#9a948a',1.5)+line(e2,'#5d5850',1.5)+line(e1,'#c8371e',1.2,true)+line(c,'currentColor',2)+hl(o.P.stop,'#c8371e','stop')+hl(o.P.target,'#1d6b3a','tgt')+
   `<text x="6" y="${H-4}" font-size="11" fill="currentColor" opacity=".7">Last ${c.length} days · close (black), 20 EMA (red dashed), 50 EMA (dark grey), 200 EMA (light grey)</text>`;
}
function renderAll(){
  if(!SC)return;const q=$('#q').value.trim().toUpperCase(),m=$('#showSel').value;const K=['price','liq','cat','trend','setup','trigger'];
  let rows=SC.out.filter(o=>(!q||o.s.includes(q)));const sc=o=>K.filter(k=>o.R[k]).length+(o.R.script?1:0);
  if(!q){if(m==='near')rows=rows.filter(o=>sc(o)>=4);if(m==='pass')rows=rows.filter(o=>o.R.pass)}
  rows.sort((a,b)=>sc(b)-sc(a)||b.valCr-a.valCr);const shown=rows.slice(0,300);
  const t=v=>v?'<span class="y">✓</span>':'<span class="n">×</span>';
  $('#allTable').innerHTML=`<thead><tr><th>Stock</th><th>Close</th><th>Value cr</th><th>RSI</th><th>Vol ×</th><th>Price</th><th>Liquid</th><th>Cat A</th><th>Trend</th><th>Setup</th><th>Trigger</th>${S._fn?'<th>My rule</th>':''}</tr></thead><tbody>${shown.map(o=>
    `<tr data-s="${esc(o.s)}"><td class="sym">${esc(o.s)}${o.stale?' <span class="muted">(old)</span>':''}</td><td>${f1(o.c)}</td><td>${f2(o.valCr)}</td><td>${f1(o.rsi)}</td><td>${f2(o.volX)}</td>${K.map(k=>`<td>${k==='cat'&&!(S.useCat&&catSet().size)?'<span class="muted">off</span>':t(o.R[k])}</td>`).join('')}${S._fn?`<td>${t(o.R.script)}</td>`:''}</tr>`).join('')}</tbody>`;
  $('#allNote').textContent=`${rows.length} shown${rows.length>300?' (first 300)':''}. “(old)” means the stock did not trade on the last date.`;
  document.querySelectorAll('tr[data-s]').forEach(r=>r.classList.toggle('sel',r.dataset.s===sel));
}
function runBt(){
  if(!Object.keys(DB).length){$('#btStatus').textContent='Load data first.';return}
  $('#btStatus').textContent='Running…';
  setTimeout(()=>{const CS=catSet(),catOn=S.useCat&&CS.size>0;const S2={...S,useCat:catOn};
    const A=backtest(DB,S2,CS,'full'),Bs=backtest(DB,S2,CS,'base');const a=stats(A.T),b=stats(Bs.T);
    $('#btStatus').textContent='';
    if(!a.n){$('#btOut').innerHTML=`<div class="banner soft">No completed trades. You need more history: at least ${S.ema3} days before the first signal can appear, plus room to exit.</div>`;return}
    const pfm=x=>x===Infinity?'∞':f2(x);
    const verdict=a.n<30?`Only ${a.n} trades. That is too few to trust either way; treat the numbers as noise.`:
      a.exp<=0?`After costs these rules lost money on this data (${f2(a.exp)}R per trade). Do not trade them as they are.`:
      a.exp<=b.exp?`The rules made money, but no more than simply buying liquid uptrending stocks (baseline ${f2(b.exp)}R). The entry trigger is not adding an edge here.`:
      `The rules made ${f2(a.exp)}R per trade after costs and beat the trend-only baseline (${f2(b.exp)}R). That is a reason to paper-trade, not proof.`;
    const bins=[-2,-1.5,-1,-0.5,0,0.5,1,1.5,2,2.5];const C=A.T.filter(t=>t.why!=='open');const cnt=bins.map((x,i)=>C.filter(t=>t.netR>=x&&(i===bins.length-1||t.netR<bins[i+1])).length);
    cnt[0]+=C.filter(t=>t.netR<bins[0]).length;const mx=Math.max(...cnt,1);
    $('#btOut').innerHTML=`<div class="banner ${a.exp>0&&a.n>=30&&a.exp>b.exp?'soft':''}">${esc(verdict)}</div>
    <div class="big"><div><small>Trades</small><b>${a.n}</b></div><div><small>Win rate</small><b>${f1(a.win)}%</b></div><div><small>Avg per trade</small><b>${f2(a.exp)}R</b></div><div><small>Profit factor</small><b>${pfm(a.pf)}</b></div><div><small>Worst losing streak</small><b>${a.streak}</b></div><div><small>Avg hold</small><b>${f1(a.hold)} d</b></div></div>
    <div class="grid"><div><h3>Full rules vs baseline</h3><div class="scroll"><table><thead><tr><th>Test</th><th>Trades</th><th>Win %</th><th>Avg win</th><th>Avg loss</th><th>Avg R</th><th>Avg %</th></tr></thead><tbody>
    <tr><td>Full rules</td><td>${a.n}</td><td>${f1(a.win)}</td><td>${f2(a.avgW)}</td><td>${f2(a.avgL)}</td><td>${f2(a.exp)}</td><td>${f2(a.avgPct)}</td></tr>
    <tr><td>Trend + liquidity only</td><td>${b.n}</td><td>${f1(b.win)}</td><td>${f2(b.avgW)}</td><td>${f2(b.avgL)}</td><td>${f2(b.exp)}</td><td>${f2(b.avgPct)}</td></tr></tbody></table></div>
    <h3>By year</h3><div class="scroll"><table><thead><tr><th>Year</th><th>Trades</th><th>Win %</th><th>Avg R</th></tr></thead><tbody>${a.years.map(y=>`<tr><td>${y.y}</td><td>${y.n}</td><td>${f1(y.win)}</td><td>${f2(y.exp)}</td></tr>`).join('')}</tbody></table></div></div>
    <div><h3>Result of each trade (R)</h3><div class="bars">${bins.map((x,i)=>`<div><span>${i===0?'≤ ':''}${x}${i<bins.length-1?' to '+bins[i+1]:'+'}</span><i class="${x<0?'neg':''}" style="width:${cnt[i]/mx*100}%"></i><span>${cnt[i]}</span></div>`).join('')}</div>
    <p class="muted">Win rate alone means little. With a 2R target you break even near 35% wins before costs. Stops that gapped through: ${a.stopGap}. Skipped because the next day opened at the upper circuit: ${A.skipUp}. Trades still open at the end of data: ${a.open}.</p></div></div>
    <details><summary>Last 60 trades</summary><div class="scroll"><table><thead><tr><th>Stock</th><th>Buy</th><th>Sell</th><th>Entry</th><th>Exit</th><th>Why</th><th>Days</th><th>R</th></tr></thead><tbody>${A.T.slice(-60).reverse().map(t=>`<tr><td>${esc(t.s)}</td><td>${t.d}</td><td>${t.x}</td><td>${f1(t.entry)}</td><td>${f1(t.exit)}</td><td>${t.why}</td><td>${t.hold}</td><td class="${t.netR>0?'y':'n'}">${f2(t.netR)}</td></tr>`).join('')}</tbody></table></div></details>`;
  },30);
}
async function addText(text,name){const{rows,skipped}=parseText(text,name);if(isDemo||SRC!=='own'){DB={};isDemo=false;SRC='own'}mergeRows(DB,rows);return{rows:rows.length,skipped}}
async function persist(){}
let AUTO=null,AUTOCAT=[],SRC='';
// Inside the Android app the page is a local file, so data comes straight from the GitHub repo
const DATA=location.protocol==='file:'?'https://raw.githubusercontent.com/hasib0603051/hasib0603051/main/':'';
async function loadAuto(){
  const r=await fetch(DATA+'data/scan.json',{cache:'no-cache'});if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();
  const D={};for(const[s,rows]of Object.entries(j.s)){const o=D[s]={};for(const x of rows)o[j.dates[x[0]]]=[x[1],x[2],x[3],x[4],x[5],x[6]*1e6,x[7]]}
  AUTO=j;AUTOCAT=j.catA||[];DB=D;isDemo=false;SRC='auto';return j}
async function loadHistory(){
  const st=await (await fetch(DATA+'data/status.json',{cache:'no-cache'})).json();const D={};let n=0;
  for(const y of st.years){$('#btStatus').textContent='Downloading '+y+'…';const t=await (await fetch(DATA+'data/history/'+y+'.csv')).text();const p=parseText(t,'');mergeRows(D,p.rows);n+=p.rows.length}
  DB=D;SRC='history';return n}
const useCatAuto=()=>{let mine=null;try{mine=localStorage.getItem('dse_cat_mine')}catch(e){}return !mine&&AUTOCAT.length};
function bind(){
  $('#hitTable').addEventListener('click',e=>{const r=e.target.closest('tr[data-s]');if(r){sel=r.dataset.s;renderPlan()}});
  $('#allTable').addEventListener('click',e=>{const r=e.target.closest('tr[data-s]');if(r){sel=r.dataset.s;renderPlan();$('#hits').scrollIntoView({behavior:'smooth'})}});
  $('#q').addEventListener('input',renderAll);$('#showSel').addEventListener('change',renderAll);
  $('#runBt').addEventListener('click',runBt);
  $('#resetS').addEventListener('click',()=>{S={...DEF};saveS();syncFields();run()});
  $('#addPaste').addEventListener('click',async()=>{const t=$('#paste').value;if(!t.trim())return;const r=await addText(t,'');$('#paste').value='';
    $('#loadStatus').textContent=r.rows?`Added ${r.rows.toLocaleString()} rows (${r.skipped} skipped).`:'Found no price rows in that text. Check it has dates as YYYY-MM-DD and the price columns.';await persist();run()});
  $('#files').addEventListener('change',async e=>{let tot=0,sk=0;for(const f of e.target.files){const r=await addText(await f.text(),f.name);tot+=r.rows;sk+=r.skipped}
    $('#loadStatus').textContent=`Added ${tot.toLocaleString()} rows from ${e.target.files.length} file(s) (${sk} skipped).`;e.target.value='';await persist();run()});
  $('#loadDemo').addEventListener('click',async()=>{DB=demoDB();isDemo=true;await persist();run()});
  $('#saveCat').addEventListener('click',()=>{CAT=new Set($('#catBox').value.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean));try{localStorage.setItem('dse_cat',JSON.stringify([...CAT]))}catch(e){}
    try{localStorage.setItem('dse_cat_mine','1')}catch(e){}$('#catStatus').textContent=`${CAT.size} codes saved. Your list is used instead of the automatic one.`;run()});
  $('#useAutoCat').addEventListener('click',()=>{try{localStorage.removeItem('dse_cat_mine')}catch(e){}showCat();run()});
  $('#reload').addEventListener('click',boot);
  $('#scriptBox').value=S.script||'';$('#scriptMode').value=S.scriptMode||'off';
  $('#applyScript').addEventListener('click',()=>{S.script=$('#scriptBox').value;S.scriptMode=$('#scriptMode').value;if(S.scriptMode==='off'&&S.script.trim()){S.scriptMode='and';$('#scriptMode').value='and'}saveS();run();$('#btOut').innerHTML='';});
  const EX=[['20-day breakout','close > highest(20)[1] and volume > 2 * avgvol(20)'],['Pullback in uptrend','close > ema(200) and rsi(14) < 40 and close > close[1]'],['Short-term oversold','close > sma(200) and rsi(2) < 10'],['Quiet then up','atr(14) < atr(14)[20] and change(1) > 2']];
  $('#examples').innerHTML=EX.map((e,i)=>`<button class="ghost" data-x="${i}">${e[0]}</button>`).join('');
  $('#examples').addEventListener('click',e=>{const b=e.target.closest('button[data-x]');if(b)$('#scriptBox').value=EX[+b.dataset.x][1]});
  $('#fullHist').addEventListener('click',async()=>{try{const n=await loadHistory();$('#btStatus').textContent=`Loaded ${n.toLocaleString()} rows of history.`;run();runBt()}catch(e){$('#btStatus').textContent='Could not load history: '+e.message}});
}
function showCat(){const auto=useCatAuto();$('#catBox').value=(auto?AUTOCAT:[...CAT]).join(' ');
  $('#catStatus').textContent=auto?`Automatic list: ${AUTOCAT.length} codes from DSE.`:CAT.size?`Your own list: ${CAT.size} codes.`:'No list yet: the category rule is off.'}
async function boot(){$('#loadStatus').textContent='Loading…';
  try{const j=await loadAuto();const age=(Date.now()-new Date(j.updated))/36e5;
    $('#loadStatus').textContent=`Data updated ${new Date(j.updated).toLocaleString()} (${Object.keys(j.s).length} stocks).`}
  catch(e){DB=demoDB();isDemo=true;SRC='demo';$('#loadStatus').textContent='Automatic data not available yet ('+e.message+'). Showing demo data.'}
  showCat();run()}
renderFields();bind();boot();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
