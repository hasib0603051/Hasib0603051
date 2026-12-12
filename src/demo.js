// Demo data generator: made-up prices, clearly labelled as such in the page
function demoDB(){
  let seed=7;const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const DB={};const days=[];const d=new Date();d.setDate(d.getDate()-1);
  while(days.length<520){const w=d.getDay();if(w!==5&&w!==6)days.unshift(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'));d.setDate(d.getDate()-1)}
  const spec=[['DEMOBANK',35,.0009],['DEMOPHARMA',180,.0012],['DEMOCEMENT',95,.0004],['DEMOTEX',14,.0002],['DEMOPOWER',62,-.0006],['DEMOFOOD',240,.0010],['DEMOTEL',310,.0007],['DEMOINS',48,.0011],['DEMOJUTE',820,-.0002],['DEMOFUEL',120,.0008],['DEMOSTEEL',28,.0013],['DEMOIT',55,.0005]];
  for(const[s,p0,dr]of spec){let p=p0;const A=DB[s]={};const baseV=3e7/p0*(0.5+rnd());
    days.forEach((dt,i)=>{const sh=(rnd()-.5)*.04+dr+Math.sin(i/40)*.003;const o=p*(1+(rnd()-.5)*.01);p=Math.max(1,p*(1+sh));
      const h=Math.max(o,p)*(1+rnd()*.012),l=Math.min(o,p)*(1-rnd()*.012);let v=Math.round(baseV*(0.5+rnd()*1.2)*(sh>0.012?2.2:1));
      const r=x=>Math.round(x*10)/10;A[dt]=[r(o),r(h),r(l),r(p),v,null,null]});
    if(s==='DEMOBANK'||s==='DEMOSTEEL'){const k=days[days.length-1],pk=A[days[days.length-2]];const c=Math.round(pk[3]*1.014*10)/10;A[k]=[pk[3],Math.round(c*1.005*10)/10,Math.round(pk[3]*.995*10)/10,c,Math.round(baseV*2.8),null,null]}}
  return DB;
}
if(typeof module!=='undefined')module.exports={demoDB};
