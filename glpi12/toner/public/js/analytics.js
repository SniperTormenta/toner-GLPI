(() => {
 'use strict';
 const cfg=JSON.parse(document.getElementById('toner-config').textContent);
 let state=cfg.state,data=null,generation=0,timer;
 const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const active=o=>o&&Number(o.archived)===0;
 const modelActive=m=>active(m)&&active(state.brands.find(b=>Number(b.id)===Number(m.brand_id)));
 const date=s=>s.slice(8,10)+'.'+s.slice(5,7);
 const storageKey=`toner:analytics:${cfg.user}:${cfg.entity}`;
 const panel=$('#analytics-content'),toggle=$('#analytics-toggle');
 try{panel.hidden=localStorage.getItem(storageKey)==='hidden';}catch{}
 function toggleLabel(){toggle.textContent=panel.hidden?'Показать статистику ↓':'Скрыть статистику ↑';toggle.setAttribute('aria-expanded',String(!panel.hidden));}
 toggleLabel();
 toggle.onclick=()=>{panel.hidden=!panel.hidden;toggleLabel();try{localStorage.setItem(storageKey,panel.hidden?'hidden':'open');}catch{}if(!panel.hidden)load();};
 function empty(text){return `<div class="analytics-empty">${esc(text)}</div>`;}
 function legend(){return '<div class="analytics-legend"><span><i class="analytics-cartridge"></i>Картриджи</span><span><i class="analytics-drum"></i>Барабаны</span></div>';}
 function current(){
  const models=state.models.filter(modelActive),sites=[...state.sites].filter(active).sort((a,b)=>Number(a.position)-Number(b.position)||Number(a.id)-Number(b.id));
  const bySite=new Map(sites.map(s=>[Number(s.id),{...s,cartridge:0,drum:0}]));
  const byModel=new Map(models.map(m=>[Number(m.id),{...m,total:0}]));
  let cartridges=0,drums=0;
  state.balances.forEach(b=>{const s=bySite.get(Number(b.site_id)),m=byModel.get(Number(b.model_id));if(!s||!m)return;const n=Number(b.quantity);if(b.kind==='cartridge'){cartridges+=n;s.cartridge+=n;m.total+=n;}else{drums+=n;s.drum+=n;}});
  $('#stats').innerHTML=[['Картриджей на складе',cartridges],['Барабанов на складе',drums],['Выдано за 30 дней',data?.totals.issue??'—'],['Активных моделей',models.length]].map(([title,value])=>`<div class="toner-stat"><span>${title}</span><b>${value}</b></div>`).join('');
  const max=Math.max(1,...Array.from(bySite.values(),s=>s.cartridge+s.drum));
  $('#analytics-sites').innerHTML=sites.length?legend()+Array.from(bySite.values(),s=>`<div class="analytics-site"><div class="analytics-bar-label"><strong>${esc(s.name)}</strong><span>${s.cartridge} / ${s.drum} шт.</span></div><div class="analytics-track" role="img" aria-label="${esc(s.name)}: картриджей ${s.cartridge}, барабанов ${s.drum}"><span class="analytics-cartridge" style="width:${s.cartridge/max*100}%"></span><span class="analytics-drum" style="width:${s.drum/max*100}%"></span></div></div>`).join(''):empty('Добавьте площадки в справочниках — здесь появятся корпуса и их остатки.');
  const monitored=sites.length?Array.from(byModel.values()).filter(m=>m.cartridge_refs.length):[];
  const zero=monitored.filter(m=>m.total===0),low=monitored.filter(m=>m.total>0&&m.total<6);
  const attention=[...zero,...low].sort((a,b)=>a.total-b.total||a.name.localeCompare(b.name,'ru'));
  $('#analytics-attention').innerHTML=!monitored.length?empty('Пока нет моделей с картриджами и активных площадок.'):`<div class="analytics-alert-counts"><span><b>${zero.length}</b> моделей без запаса</span><span><b>${low.length}</b> моделей с остатком 1–5</span></div>${attention.length?`<div class="analytics-attention-list">${attention.slice(0,5).map(m=>`<button type="button" class="analytics-model" data-analytics-model="${m.id}"><span>${esc(m.name)}</span><b class="${m.total===0?'empty-stock':'low-stock'}">${m.total} шт.</b></button>`).join('')}</div>${attention.length>5?`<small>Показаны 5 из ${attention.length} моделей с низким запасом.</small>`:''}`:empty('По всем моделям запас картриджей — не менее 6 штук.')}`;
  document.querySelectorAll('[data-analytics-model]').forEach(button=>button.onclick=()=>{
   const m=state.models.find(m=>Number(m.id)===Number(button.dataset.analyticsModel));if(!m)return;
   $('#search').value=m.name;$('#brand-filter').value='';$('#availability').value='all';$('#archive-filter').value='active';$('#search').dispatchEvent(new Event('input'));document.querySelector('[data-tab="stock"]').click();$('#stock-view').scrollIntoView({behavior:'smooth',block:'start'});
  });
 }
 function movement(){
  if(!data)return;
  $('#analytics-dates').textContent=`${date(data.from)}–${date(data.to)} · количество, шт.`;
  const series=[['receipt','Пополнено'],['issue','Выдано'],['writeoff','Списано']];
  const summary=`<div class="analytics-flow-totals">${series.map(([key,label])=>`<span class="flow-${key}">${label}<b>${data.totals[key]}</b></span>`).join('')}</div>`;
  const days=Object.entries(data.daily),bins=[];
  for(let i=0;i<days.length;i+=5){const slice=days.slice(i,i+5),bin={from:slice[0][0],to:slice.at(-1)[0],receipt:0,issue:0,writeoff:0};slice.forEach(([,v])=>series.forEach(([key])=>bin[key]+=v[key]));bins.push(bin);}
  const max=Math.max(1,...bins.flatMap(b=>series.map(([key])=>b[key])));
  const hasMovement=Object.values(data.totals).some(n=>n>0);
  $('#analytics-movement').innerHTML=summary+(hasMovement?`<div class="analytics-columns" aria-label="Движение за 30 дней, интервалы по пять дней">${bins.map(b=>`<div class="analytics-column-group"><div class="analytics-column-bars">${series.map(([key,label])=>`<div class="analytics-column flow-${key}" style="height:${b[key]/max*100}%" role="img" aria-label="${date(b.from)}–${date(b.to)}: ${label} ${b[key]}" title="${date(b.from)}–${date(b.to)}: ${label} ${b[key]} шт."><span>${b[key]||''}</span></div>`).join('')}</div><small>${date(b.from)}<br>${date(b.to)}</small></div>`).join('')}</div>`:empty('За последние 30 дней операций не было. Новые пополнения, выдачи и списания появятся здесь.'));
  const sites=data.sites.filter(s=>s.issue>0).sort((a,b)=>b.issue-a.issue),issueMax=Math.max(1,...sites.map(s=>s.issue));
  $('#analytics-issues').innerHTML=sites.length?sites.map(s=>`<div class="analytics-site"><div class="analytics-bar-label"><strong>${esc(s.name)}${s.archived?' · архив':''}</strong><span>${s.issue} шт.</span></div><div class="analytics-track" role="img" aria-label="${esc(s.name)}: выдано ${s.issue}"><span class="analytics-cartridge" style="width:${s.issue/issueMax*100}%"></span></div></div>`).join(''):empty('Выдач за этот период пока нет.');
 }
 async function load(){
  if(panel.hidden)return;
  const request=++generation;
  try{
   const response=await fetch(cfg.api+'?action=analytics&entity='+encodeURIComponent(cfg.entity),{credentials:'same-origin'});
   const result=await response.json();if(request!==generation)return;
   if(!response.ok||result.errors)throw new Error(result.errors?.form||'Не удалось загрузить статистику.');
   data=result;current();movement();
  }catch(e){if(request!==generation)return;data=null;current();$('#analytics-dates').textContent='Данные движения временно недоступны';$('#analytics-movement').innerHTML='<p class="analytics-empty">Не удалось загрузить статистику. <button type="button" id="analytics-retry">Повторить</button></p>';$('#analytics-retry').onclick=load;$('#analytics-issues').innerHTML=empty('Нет связи с сервером.');}
 }
 document.addEventListener('toner:state',e=>{state=e.detail;current();clearTimeout(timer);timer=setTimeout(load,150);});
 current();load();
})();
