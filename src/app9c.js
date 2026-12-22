// ===================== Vista de revisión (solo para revisores y administración) =====================
const REV_CATS=[['g','Gramática'],['v','Vocabulario'],['k','Kanji'],['r','Lecturas'],['x','Frases de examen'],['m','Simulacros']];
let REV={cat:'g',tier:'N5',lv:0,pending:true,q:'',shown:40};
// Abre la revisión en un nivel concreto, con todo su contenido a la vista
function openRevLevel(lv){ REV={...REV,tier:tierOf(lv).n,lv,pending:false,q:'',shown:40}; go('revision'); }
const plainJp=t=>String(t||'').replace(/\[([^\]|]*)\|[^\]|]*\|[^\]]*\]/g,'$1').replace(/\[([^\]|]+)\|[^\]]*\]/g,'$1');
function revRows(cat){
  const tier=lv=>tierOf(lv||1).n;
  if (cat==='g'||cat==='v'||cat==='k')
    return [...ITEMS.values()].filter(i=>i.kind===cat&&i.lv>=1&&i.lv<=53).map(it=>({key:keyOf(it),it,tier:tier(it.lv),lv:it.lv,
      label: cat==='g'?it.t:cat==='v'?it.w+rdLabel(it)+(it.kj?' ／ '+it.kj:''):it.k,
      sub: cat==='g'?(it.s||''):(it.m||[]).join(', ')}));
  if (cat==='r') return READINGS.filter(r=>!r.user).map(r=>({key:'r|'+r.id,rd:r,tier:tier(r.lv),lv:r.lv,label:r.title,sub:r.sub||''}));
  if (cat==='m') return (typeof MOCK_Q!=='undefined'?MOCK_Q:[]).map(it=>({key:'q|'+it.id,mq:it,tier:it.lv,lv:it.lv,label:'['+it.t+'] '+String(it.s||it.w||it.j||(it.lines&&it.lines[0].j)||(it.p&&plainJp(it.p).slice(0,40))||(it.parts&&it.parts.join(''))||'').replace(/[【】]/g,'').slice(0,44),sub:''}));
  return (typeof EXAM_SENTS!=='undefined'?EXAM_SENTS:[]).filter(x=>x.es).map(x=>({key:x._k||'x|'+x.j,sent:x,tier:tier(x.lv),lv:x.lv,label:x.j,sub:x.es}));
}
function mockReviewBody(it){
  const box=h('div',{class:'stack',style:'gap:8px'}); const jp=t=>h('div',{class:'jp',style:'font-size:1.1rem;line-height:1.8;white-space:pre-wrap'},t);
  const opts=(o,a)=>h('div',{class:'stack',style:'gap:4px'},...o.map((x,i)=>h('div',{class:'jp'+(i===a?' ok':''),style:'padding:4px 8px;border-radius:8px;border:1px solid var(--line)'+(i===a?';font-weight:600':'')},(i===a?'✓ ':'　')+x)));
  box.append(h('div',{class:'small muted'},tr('Tipo')+': '+it.t));
  if (it.lines) box.append(h('div',{class:'small muted'},tr('Diálogo')), jp(it.lines.map(l=>l.s+'：'+l.j).join('\n')), it.q?jp(it.q):null);
  if (it.t==='resp') box.append(jp(it.j));
  if (it.t==='usage') box.append(jp('「'+it.w+'」'));
  if (it.s) box.append(jp(it.s));
  if (it.t==='order') box.append(jp((it.pre||'')+it.parts.join(' / ')+(it.post||'。')), h('div',{class:'small muted'},tr('Orden correcto')+': '+it.parts.join(' → ')));
  if (it.p&&!it.q) box.append(jp(it.p));
  if (it.o&&it.a!=null&&!Array.isArray(it.q)) box.append(opts(it.o,it.a));
  if (it.t==='cloze') { box.append(jp(it.p)); it.q.forEach((q,i)=>box.append(h('div',{class:'small muted'},'('+(i+1)+')'),opts(q.o,q.a))); }
  else if (Array.isArray(it.q)&&it.t!=='listen') { if(it.p) box.append(h('div',{class:'small muted'},tr('Texto')),jp(plainJp(it.p))); it.q.forEach(q=>{ box.append(jp(q.q),opts(q.o,q.a)); if(q.why) box.append(h('div',{class:'small muted'},q.why)); }); }
  if (it.why) box.append(h('div',{class:'small muted'},tr('Explicación (en español)')+': '+it.why));
  return box;
}
function revBody(row,onChange){
  const box=h('div',{class:'stack',style:'padding:6px 2px 2px'});
  if (row.mq){ box.append(mockReviewBody(row.mq),reviewRow(row.key,row.label,true,onChange)); return box; }
  if (row.it&&row.it.kind==='g'){ box.append(grammarSheet(row.it)); return box; }
  if (row.it&&row.it.kind==='v'){ const it=row.it; box.append(h('div',{class:'jp',style:'font-size:1.3rem'},it.w,' ',h('span',{class:'muted'},rdLabel(it)),' ',spkBtn(it.w,it.r)), h('div',{},it.m.join(', ')), it.kj?h('div',{class:'small'},h('span',{class:'muted'},tr('Con kanji (se aprende más adelante): ')),h('span',{class:'jp',style:'font-size:1.1rem'},it.kj)):null, it.p?h('div',{class:'small muted'},posLabel(it.p)):null, it.ex?h('div',{class:'gs-ex'},h('div',{class:'t'},h('div',{class:'j',lang:'ja'},it.ex),h('div',{class:'es'},it.es||'')),spkBtn(it.ex)):null); }
  else if (row.it&&row.it.kind==='k'){ const it=row.it; box.append(h('div',{class:'big-jp',style:'font-size:2.4rem'},it.k), h('div',{},it.m.join(', ')), h('div',{class:'small jp'},'On: '+((it.on||[]).join('・')||'—')+' · Kun: '+((it.kun||[]).join('・')||'—')), it.mn?h('div',{class:'small'},it.mn):null); }
  else if (row.rd){ const r=row.rd; box.append(h('div',{class:'jp',style:'line-height:1.9;white-space:pre-wrap'},plainJp(r.t)), r.es?h('div',{class:'small muted',style:'white-space:pre-wrap'},r.es):null, (r.q||[]).length?h('details',{class:'gs-more'},h('summary',{},tr('Preguntas ({n})',{n:r.q.length})),...r.q.map(q=>h('div',{class:'small',style:'margin-top:6px'},h('div',{class:'jp'},q.q),h('div',{class:'muted'},q.o.map((o,i)=>(i===q.a?'✓ ':'· ')+o).join('  ')))) ):null); }
  else if (row.sent){ box.append(h('div',{class:'jp',style:'font-size:1.15rem;line-height:1.7'},row.sent.j,' ',spkBtn(row.sent.j)), h('div',{class:'muted'},row.sent.es)); }
  box.append(reviewRow(row.key,row.label,true,onChange));
  return box;
}
function renderRevision(){
  const el=$('#main');
  if (!(CAN_REVIEW||IS_ADMIN)){ el.append(h('div',{class:'card'},tr('Esta sección es solo para revisores.'))); return; }
  el.append(h('div',{class:'topline'}, h('h1',{},tr('Revisión')), h('span',{class:'small muted'},tr('Contenido a revisar por una persona nativa')), h('span',{class:'sp'}), h('button',{class:'btn sm ghost',onclick:()=>{ setRevLang(revLang()==='ja'?'es':'ja'); go('revision'); }},revLang()==='ja'?'Español':'日本語')));
  el.append(h('div',{class:'push info small'},tr('Las explicaciones están escritas en español para estudiantes hispanohablantes. Lo más importante es que revises que el japonés (frases, lecturas, vocabulario) sea correcto y natural.')));
  if (typeof MOCK_STATE!=='undefined'&&MOCK_STATE!==2){ const ld=h('div',{class:'small muted'},tr('Cargando…')); el.append(ld); loadMock().then(()=>{ if(ld.isConnected){ el.innerHTML=''; renderRevision(); } }); return; }
  const head=h('div',{class:'card stack'}); const list=h('div',{class:'stack',style:'margin-top:12px;gap:8px'}); const more=h('div',{style:'text-align:center;margin-top:8px'});
  el.append(head,list,more);
  // resumen global (cuántos ítems están revisados)
  const summary=()=>{
    const wrap=h('div',{class:'stack',style:'gap:6px'});
    for (const [c,l] of REV_CATS){ const rows=revRows(c); const done=rows.filter(r=>REVIEWED[r.key]).length; const pct=rows.length?Math.round(100*done/rows.length):0; wrap.append(h('div',{}, h('div',{class:'row between small'},h('span',{},tr(l)),h('span',{class:'num muted'},`${done} / ${rows.length}`)), h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'})))); }
    return wrap;
  };
  const catSel=h('div',{class:'row',style:'gap:6px;flex-wrap:wrap'}, REV_CATS.map(([c,l])=>h('button',{class:'btn sm'+(REV.cat===c?' primary':' ghost'),onclick:()=>{ REV.cat=c; REV.shown=40; draw(); }},tr(l))));
  // todos los niveles están abiertos para quien revisa: primero N5–N2 y, si se quiere, un nivel suelto
  const tierNames=['Todos',...TIERS.filter(t=>t.from<=53).map(t=>t.n)]; const tierRow=h('div',{class:'row',style:'gap:6px;flex-wrap:wrap'});
  const lvSel=h('select',{'aria-label':tr('Nivel'),onchange:e=>{ REV.lv=+e.target.value; REV.shown=40; drawList(); }});
  const drawTiers=()=>{ tierRow.innerHTML=''; tierNames.forEach(t=>tierRow.append(h('button',{class:'btn sm'+(REV.tier===t?' primary':' ghost'),onclick:()=>{ REV.tier=t; REV.lv=0; REV.shown=40; drawTiers(); drawList(); }},t==='Todos'?tr('Todos'):t)));
    const T=tierByName(REV.tier); lvSel.innerHTML=''; lvSel.hidden=!T; if(T){ lvSel.append(h('option',{value:0},tr('Todos los niveles'))); for(let l=T.from;l<=T.to;l++) lvSel.append(h('option',{value:l,selected:l===REV.lv},tr('Nivel')+' '+l)); } };
  drawTiers();
  const pend=h('label',{class:'row small',style:'align-items:center;gap:6px'}, h('input',{type:'checkbox',checked:REV.pending,onchange:e=>{ REV.pending=e.target.checked; REV.shown=40; drawList(); }}),tr('Solo pendientes'));
  const q=h('input',{type:'search',placeholder:tr('Buscar…'),value:REV.q,style:'flex:1;min-width:120px',oninput:e=>{ REV.q=e.target.value; REV.shown=40; drawList(); }});
  const counter=h('div',{class:'small muted'});
  head.append(h('div',{class:'row small muted',style:'align-items:center;gap:8px'}, tr('Versión de la app: ')+APP_BUILD, h('button',{class:'btn sm ghost',onclick:updateApp},tr('Actualizar'))), myReportsPanel(),h('details',{class:'gs-more'},h('summary',{},tr('Progreso de la revisión')),summary()), catSel, tierRow, h('div',{class:'row',style:'gap:10px;align-items:center'},lvSel,pend,q), counter);
  let rows=[];
  function drawList(){
    const norm=s=>String(s||'').toLowerCase(); const qq=norm(REV.q);
    const inLv=r=>(REV.tier==='Todos'||r.tier===REV.tier)&&(!REV.lv||REV.cat==='m'||r.lv===REV.lv); const vis=rows.filter(r=>inLv(r)&&(!REV.pending||!REVIEWED[r.key])&&(!qq||norm(r.label).includes(qq)||norm(r.sub).includes(qq)));
    const all=rows.filter(inLv); const done=all.filter(r=>REVIEWED[r.key]).length;
    counter.textContent=tr('{done} de {total} revisados en este filtro · mostrando {shown} de {vis}',{done,total:all.length,shown:Math.min(REV.shown,vis.length),vis:vis.length});
    list.innerHTML=''; more.innerHTML='';
    const card=r=>{
      const badge=h('span',{class:'badge '+(REVIEWED[r.key]?'ok':'soft')},REVIEWED[r.key]?tr('Revisado ✓'):tr('Pendiente'));
      const onChange=()=>{ badge.className='badge '+(REVIEWED[r.key]?'ok':'soft'); badge.textContent=REVIEWED[r.key]?tr('Revisado ✓'):tr('Pendiente'); };
      const rep=reportsOf(r.key); const repB=rep.length?h('span',{class:'badge '+(rep.some(x=>x.status==='open')?'warnish':'soft'),title:tr('Ya avisado')},rep.some(x=>x.status==='open')?tr('Avisado'):statusLabel(rep[rep.length-1].status)):null;
      const det=h('details',{class:'sec'}, h('summary',{style:'gap:8px'}, h('span',{class:'jp',style:'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis'},r.label), repB, badge, canEditKey(r.key)?h('button',{class:'btn sm ed-open',onclick:e=>{ e.preventDefault(); e.stopPropagation(); openEditor(r.key); }},tr('Editar')):null));
      let built=false; det.addEventListener('toggle',()=>{ if(det.open&&!built){ built=true; det.append(revBody(r,onChange)); } });
      // tras editar, se vuelve a pintar la ficha con el texto nuevo
      return setLive(det,r.key,()=>{ rows=revRows(REV.cat); const n=card(rows.find(x=>x.key===r.key)||r); n.open=det.open; det.replaceWith(n); });
    };
    vis.slice(0,REV.shown).forEach(r=>list.append(card(r)));
    if (vis.length>REV.shown) more.append(h('button',{class:'btn',onclick:()=>{ REV.shown+=40; drawList(); }},tr('Mostrar más')));
    if (!vis.length) list.append(h('div',{class:'small muted'},REV.pending?tr('No quedan pendientes con este filtro.'):tr('Sin resultados.')));
  }
  function draw(){ rows=revRows(REV.cat); [...catSel.children].forEach((b,i)=>{ b.className='btn sm'+(REV_CATS[i][0]===REV.cat?' primary':' ghost'); }); if(REV.cat==='g') loadExt(); drawList(); }
  draw();
  // al abrir la revisión, se traen las marcas hechas desde otros dispositivos
  if (sb&&USER) pullReviewed().then(()=>{ if(head.isConnected){ rows=revRows(REV.cat); drawList(); } });
}
