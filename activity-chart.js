/* Shared, read-only activity chart foundation. Durations are milliseconds. */
(function(root){
  'use strict';
  const H=3600000, D='堕落';
  const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  function periodKey(key,period){
    if(!['day','week','month'].includes(period))throw new RangeError('Invalid period');
    const d=new Date(key+'T00:00:00');
    if(!Number.isFinite(+d)||dateKey(d)!==key)throw new RangeError('Invalid date');
    if(period==='week')d.setDate(d.getDate()-(d.getDay()+6)%7);
    if(period==='month')d.setDate(1);
    return dateKey(d);
  }
  function aggregate(days,period='day',mode='productive'){
    if(!['productive','daraku'].includes(mode))throw new RangeError('Invalid mode');
    const groups=new Map(),seen=new Set();
    for(const day of days){
      if(!day||day.totals==null)continue; // unavailable is not zero
      if(seen.has(day.key))throw new Error('Duplicate day');
      seen.add(day.key);
      const key=periodKey(day.key,period);
      if(!groups.has(key))groups.set(key,{key,totals:Object.create(null),total:0,knownDays:0});
      const g=groups.get(key);g.knownDays++;
      for(const [id,n] of Object.entries(day.totals)){
        if((id===D)!==(mode==='daraku')||!Number.isFinite(n)||n<=0)continue;
        g.totals[id]=(g.totals[id]||0)+n;g.total+=n;
      }
    }
    return [...groups.values()].sort((a,b)=>a.key.localeCompare(b.key));
  }
  function dayWindow(items,end,count=7){
    const byKey=new Map(items.map(x=>[x.key,x])),d=new Date(end+'T12:00:00');
    d.setDate(d.getDate()-count+1);const out=[];
    for(let i=0;i<count;i++,d.setDate(d.getDate()+1)){const key=dateKey(d);out.push(byKey.get(key)||{key,total:0,totals:{},missing:true});}return out;
  }
  function axis(items){
    const max=items.reduce((m,x)=>Math.max(m,x.total),0)/H;
    const raw=Math.max(1,max/4),power=10**Math.floor(Math.log10(raw));
    const step=[1,2,2.5,5,10].map(n=>n*power).find(n=>n>=raw);
    return {step:step*H,max:Math.max(1,Math.ceil(max/step))*step*H};
  }
  function color(total,key,period,mode='productive'){
    if(mode==='daraku')return '#ff5656';
    const d=new Date(key+'T00:00:00'), divisor=period==='week'?7:period==='month'?new Date(d.getFullYear(),d.getMonth()+1,0).getDate():1;
    if(total>16*H*divisor)return '#ff5656';
    const h=total/H/divisor;return ['#c0c7d2','#d4a72c','#34d399','#67d8fa','#b084f5','#ffe780'][[3,5,8,10,12].filter(x=>h>=x).length];
  }
  function best(days){return ['day','week','month'].flatMap(period=>{const items=aggregate(days,period);const top=items.reduce((a,b)=>!a||b.total>a.total?b:a,null);return top?[{...top,period}]:[];});}
  function render(root,items,{colors={},names={},format=n=>`${(n/H).toFixed(1)}h`,onSelect,period='day',mode='productive',legend=false}={}){
    const doc=root.ownerDocument,make=(tag,txt)=>{const e=doc.createElement(tag);if(txt!=null)e.textContent=txt;return e;};
    root.replaceChildren();if(!items.length){root.append(make('p','活動記録はまだありません'));return;}
    const compact=period==='day',highest=period==='best',scale=axis(items),wrap=make('div');wrap.style.cssText='display:flex;gap:8px;overflow-x:auto;align-items:flex-end;width:100%;padding:4px 0';
    if(compact)wrap.style.cssText='display:grid;grid-template-columns:auto repeat(7,minmax(0,1fr));gap:2px;align-items:end;width:100%;overflow:hidden';
    if(!highest){const ticks=make('div');ticks.style.cssText=`height:160px;display:flex;flex-direction:column;justify-content:space-between;flex:none;font-size:10px;margin-bottom:${compact?43:27}px`;for(let n=scale.max;n>=0;n-=scale.step)ticks.append(make('span',`${n/H}h`));wrap.append(ticks);}
    for(const item of items){const col=make('div');col.style.cssText='display:flex;flex-direction:column;align-items:center;gap:4px;min-width:65px;flex:1';if(compact)col.style.minWidth='0';const label=make('span',item.missing?'—':compact?`${Math.floor(item.total/H)}h${String(Math.floor(item.total/60000)%60).padStart(2,'0')}`:format(item.total));label.style.cssText='font-size:11px;font-weight:bold;white-space:nowrap';if(compact){label.style.fontSize='clamp(8px,2.4vw,11px)';label.title=item.missing?'未同期・記録なし':format(item.total);}label.style.color=color(item.total,item.key,item.period||period,mode);col.append(label);
      const track=make('div');track.style.cssText='height:160px;width:32px;display:flex;flex-direction:column-reverse;justify-content:flex-start';
      if(compact)track.style.width='65%';for(const [id,n] of Object.entries(item.totals)){const part=make(onSelect?'button':'div');if(onSelect)part.type='button';part.style.cssText=`flex:none;width:100%;min-height:0;padding:0;border:0;border-radius:0;height:${n/(highest?item.total:scale.max)*160}px`;const c=id===D?'#ff5656':colors[id];part.style.backgroundColor=/^#[0-9a-f]{6}$/i.test(c||'')?c:'#64748b';part.setAttribute('aria-label',`${names[id]||id}: ${format(n)}`);if(onSelect)part.onclick=()=>onSelect(item,id,n);track.append(part);}
      const date=make('span',(highest?({day:'日別',week:'週間',month:'月間'}[item.period]+' '):'')+item.key.slice(compact?5:2).replaceAll('-','/'));date.style.cssText='font-size:10px;white-space:nowrap;height:23px';if(compact){const w=new Date(item.key+'T12:00:00').getDay();date.style.cssText+=';height:39px;display:flex;flex-direction:column;align-items:center';const weekday=make('span','日月火水木金土'[w]);if(w===0)weekday.style.color='#ff7777';if(w===6)weekday.style.color='#67b5ff';date.append(weekday);}col.append(track,date);wrap.append(col);
    }root.append(wrap);
    if(legend){const row=make('div');row.style.cssText='display:flex;flex-wrap:wrap;justify-content:center;gap:6px 12px;margin:8px 0';const ids=new Set(items.flatMap(item=>Object.keys(item.totals)));for(const id of ids){const entry=make('span');entry.style.cssText='display:inline-flex;align-items:center;gap:5px;font-size:11px';const swatch=make('span');const c=id===D?'#ff5656':colors[id];swatch.style.cssText='width:10px;height:10px;border-radius:2px;flex:none';swatch.style.backgroundColor=/^#[0-9a-f]{6}$/i.test(c||'')?c:'#64748b';entry.append(swatch,make('span',names[id]||id));row.append(entry);}root.append(row);}

  }
  const api=Object.freeze({periodKey,aggregate,axis,render,color,best,dayWindow});
  if(typeof module==='object'&&module.exports)module.exports=api;else root.DarakuActivityChart=api;
})(globalThis);
