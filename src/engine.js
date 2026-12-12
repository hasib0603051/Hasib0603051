// ---- engine: parsing, indicators, scan, backtest (no DOM) ----
const DEF={minPrice:20,minValCr:1,valDays:20,useCat:true,ema1:20,ema2:50,ema3:200,pullPct:3,rsiLen:14,rsiLo:40,rsiHi:55,rsiPrior:60,rsiLook:10,volMult:1.5,volDays:20,atrLen:14,atrMult:1.5,swingDays:10,stopMode:'wider',targetR:2,capital:100000,riskPct:1,costPct:0.4,minHold:2,maxHold:20,scriptMode:'off',script:''};
const num=s=>{if(s==null)return NaN;s=String(s).replace(/[,\s"]/g,'');if(s===''||s==='-')return NaN;return +s};
const MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
const p2=n=>String(n).padStart(2,'0');
function normDate(s){
  s=String(s).trim().replace(/"/g,'');let m;
  if(m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))return m[1]+'-'+p2(m[2])+'-'+p2(m[3]);
  if(m=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))return m[3]+'-'+p2(m[2])+'-'+p2(m[1]); // DD/MM/YYYY (Bangladesh style)
  if(m=s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{4})/)){const mo=MON[m[2].toLowerCase()];if(mo)return m[3]+'-'+p2(mo)+'-'+p2(m[1])}
  if(m=s.match(/^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})/)){const mo=MON[m[1].toLowerCase()];if(mo)return m[3]+'-'+p2(mo)+'-'+p2(m[2])}
  return null;
}
// Returns {rows:[{s,d,o,h,l,c,v,val,ycp}], skipped}
function parseText(text,fname){
  const lines=text.split(/\r?\n/);const rows=[];let skipped=0;
  const stem=(fname||'').replace(/\.[^.]+$/,'').replace(/[^A-Za-z0-9]/g,'').toUpperCase();
  let hi=-1,hdr=null,delim=null;
  for(let i=0;i<Math.min(lines.length,60);i++){const l=lines[i];if(/date/i.test(l)&&/close/i.test(l)){hi=i;delim=l.includes('\t')?'\t':l.includes(';')?';':',';hdr=l.split(delim).map(x=>x.trim().toLowerCase().replace(/"/g,''));break}}
  const dseStyle=hdr&&delim==='\t'&&hdr.some(h=>/ltp|trading code/.test(h));
  if(hdr&&!dseStyle){
    const f=re=>hdr.findIndex(h=>re.test(h));
    const ix={d:f(/date/),s:f(/trading.?code|symbol|ticker|^code$|scrip|instrument/),o:f(/^open/),h:f(/^high/),l:f(/^low/),c:f(/^close|^closep/),v:f(/vol/),val:f(/value|turnover/),y:f(/ycp|prev/)};
    const mn=ix.val>=0&&/mn|million/.test(hdr[ix.val])?1e6:1;
    if(ix.d>=0&&ix.c>=0){
      for(let i=hi+1;i<lines.length;i++){const t=lines[i].split(delim);if(t.length<2)continue;
        const d=normDate(t[ix.d]);const s=ix.s>=0?String(t[ix.s]).trim().replace(/"/g,'').toUpperCase():stem;
        const c=num(t[ix.c]);if(!d||!s||!(c>0)){skipped++;continue}
        const o=ix.o>=0?num(t[ix.o]):c,h=ix.h>=0?num(t[ix.h]):c,l=ix.l>=0?num(t[ix.l]):c,v=ix.v>=0?num(t[ix.v]):0;
        rows.push({s,d,o:o>0?o:c,h:h>0?h:c,l:l>0?l:c,c,v:v>=0?v:0,val:ix.val>=0?num(t[ix.val])*mn:NaN,ycp:ix.y>=0?num(t[ix.y]):NaN})}
      if(rows.length)return{rows,skipped};
    }
  }
  // DSE day-end archive copied from the web page: # DATE CODE LTP HIGH LOW OPENP CLOSEP YCP TRADE VALUE(mn) VOLUME
  for(const l of lines){const t=l.trim().split(/\s+/);const di=t.findIndex(x=>/^\d{4}-\d{2}-\d{2}$/.test(x));
    if(di<0||t.length<di+11)continue;const s=t[di+1].toUpperCase();const n=t.slice(di+2,di+11).map(num);
    if(n.some(x=>isNaN(x))){skipped++;continue}
    const[ltp,h,l2,o,c0,ycp,trade,val,v]=n;const c=c0>0?c0:ltp;if(!(c>0)){skipped++;continue}
    rows.push({s,d:t[di],o:o>0?o:c,h:h>0?h:c,l:l2>0?l2:c,c,v,val:val*1e6,ycp})}
  return{rows,skipped};
}
function mergeRows(DB,rows){
  for(const r of rows){const a=DB[r.s]||(DB[r.s]={});a[r.d]=[r.o,r.h,r.l,r.c,r.v,isNaN(r.val)?null:r.val,isNaN(r.ycp)?null:r.ycp]}
}
// DB: {SYM:{date:[o,h,l,c,v,val,ycp]}} -> sorted bars with split/bonus adjustment
function bars(DBsym){
  const ds=Object.keys(DBsym).sort();const B=ds.map(d=>{const x=DBsym[d];return{d,o:x[0],h:x[1],l:x[2],c:x[3],v:x[4],val:x[5]!=null?x[5]:x[3]*x[4],ycp:x[6]}});
  let f=1,adj=0;const n=B.length;const fac=new Array(n).fill(1);
  for(let i=n-1;i>0;i--){fac[i]=f;const pc=B[i-1].c;let r=1;
    if(B[i].ycp>0&&pc>0){r=B[i].ycp/pc;if(Math.abs(r-1)<0.02)r=1}
    if(r===1&&pc>0&&Math.abs(B[i].o/pc-1)>0.12)r=B[i].o/pc; // DSE's YCP is not adjusted for bonus shares, so also treat a >12% overnight gap as a corporate action // no YCP: a >12% overnight gap is beyond the circuit limit, so assume a corporate action
    if(r!==1){f*=r;adj++}}
  fac[0]=f;
  return{B:B.map((b,i)=>({d:b.d,o:b.o*fac[i],h:b.h*fac[i],l:b.l*fac[i],c:b.c*fac[i],v:b.v/fac[i],val:b.val,rc:b.c})),adj};
}
function ema(a,n){const o=new Array(a.length).fill(NaN);const k=2/(n+1);let e=NaN;for(let i=0;i<a.length;i++){if(i===n-1){let s=0;for(let j=0;j<n;j++)s+=a[j];e=s/n}else if(i>=n)e=a[i]*k+e*(1-k);o[i]=i>=n-1?e:NaN}return o}
function rsi(c,n){const o=new Array(c.length).fill(NaN);let g=0,l=0;for(let i=1;i<c.length;i++){const d=c[i]-c[i-1];const up=Math.max(d,0),dn=Math.max(-d,0);
  if(i<=n){g+=up;l+=dn;if(i===n){g/=n;l/=n;o[i]=l===0?100:100-100/(1+g/l)}}else{g=(g*(n-1)+up)/n;l=(l*(n-1)+dn)/n;o[i]=l===0?100:100-100/(1+g/l)}}return o}
function atr(B,n){const o=new Array(B.length).fill(NaN);let a=0;for(let i=1;i<B.length;i++){const tr=Math.max(B[i].h-B[i].l,Math.abs(B[i].h-B[i-1].c),Math.abs(B[i].l-B[i-1].c));
  if(i<=n){a+=tr;if(i===n){a/=n;o[i]=a}}else{a=(a*(n-1)+tr)/n;o[i]=a}}return o}
function sma(a,n,excl){const o=new Array(a.length).fill(NaN);let s=0;const q=excl?1:0;for(let i=0;i<a.length;i++){const j=i-q;if(j>=0)s+=a[j];if(j-n>=0)s-=a[j-n];if(j>=n-1)o[i]=s/n}return o}
function indic(B,S){const c=B.map(b=>b.c);return{B,c,e1:ema(c,S.ema1),e2:ema(c,S.ema2),e3:ema(c,S.ema3),rsi:rsi(c,S.rsiLen),atr:atr(B,S.atrLen),vAvg:sma(B.map(b=>b.v),S.volDays,true),valAvg:sma(B.map(b=>b.val),S.valDays,false)}}
// DSE circuit breaker: percent by previous close slab (checked against dse.com.bd circuit-breaker page, Dec 2026)
function cbPct(p){return p<=200?10:p<=500?8.75:p<=1000?7.5:p<=2000?6.25:p<=5000?5:3.75}
const tick=x=>Math.round(x*10)/10;
function check(I,i,S,inCat){
  const{B,c}=I;const b=B[i];const R={};const warm=i>=S.ema3&&!isNaN(I.e3[i])&&!isNaN(I.vAvg[i]);
  R.price=b.rc>=S.minPrice;R.liq=I.valAvg[i]>=S.minValCr*1e7;R.cat=!S.useCat||inCat;
  R.trend=warm&&c[i]>I.e2[i]&&I.e2[i]>I.e3[i];
  let prior=-1;for(let j=Math.max(0,i-S.rsiLook);j<i;j++)if(I.rsi[j]>prior)prior=I.rsi[j];
  const near=Math.abs(c[i]-I.e1[i])/I.e1[i]*100<=S.pullPct;const rs=I.rsi[i]>=S.rsiLo&&I.rsi[i]<=S.rsiHi&&prior>S.rsiPrior;
  R.setup=warm&&(near||rs);R.setupWhy=near&&rs?'near 20 EMA + RSI reset':near?'near 20 EMA':rs?'RSI reset':'';
  R.trigger=i>0&&b.v>=S.volMult*I.vAvg[i]&&c[i]>c[i-1];
  R.base=R.price&&R.liq&&R.cat&&R.trend;R.warm=warm;R.builtin=R.base&&R.setup&&R.trigger;
  R.script=S._fn?!!S._fn(I,i):null;
  R.pass=S._fn&&S.scriptMode==='replace'?(R.price&&R.liq&&R.cat&&R.script):S._fn&&S.scriptMode==='and'?(R.builtin&&R.script):R.builtin;return R}
function plan(I,i,S,entry){
  const{B}=I;entry=entry??B[i].c;let lo=Infinity;for(let j=Math.max(0,i-S.swingDays+1);j<=i;j++)lo=Math.min(lo,B[j].l);
  const sSw=lo-0.1,sAtr=entry-S.atrMult*I.atr[i];
  let stop=S.stopMode==='swing'?sSw:S.stopMode==='atr'?sAtr:S.stopMode==='tighter'?Math.max(sSw,sAtr):Math.min(sSw,sAtr);
  if(!(stop<entry))stop=sAtr;stop=tick(stop);const risk=entry-stop;const target=tick(entry+S.targetR*risk);
  const cb=cbPct(B[i].rc);const k=B[i].c/B[i].rc; // adjusted/raw factor (1 on latest bar)
  return{entry,stop,target,risk,sSw:tick(sSw),sAtr:tick(sAtr),cb,up:tick(B[i].c*(1+cb/100)),dn:tick(B[i].c*(1-cb/100)),
    limDownR:B[i].c*cb/100/risk,daysToTarget:Math.ceil(Math.log(target/entry)/Math.log(1+cb/100)),riskPctPx:risk/entry*100,k}}
function size(p,S){const cost=S.costPct/100;const riskTk=S.capital*S.riskPct/100;const perShare=p.risk+p.entry*cost*2;
  const byRisk=Math.floor(riskTk/perShare);const byCash=Math.floor(S.capital/(p.entry*(1+cost)));const sh=Math.max(0,Math.min(byRisk,byCash));
  return{sh,byRisk,byCash,cash:sh*p.entry*(1+cost),riskTk:sh*perShare,capped:byCash<byRisk}}
function scan(DB,S,cat){
  const out=[];let last='';const adj={};
  for(const s of Object.keys(DB)){const{B,adj:a}=bars(DB[s]);if(a)adj[s]=a;if(!B.length)continue;const I=indic(B,S);const i=B.length-1;
    if(B[i].d>last)last=B[i].d;const R=check(I,i,S,cat.has(s));const P=plan(I,i,S);
    out.push({s,I,i,R,P,d:B[i].d,c:B[i].rc,chg:i?(B[i].c/B[i-1].c-1)*100:0,rsi:I.rsi[i],volX:B[i].v/I.vAvg[i],valCr:I.valAvg[i]/1e7,n:B.length})}
  for(const o of out)o.stale=o.d<last;
  return{out,last,adj};
}
function backtest(DB,S,cat,mode){ // mode 'full' or 'base'
  const cost=S.costPct/100;const T=[];let skipUp=0,skipGap=0;
  for(const s of Object.keys(DB)){const{B}=bars(DB[s]);if(B.length<S.ema3+5)continue;const I=indic(B,S);const inC=cat.has(s);
    for(let i=S.ema3;i<B.length-1;i++){const R=check(I,i,S,inC);if(!(mode==='base'?R.base:R.pass))continue;
      const j=i+1;const cb=cbPct(B[i].rc)/100;if(B[j].o>=B[i].c*(1+cb)*0.999){skipUp++;continue}
      const entry=B[j].o;const P=plan(I,i,S,entry);if(!(P.risk>0)||entry<=P.stop){skipGap++;continue}
      let ex=null,k=j,why='time';
      for(k=j;k<B.length&&k<=j+S.maxHold;k++){if(k-j<S.minHold)continue;const b=B[k];
        if(b.o<=P.stop){ex=b.o;why='stop (gap)';break}if(b.o>=P.target){ex=b.o;why='target (gap)';break}
        if(b.l<=P.stop){ex=P.stop;why='stop';break}if(b.h>=P.target){ex=P.target;why='target';break}}
      if(ex==null){k=Math.min(k-1,B.length-1);if(k<j+S.maxHold)why='open';ex=B[k].c}
      const netR=(ex*(1-cost)-entry*(1+cost))/P.risk;const pct=(ex*(1-cost)/(entry*(1+cost))-1)*100;
      T.push({s,d:B[j].d,x:B[k].d,entry,stop:P.stop,target:P.target,exit:ex,why,netR,pct,hold:k-j,setup:R.setupWhy});i=k}}
  T.sort((a,b)=>a.d<b.d?-1:1);return{T,skipUp,skipGap};
}
function stats(T){const C=T.filter(t=>t.why!=='open');const n=C.length;if(!n)return{n:0};const W=C.filter(t=>t.netR>0),L=C.filter(t=>t.netR<=0);
  const sum=a=>a.reduce((x,t)=>x+t.netR,0);let streak=0,mx=0;for(const t of C){if(t.netR<=0){streak++;mx=Math.max(mx,streak)}else streak=0}
  const gw=sum(W),gl=-sum(L);const yrs={};for(const t of C){const y=t.d.slice(0,4);(yrs[y]=yrs[y]||[]).push(t)}
  return{n,win:W.length/n*100,avgW:W.length?gw/W.length:0,avgL:L.length?-gl/L.length:0,exp:sum(C)/n,pf:gl?gw/gl:Infinity,streak:mx,hold:C.reduce((a,t)=>a+t.hold,0)/n,
    avgPct:C.reduce((a,t)=>a+t.pct,0)/n,worst:Math.min(...C.map(t=>t.netR)),stopGap:C.filter(t=>t.why==='stop (gap)').length,
    years:Object.keys(yrs).sort().map(y=>{const a=yrs[y];return{y,n:a.length,win:a.filter(t=>t.netR>0).length/a.length*100,exp:sum(a)/a.length}}),open:T.length-n}}
// ---- scripting: tiny safe expression language (no eval) ----
// Values: close open high low volume value (Tk), with optional [k] = k days ago.
// Functions: ema(n) sma(n) rsi(n) atr(n) avgvol(n) highest(n) lowest(n) change(n)  (each accepts [k] too)
// Operators: + - * / > < >= <= == != and or not ( )
const SCRIPT_FN={ema:1,sma:1,rsi:1,atr:1,avgvol:1,highest:1,lowest:1,change:1};
const SCRIPT_VAR={close:'c',open:'o',high:'h',low:'l',volume:'v',value:'val'};
function compileScript(src){
  const toks=[];const re=/\s*(>=|<=|==|!=|[A-Za-z_]+|\d+(?:\.\d+)?|[-+*/()<>\[\],])/y;let m,pos=0;src=String(src||'').trim();
  if(!src)return null;
  while(pos<src.length){re.lastIndex=pos;m=re.exec(src);if(!m){if(/^\s*$/.test(src.slice(pos)))break;throw new Error('Cannot read "'+src.slice(pos,pos+10)+'"')}toks.push(/^[A-Za-z]/.test(m[1])?m[1].toLowerCase():m[1]);pos=re.lastIndex}
  let k=0;const peek=()=>toks[k],eat=t=>{if(toks[k]!==t)throw new Error('Expected "'+t+'" near "'+(toks[k]??'end')+'"');k++};
  const off=()=>{if(peek()==='['){k++;const n=+toks[k++];if(!(n>=0))throw new Error('Bad [days ago]');eat(']');return n}return 0};
  function prim(){const t=toks[k++];if(t==null)throw new Error('Rule ends too early');
    if(/^\d/.test(t))return()=>+t;
    if(t==='(' ){const e=or();eat(')');return e}
    if(t==='-'){const e=prim();return(I,i)=>-e(I,i)}
    if(t==='not'){const e=cmp();return(I,i)=>e(I,i)?0:1}
    const w=t.toLowerCase();
    if(SCRIPT_VAR[w]){const f=SCRIPT_VAR[w];const o=off();return(I,i)=>{const j=i-o;return j<0?NaN:I.B[j][f]}}
    if(SCRIPT_FN[w]){eat('(');const n=Math.round(+toks[k++]);if(!(n>=1&&n<=500))throw new Error(w+'() needs a number of days, 1 to 500');eat(')');const o=off();
      return(I,i)=>{const a=series(I,w,n);const j=i-o;return j<0||!a?NaN:a[j]}}
    throw new Error('Unknown word "'+t+'"')}
  function mul(){let a=prim();while(peek()==='*'||peek()==='/'){const op=toks[k++],b=prim(),x=a;a=op==='*'?(I,i)=>x(I,i)*b(I,i):(I,i)=>x(I,i)/b(I,i)}return a}
  function add(){let a=mul();while(peek()==='+'||peek()==='-'){const op=toks[k++],b=mul(),x=a;a=op==='+'?(I,i)=>x(I,i)+b(I,i):(I,i)=>x(I,i)-b(I,i)}return a}
  function cmp(){let a=add();const op=peek();if(['>','<','>=','<=','==','!='].includes(op)){k++;const b=add(),x=a;
    const F={'>':(p,q)=>p>q,'<':(p,q)=>p<q,'>=':(p,q)=>p>=q,'<=':(p,q)=>p<=q,'==':(p,q)=>Math.abs(p-q)<1e-9,'!=':(p,q)=>Math.abs(p-q)>=1e-9}[op];a=(I,i)=>F(x(I,i),b(I,i))?1:0}return a}
  function and(){let a=cmp();while(peek()==='and'){k++;const b=cmp(),x=a;a=(I,i)=>x(I,i)&&b(I,i)?1:0}return a}
  function or(){let a=and();while(peek()==='or'){k++;const b=and(),x=a;a=(I,i)=>x(I,i)||b(I,i)?1:0}return a}
  const e=or();if(k<toks.length)throw new Error('Unexpected "'+toks[k]+'"');return(I,i)=>{const v=e(I,i);return isFinite(v)&&v!==0}}
function series(I,w,n){const key=w+n;I.cache=I.cache||{};if(I.cache[key])return I.cache[key];const c=I.c,B=I.B;let a;
  if(w==='ema')a=ema(c,n);else if(w==='sma')a=sma(c,n,false);else if(w==='rsi')a=rsi(c,n);else if(w==='atr')a=atr(B,n);else if(w==='avgvol')a=sma(B.map(b=>b.v),n,false);
  else if(w==='highest'||w==='lowest'){a=new Array(B.length).fill(NaN);for(let i=n-1;i<B.length;i++){let x=w==='highest'?-Infinity:Infinity;for(let j=i-n+1;j<=i;j++)x=w==='highest'?Math.max(x,B[j].h):Math.min(x,B[j].l);a[i]=x}}
  else if(w==='change'){a=c.map((v,i)=>i>=n?(v/c[i-n]-1)*100:NaN)}
  I.cache[key]=a;return a}
// add N trading days (DSE trades Sunday to Thursday; public holidays are not known here)
function addTradingDays(d,n){const t=new Date(d+'T00:00:00');let k=0;while(k<n){t.setDate(t.getDate()+1);const w=t.getDay();if(w!==5&&w!==6)k++}
  return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0')}
if(typeof module!=='undefined')module.exports={DEF,parseText,mergeRows,bars,scan,backtest,stats,plan,size,cbPct,normDate,compileScript,addTradingDays};
