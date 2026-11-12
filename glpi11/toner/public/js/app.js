/* GLPI Toner: no external runtime or CDN dependencies. */
(() => {
 'use strict';
 const cfg=JSON.parse(document.getElementById('toner-config').textContent);
 let state=cfg.state, tab='stock', historyPage=1, historyPages=1, historyGeneration=0;
 const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={receipt:'Пополнение',issue:'Выдача',writeoff:'Списание',initial:'Начальный остаток',models:'Модели',brands:'Производители',sites:'Площадки',cartridge:'Картридж',drum:'Барабан'};
 const active=o=>Number(o.archived)===0, find=(type,id)=>state[type].find(o=>Number(o.id)===Number(id)), sorted=list=>[...list].sort((a,b)=>Number(a.position)-Number(b.position)||Number(a.id)-Number(b.id));
 const modelActive=m=>active(m)&&active(find('brands',m.brand_id)||{archived:1});
 const brandColor=b=>/^#[0-9a-f]{6}$/i.test(b?.color||'')?b.color:'#ddd9c4';
 const brandInk=b=>{const c=brandColor(b);return (parseInt(c.slice(1,3),16)*299+parseInt(c.slice(3,5),16)*587+parseInt(c.slice(5,7),16)*114)/1000<140?'#fff':'#000';};
 const jsonData=v=>esc(JSON.stringify(v));
 const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 function notice(text,error=false){$('#notice').innerHTML=`<div class="toner-notice ${error?'error':''}">${esc(text)}</div>`;}
 async function api(input,query='') {
  const url=cfg.api+(query||'?')+(query?'&':'')+'entity='+encodeURIComponent(cfg.entity);
  const response=await fetch(url,input?{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest','X-Glpi-Csrf-Token':cfg.csrf},body:JSON.stringify({...input,entity:cfg.entity,token:cfg.token})}:{credentials:'same-origin'});
  let result;try{result=await response.json();}catch{throw {errors:{form:'Сессия истекла или сервер недоступен. Обновите страницу.'}};}
  if(!response.ok||result.errors)throw result;
  if(result.state){state=result.state;render();document.dispatchEvent(new CustomEvent('toner:state',{detail:state}));}
  return result;
 }
 function balance(mid,sid,kind){return state.balances.find(b=>Number(b.model_id)===Number(mid)&&Number(b.site_id)===Number(sid)&&b.kind===kind);}
 function render(){
  const archive=$('#archive-filter').value==='archived';
  const sites=sorted(state.sites.filter(s=>archive||active(s))), models=sorted(state.models.filter(m=>archive?!modelActive(m):modelActive(m)));
  const brandValue=$('#brand-filter').value;
  $('#brand-filter').innerHTML='<option value="">Все производители</option>'+sorted(state.brands).map(b=>`<option value="${b.id}">${esc(b.name)}${active(b)?'':' · архив'}</option>`).join('');
  $('#brand-filter').value=brandValue;
  const q=$('#search').value.trim().toLocaleLowerCase(), brand=$('#brand-filter').value, avail=$('#availability').value;
  const visible=models.filter(m=>{
   if(brand&&Number(m.brand_id)!==Number(brand))return false;
   if(q&&!`${m.name} ${m.cartridge_refs.join(' ')} ${m.drum_refs.join(' ')}`.toLocaleLowerCase().includes(q))return false;
   const counts=state.balances.filter(b=>Number(b.model_id)===Number(m.id)&&sites.some(s=>Number(s.id)===Number(b.site_id))).map(b=>Number(b.quantity));
   return avail==='all'||(avail==='positive'&&counts.some(n=>n>0))||(avail==='zero'&&counts.every(n=>n===0))||(avail==='low'&&counts.some(n=>n>0&&n<6));
  });
  const totals={cartridge:0,drum:0};
  state.balances.forEach(b=>{if(modelActive(find('models',b.model_id)||{archived:1})&&active(find('sites',b.site_id)||{archived:1}))totals[b.kind]+=Number(b.quantity);});
  $('#stats').innerHTML=`<div class="toner-stat"><span>Картриджей на складе</span><b>${totals.cartridge}</b></div><div class="toner-stat"><span>Барабанов на складе</span><b>${totals.drum}</b></div><div class="toner-stat"><span>Активных моделей</span><b>${state.models.filter(modelActive).length}</b></div>`;
  if(!state.models.length){$('#stock-table').innerHTML=`<div class="toner-empty">Каталог пока пуст.<br>${cfg.editable?'<button data-new-model class="primary">Добавить модель</button>':''} ${cfg.canImport?'<button id="initial-import">Загрузить каталог и остатки из Excel</button>':''}</div>`;}
  else {
   let body='', group=null;
   const ordered=[...visible].sort((a,b)=>{const ba=find('brands',a.brand_id),bb=find('brands',b.brand_id);return Number(ba?.position)-Number(bb?.position)||Number(a.brand_id)-Number(b.brand_id)||Number(a.position)-Number(b.position)||Number(a.id)-Number(b.id);});
   ordered.forEach((m,i)=>{
    const manufacturer=find('brands',m.brand_id), fill=brandColor(manufacturer), ink=brandInk(manufacturer);
    if(group!==m.brand_id){group=m.brand_id;body+=`<tr class="brand-row" style="--sheet-fill:${fill};--sheet-ink:${ink}"><td colspan="${5+sites.length*2}">${esc(manufacturer?.name||'Без производителя')}</td></tr>`;}
    body+=`<tr style="--sheet-fill:${fill};--sheet-ink:${ink}"><td class="number-cell">${i+1}</td><td class="model-cell">${esc(m.name)}${!modelActive(m)?'<small> · архив</small>':''}</td><td class="refs-cell">${esc(m.cartridge_refs.join(', ')||'—')}</td>`;
    ['cartridge','drum'].forEach(kind=>{
     if(kind==='drum')body+=`<td class="refs-cell">${esc(m.drum_refs.join(', ')||'—')}</td>`;
     sites.forEach(s=>{const b=balance(m.id,s.id,kind),n=Number(b?.quantity||0),cls=n===0?'zero':n<6?'low':'good';body+=`<td class="qty-cell ${cls}">${cfg.editable&&modelActive(m)&&active(s)&&b?`<button class="qty" data-balance="${b.id}" aria-label="${esc(m.name+' / '+labels[kind]+' / '+s.name+': '+n)}">${n}</button>`:`<span class="qty">${n}</span>`}</td>`;});
    });
    body+=`<td class="action-cell">${cfg.editable?`<details class="toner-row-menu"><summary aria-label="Действия с моделью">⋮</summary><div class="sheet-row-actions"><button data-edit-model="${m.id}">Изменить</button><button data-toggle-model="${m.id}">${active(m)?'В архив':'Восстановить'}</button></div></details>`:''}</td></tr>`;
   });
   const headings=sites.map(s=>`<th>${esc(s.name)}${active(s)?'':' · архив'}</th>`).join('');
   let totalRow='';
   if(ordered.length){
    totalRow='<tr class="sheet-total"><td colspan="3">Общее кол-во</td>';
    ['cartridge','drum'].forEach(kind=>{if(kind==='drum')totalRow+='<td></td>';sites.forEach(s=>{const total=ordered.reduce((sum,m)=>sum+Number(balance(m.id,s.id,kind)?.quantity||0),0);totalRow+=`<td>${total}</td>`;});});totalRow+='<td></td></tr>';
   }
   const siteCols=sites.map(()=>'<col class="sheet-quantity-col">').join('');
   $('#stock-table').innerHTML=`<table class="toner-table sheet-table"><colgroup><col style="width:28px"><col style="width:21%"><col style="width:27%">${siteCols}<col style="width:10%">${siteCols}<col style="width:32px"></colgroup><thead><tr><th class="number-cell">№</th><th class="model-cell">МФУ</th><th>Совместимые картриджи</th>${headings}<th>Барабан</th>${headings}<th class="action-cell" aria-label="Действия">⋮</th></tr></thead><tbody>${body||`<tr><td colspan="${5+sites.length*2}" class="toner-empty">Нет подходящих моделей</td></tr>`}${totalRow}</tbody></table>`;
  }
  document.querySelectorAll('[data-balance]').forEach(b=>b.onclick=()=>openOperation('issue',state.balances.find(v=>Number(v.id)===Number(b.dataset.balance))));
  document.querySelectorAll('[data-edit-model]').forEach(b=>b.onclick=()=>editObject('models',find('models',b.dataset.editModel)));
  document.querySelectorAll('[data-toggle-model]').forEach(b=>b.onclick=()=>toggleObject('models',find('models',b.dataset.toggleModel)));
  document.querySelectorAll('[data-new-model]').forEach(b=>b.onclick=()=>editObject('models'));
  if($('#initial-import'))$('#initial-import').onclick=async()=>{
   if(!confirm('Загрузить 50 моделей и начальные остатки из Excel в текущую организацию?'))return;
   $('#initial-import').disabled=true;try{await api({action:'import'});notice('Каталог и остатки загружены.');}catch(e){notice(e.errors?.form||'Ошибка импорта.',true);if($('#initial-import'))$('#initial-import').disabled=false;}
  };
 }
 const dialog=$('#toner-dialog');let previousFocus=null;
 function openDialog(title,html){previousFocus=document.activeElement;$('#dialog-title').textContent=title;$('#dialog-content').innerHTML=html;if(!dialog.open)dialog.showModal();}
 function closeDialog(){if(dialog.dataset.saving==='true')return;dialog.close();previousFocus?.focus();}
 dialog.addEventListener('cancel',e=>{if(dialog.dataset.saving==='true')e.preventDefault();});
 $('#close-dialog').onclick=closeDialog;
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog();}});
 function errors(form,fields={}){
  form.querySelectorAll('.toner-field-error').forEach(n=>n.remove());form.querySelectorAll('[aria-invalid]').forEach(n=>n.removeAttribute('aria-invalid'));
  Object.entries(fields).forEach(([field,text])=>{const n=document.createElement('div');n.className='toner-field-error';n.setAttribute('role','alert');n.textContent=text;const target=form.querySelector(`[data-field="${field}"]`);if(target){target.append(n);target.querySelector('input,select,textarea')?.setAttribute('aria-invalid','true');}else form.prepend(n);});
  form.querySelector('[aria-invalid="true"]')?.focus();
 }
 function field(name,title,control,full=false){return `<label data-field="${name}" class="${full?'toner-full':''}">${title}${control}</label>`;}
 function footer(text){return `<div class="toner-form-footer"><button type="button" data-cancel>Отмена</button><button class="primary" type="submit">${text}</button></div>`;}
 function wireForm(form,submit){
  form.querySelector('[data-cancel]').onclick=closeDialog;
  let busy=false;form.onsubmit=async e=>{e.preventDefault();if(busy)return;errors(form);busy=true;const button=form.querySelector('[type="submit"]');button.disabled=true;try{await submit();}catch(error){errors(form,error.errors||{form:'Сервер недоступен. Попробуйте еще раз.'});}finally{busy=false;button.disabled=false;}};
 }
 // Accessible searchable combobox with a scrollable list and keyboard navigation.
 function combobox(host,options,selected,onChange){
  const listId='toner-options-'+requestId();let value=selected?String(selected):'',matches=[],index=-1,opened=false;
  host.innerHTML=`<div class="toner-combo"><div class="toner-combo-input"><input role="combobox" aria-label="Модель МФУ" aria-autocomplete="list" aria-expanded="false" aria-controls="${listId}" autocomplete="off" placeholder="Введите модель или артикул"><button type="button" aria-label="Открыть список моделей" tabindex="-1">⌄</button></div><div class="toner-combo-list" role="listbox" id="${listId}" hidden></div></div>`;
  const input=host.querySelector('input'),list=host.querySelector('[role="listbox"]');
  const picked=()=>options.find(o=>String(o.id)===value);
  input.value=picked()?.name||'';
  function close(){opened=false;list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
  function choose(i){if(!matches[i])return;value=String(matches[i].id);input.value=matches[i].name;close();onChange(value);input.focus();}
  function highlight(){list.querySelectorAll('[role="option"]').forEach((n,i)=>{n.classList.toggle('active',i===index);n.setAttribute('aria-selected',String(i===index));});if(index>=0){const n=list.children[index];input.setAttribute('aria-activedescendant',n.id);n.scrollIntoView({block:'nearest'});}}
  function show(all=false){const q=all?'':input.value.toLocaleLowerCase();matches=options.filter(o=>`${o.name} ${o.cartridge_refs.join(' ')} ${o.drum_refs.join(' ')}`.toLocaleLowerCase().includes(q));index=matches.length?0:-1;list.innerHTML=matches.map((o,i)=>`<div class="toner-combo-option" role="option" id="${listId}-${i}" data-index="${i}">${esc(o.name)}<small>${esc([...o.cartridge_refs,...o.drum_refs].join(', '))}</small></div>`).join('')||'<div class="toner-combo-option">Ничего не найдено</div>';list.hidden=false;opened=true;input.setAttribute('aria-expanded','true');list.querySelectorAll('[data-index]').forEach(n=>n.onmousedown=e=>{e.preventDefault();choose(Number(n.dataset.index));});highlight();}
  input.oninput=()=>{value='';onChange('');show();};input.onfocus=()=>show(Boolean(picked()));
  input.onblur=()=>setTimeout(()=>{if(!host.contains(document.activeElement)){close();input.value=picked()?.name||'';}},100);
  input.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(!opened)show(true);else index=Math.max(0,Math.min(matches.length-1,index+(e.key==='ArrowDown'?1:-1)));highlight();}else if(e.key==='Enter'&&opened){e.preventDefault();choose(index);}else if(e.key==='Escape'&&opened){e.preventDefault();e.stopPropagation();close();input.value=picked()?.name||'';}else if(e.key==='Tab')close();};
  host.querySelector('button').onclick=()=>{input.focus();show(true);};
  return {value:()=>value};
 }
 function openOperation(operation='receipt',selected=null){
  const models=sorted(state.models.filter(modelActive)),sites=sorted(state.sites.filter(active));
  if(!models.length||!sites.length){notice('Добавьте активную модель и площадку в справочниках.',true);return;}
  openDialog(labels[operation],`<form id="operation-form"><div class="toner-form-grid">${field('operation','Операция',`<select name="operation">${['receipt','issue','writeoff'].map(op=>`<option value="${op}" ${op===operation?'selected':''}>${labels[op]}</option>`).join('')}</select>`)}${field('kind','Вид расходника','<select name="kind"><option value="cartridge">Картридж</option><option value="drum">Барабан</option></select>')}${field('model_id','Модель МФУ','<div id="model-combobox"></div>',true)}${field('site_id','Площадка',`<select name="site_id">${sites.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>`)}${field('quantity','Количество','<input name="quantity" type="number" min="1" max="100000" step="1" value="1" required>')}<div class="toner-preview toner-full" id="balance-preview" aria-live="polite"></div>${field('recipient','Получатель / подразделение','<input name="recipient" maxlength="255" placeholder="Обязательно для выдачи">',true)}${field('comment','Комментарий / причина','<textarea name="comment" maxlength="1000" placeholder="Обязательно для списания"></textarea>',true)}</div>${footer('Сохранить операцию')}</form>`);
  const form=$('#operation-form');let chosen=selected?.model_id||'';
  if(selected){form.elements.kind.value=selected.kind;form.elements.site_id.value=selected.site_id;}
  const combo=combobox($('#model-combobox'),models,chosen,v=>{chosen=v;preview();});
  function preview(){const b=balance(chosen,form.elements.site_id.value,form.elements.kind.value);const qty=Number(form.elements.quantity.value),op=form.elements.operation.value;form.elements.recipient.required=op==='issue';form.elements.comment.required=op==='writeoff';$('#dialog-title').textContent=labels[op];$('#balance-preview').textContent=b?`Сейчас: ${b.quantity} шт. → После операции: ${Number(b.quantity)+(op==='receipt'?qty:-qty)} шт.`:'Выберите модель из списка';}
  form.addEventListener('input',preview);form.addEventListener('change',preview);preview();
  const request=requestId();
  wireForm(form,async()=>{
   chosen=combo.value();if(!chosen)throw {errors:{model_id:'Выберите модель из списка.'}};
   const b=balance(chosen,form.elements.site_id.value,form.elements.kind.value);if(!b)throw {errors:{form:'Позиция не найдена. Обновите страницу.'}};
   await api({action:'move',stock_id:b.id,operation:form.elements.operation.value,quantity:form.elements.quantity.value,recipient:form.elements.recipient.value,comment:form.elements.comment.value,request_id:request});
   closeDialog();notice('Операция сохранена. Остатки обновлены.');if(tab!=='stock')loadHistory();
  });
 }
 function tagEditor(host,initial){
  let tags=[...initial];host.innerHTML='<div class="toner-tags"></div><div class="toner-tag-entry"><input placeholder="Введите артикул и нажмите Enter" maxlength="255" aria-label="Новый артикул"><button type="button">Добавить</button></div>';
  const input=host.querySelector('input');function draw(){host.querySelector('.toner-tags').innerHTML=tags.map((t,i)=>`<span class="toner-tag">${esc(t)}<button type="button" data-remove="${i}" aria-label="Убрать ${esc(t)}">×</button></span>`).join('');host.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{tags.splice(Number(b.dataset.remove),1);draw();});}
  function add(){const t=input.value.trim();if(t&&!tags.includes(t))tags.push(t);input.value='';draw();input.focus();}
  host.querySelector('.toner-tag-entry button').onclick=add;input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add();}};draw();return ()=>{const t=input.value.trim();return t&&!tags.includes(t)?[...tags,t]:tags;};
 }
 function editObject(type,object=null){
  const model=type==='models';const brands=sorted(state.brands.filter(active));
  if(model&&!brands.length){notice('Сначала добавьте производителя в справочниках.',true);catalog('brands');return;}
  const title=object?'Редактировать: '+object.name:({models:'Новая модель',brands:'Новый производитель',sites:'Новая площадка'}[type]);
  openDialog(title,`<form id="catalog-form"><div class="toner-form-grid">${field('name',model?'Модель или группа моделей':'Название',`<textarea name="name" maxlength="${model?1000:255}" required>${esc(object?.name||'')}</textarea>`,true)}${model?field('brand_id','Производитель',`<select name="brand_id">${brands.map(b=>`<option value="${b.id}" ${Number(b.id)===Number(object?.brand_id)?'selected':''}>${esc(b.name)}</option>`).join('')}</select>`):''}${field('position','Порядок отображения',`<input name="position" type="number" min="-100000" max="100000" step="1" value="${Number(object?.position||0)}" required>`)}${model?field('cartridge_refs','Совместимые картриджи','<div id="cartridge-tags"></div>',true)+field('drum_refs','Совместимые барабаны','<div id="drum-tags"></div>',true):''}</div>${footer('Сохранить')}</form>`);
  const form=$('#catalog-form');const cartridge=model?tagEditor($('#cartridge-tags'),object?.cartridge_refs||[]):null,drum=model?tagEditor($('#drum-tags'),object?.drum_refs||[]):null;
  if(type==='brands') {
   const color=brandColor(object);
   form.querySelector('.toner-form-grid').insertAdjacentHTML('beforeend',field('color','Цвет блока в таблице',`<div class="toner-color-controls"><input type="color" name="color_picker" value="${color}" aria-label="Выбрать цвет производителя"><input name="color" value="${color}" maxlength="7" pattern="#[0-9a-fA-F]{6}" required aria-label="Код цвета производителя"></div><span class="toner-color-preview" style="background:${color};color:${brandInk(object)}">Образец заливки</span>`,true));
   const paint=()=>{const value=form.elements.color.value;if(!/^#[0-9a-f]{6}$/i.test(value))return;form.elements.color_picker.value=value;const preview=form.querySelector('.toner-color-preview');preview.style.background=value;preview.style.color=brandInk({color:value});};
   form.elements.color_picker.oninput=()=>{form.elements.color.value=form.elements.color_picker.value;paint();};form.elements.color.oninput=paint;
  }
  wireForm(form,async()=>{const input={action:'save',type,id:object?.id||0,revision:object?.revision,name:form.elements.name.value,position:form.elements.position.value};if(type==='brands')input.color=form.elements.color.value;if(model){input.brand_id=form.elements.brand_id.value;input.cartridge_refs=cartridge();input.drum_refs=drum();}await api(input);closeDialog();notice('Изменения сохранены.');});
 }
 function catalog(type='brands'){
  openDialog('Справочники',`<div class="toner-actions"><button data-catalog="brands">Производители</button><button data-catalog="sites">Площадки</button><button data-catalog="models">Модели</button></div><div class="toner-toolbar"><label>Показать<select id="catalog-status"><option value="active">Активные</option><option value="archive">Архив</option></select></label><button class="primary" id="catalog-new">Добавить</button></div><p class="toner-help">Зажмите ⠿ и перетащите блок. Порядок сохраняется автоматически. ${type==='models'?'Модели перемещаются внутри своего производителя.':''} Можно также выбрать ⠿ и нажимать ↑ / ↓.</p><div id="catalog-feedback" role="status" aria-live="polite"></div><div id="catalog-list" class="toner-catalog-list"></div>`);
  dialog.querySelectorAll('[data-catalog]').forEach(b=>{b.classList.toggle('primary',b.dataset.catalog===type);b.onclick=()=>catalog(b.dataset.catalog);});
  let saving=false;
  function draw(){
   const archive=$('#catalog-status').value==='archive';
   let objects=sorted(state[type].filter(o=>archive?!active(o):active(o)));
   if(type==='models')objects.sort((a,b)=>{const brands=sorted(state.brands);return brands.findIndex(v=>Number(v.id)===Number(a.brand_id))-brands.findIndex(v=>Number(v.id)===Number(b.brand_id))||Number(a.position)-Number(b.position)||Number(a.id)-Number(b.id);});
   const list=$('#catalog-list');
   list.innerHTML=objects.map(o=>`<div class="toner-catalog-item" data-object-id="${o.id}"><button type="button" class="toner-drag-handle" aria-label="Переместить ${esc(o.name)}" title="Зажмите и перетащите; или используйте стрелки ↑ / ↓">⠿</button>${type==='brands'?`<span class="toner-color-swatch" style="background:${brandColor(o)}" title="${brandColor(o)}"></span>`:''}<span class="name">${esc(o.name)}<br><small>${type==='models'?esc(find('brands',o.brand_id)?.name)+' · ':''}Порядок: ${o.position}</small></span><button data-edit="${o.id}">Изменить</button><button data-toggle="${o.id}">${active(o)?'В архив':'Восстановить'}</button></div>`).join('')||'<p>Пока нет объектов</p>';
   list.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editObject(type,find(type,b.dataset.edit)));list.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>toggleObject(type,find(type,b.dataset.toggle)));
   const compatible=(a,b)=>type!=='models'||Number(find(type,a.dataset.objectId).brand_id)===Number(find(type,b.dataset.objectId).brand_id);
   const ids=()=>Array.from(list.querySelectorAll('[data-object-id]'),n=>Number(n.dataset.objectId));
   async function persist(focusId){
    if(saving)return;saving=true;dialog.dataset.saving='true';list.inert=true;
    dialog.querySelectorAll('[data-catalog],#catalog-status,#catalog-new,#close-dialog').forEach(b=>b.disabled=true);
    $('#catalog-feedback').textContent='Сохраняем порядок…';
    try {
     await api({action:'reorder',type,archived:archive,order:ids().map(id=>({id,revision:objects.find(o=>Number(o.id)===id).revision}))});
     $('#catalog-feedback').textContent='Порядок сохранен.';
    } catch(e) {
     $('#catalog-feedback').textContent=(e.errors?.form||'Не удалось сохранить порядок.')+' Перестановка отменена.';
     try{await api(null);}catch{}
    } finally {
     saving=false;delete dialog.dataset.saving;list.inert=false;dialog.querySelectorAll('[data-catalog],#catalog-status,#catalog-new,#close-dialog').forEach(b=>b.disabled=false);draw();list.querySelector(`[data-object-id="${focusId}"] .toner-drag-handle`)?.focus();
    }
   }
   list.querySelectorAll('.toner-drag-handle').forEach(handle=>{
    handle.onkeydown=e=>{
     if(saving||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();
     const item=handle.closest('[data-object-id]'),target=e.key==='ArrowUp'?item.previousElementSibling:item.nextElementSibling;
     if(!target||!compatible(item,target))return;
     list.insertBefore(item,e.key==='ArrowUp'?target:target.nextSibling);persist(item.dataset.objectId);
    };
    handle.onpointerdown=e=>{
     if(saving||e.button!==0)return;
     e.preventDefault();handle.focus();
     const item=handle.closest('[data-object-id]'),original=ids().join(','),startY=e.clientY;let dragging=false;
     handle.setPointerCapture(e.pointerId);
     const move=event=>{
      if(event.pointerId!==e.pointerId)return;
      event.preventDefault();
      if(Math.abs(event.clientY-startY)<5&&!dragging)return;
      dragging=true;item.classList.add('dragging');
      const rect=list.getBoundingClientRect();if(event.clientY<rect.top+35)list.scrollTop-=14;if(event.clientY>rect.bottom-35)list.scrollTop+=14;
      const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-object-id]');
      if(!target||target===item||!list.contains(target)||!compatible(item,target))return;
      const r=target.getBoundingClientRect();list.insertBefore(item,event.clientY<r.top+r.height/2?target:target.nextSibling);
      handle.setPointerCapture(e.pointerId);
     };
     const finish=event=>{
      if(event.pointerId!==e.pointerId)return;
      document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',finish);document.removeEventListener('pointercancel',finish);item.classList.remove('dragging');
      if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);
      if(event.type==='pointercancel'){draw();return;}
      if(original!==ids().join(','))persist(item.dataset.objectId);
     };
     document.addEventListener('pointermove',move,{passive:false});document.addEventListener('pointerup',finish);document.addEventListener('pointercancel',finish);
    };
   });
  }
  $('#catalog-status').onchange=draw;$('#catalog-new').onclick=()=>editObject(type);draw();
 }
 function toggleObject(type,object){
  const archive=active(object);openDialog(archive?'Архивирование':'Восстановление',`<form id="archive-form"><p>${archive?'Убрать из активного учета':'Вернуть в активный учет'} «${esc(object.name)}»?</p><p>История операций сохраняется.</p>${footer(archive?'В архив':'Восстановить')}</form>`);
  wireForm($('#archive-form'),async()=>{await api({action:archive?'archive':'restore',type,id:object.id,revision:object.revision});closeDialog();notice(archive?'Объект перемещен в архив.':'Объект восстановлен.');});
 }
 function prettyAudit(raw){try{const obj=JSON.parse(raw);return Object.entries(obj).filter(([k])=>!['id','entities_id'].includes(k)).map(([k,v])=>{const titles={name:'Название',color:'Цвет',position:'Порядок',archived:'В архиве',brand_id:'Производитель (ID)',cartridge_refs:'Картриджи',drum_refs:'Барабаны'};if(k.endsWith('_refs'))try{v=JSON.parse(v).join(', ');}catch{}return `${titles[k]||k}: ${v}`;}).join('\n')||'Новый объект';}catch{return raw;}}
 async function loadHistory(){
  const generation=++historyGeneration,audit=tab==='audit';
  const params=new URLSearchParams({action:'history',tab:audit?'audit':'history',q:$('#history-search').value,operation:$('#operation-filter').value,page:String(historyPage)});
  try{const result=await api(null,'?'+params);if(generation!==historyGeneration)return;historyPage=result.page;historyPages=result.pages;
   const headings=audit?['Дата','Объект','До','После','Автор']:['Дата','Модель / тип / площадка','Операция','Количество','Остаток до → после','Получатель','Комментарий','Автор'];
   const body=result.rows.map(row=>{
    if(audit)return `<tr><td>${esc(row.created_at)}</td><td>${esc(labels[row.object_type])} #${row.object_id}</td><td class="toner-audit-diff">${esc(prettyAudit(row.before_json))}</td><td class="toner-audit-diff">${esc(prettyAudit(row.after_json))}</td><td>${esc(row.author)}</td></tr>`;
    let s={};try{s=JSON.parse(row.snapshot)||{};}catch{}
    return `<tr><td>${esc(row.created_at)}</td><td>${esc(s.model)}<br><small>${esc(labels[s.kind]||s.kind)} / ${esc(s.site)}</small></td><td>${esc(labels[row.operation])}</td><td>${row.quantity}</td><td>${row.before_qty===null?'—':row.before_qty} → ${row.after_qty===null?'—':row.after_qty}</td><td>${esc(row.recipient)}</td><td>${esc(row.comment)}</td><td>${esc(row.author)}</td></tr>`;
   }).join('');$('#history-table').innerHTML=`<table class="toner-table"><thead><tr>${headings.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${headings.length}" class="toner-empty">Нет записей</td></tr>`}</tbody></table>`;$('#page-label').textContent=`${result.page} / ${result.pages} · Записей: ${result.total}`;$('#previous').disabled=historyPage<=1;$('#next').disabled=historyPage>=historyPages;
  }catch(e){if(generation===historyGeneration)notice(e.errors?.form||'Не удалось загрузить журнал.',true);}
 }
 function debounce(fn){let timer;return ()=>{clearTimeout(timer);timer=setTimeout(fn,200);};}
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll('[data-tab]').forEach(n=>n.classList.toggle('active',n===b));$('#stock-view').hidden=tab!=='stock';$('#history-view').hidden=tab==='stock';$('#operation-filter-label').hidden=tab==='audit';if(tab!=='stock'){historyPage=1;loadHistory();}});
 $('#search').oninput=debounce(render);['#brand-filter','#availability','#archive-filter'].forEach(s=>$(s).onchange=render);
 $('#history-search').oninput=debounce(()=>{historyPage=1;loadHistory();});$('#operation-filter').onchange=()=>{historyPage=1;loadHistory();};$('#previous').onclick=()=>{historyPage--;loadHistory();};$('#next').onclick=()=>{historyPage++;loadHistory();};
 if(cfg.editable){$('#main-actions').innerHTML='<button class="primary" data-op="receipt">+ Пополнение</button><button data-op="issue">Выдача</button><button data-op="writeoff">Списание</button><button id="new-model">Добавить модель</button><button id="catalogs">Справочники</button>';document.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>openOperation(b.dataset.op));$('#new-model').onclick=()=>editObject('models');$('#catalogs').onclick=()=>catalog();}
 render();
})();
