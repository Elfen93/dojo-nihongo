// Prueba del editor en directo con una base de datos simulada
const {chromium}=require('playwright'), http=require('http'), fs=require('fs'), path=require('path');
const SHOT=process.env.SHOT||'/tmp';
(async()=>{
  const srv=http.createServer((q,r)=>{ const f=path.join(__dirname,decodeURI(q.url.split('?')[0]==='/'?'/index.html':q.url.split('?')[0])); fs.readFile(f,(e,d)=>{ r.writeHead(e?404:200,{'content-type':f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html':'application/octet-stream'}); r.end(d); }); }).listen(0);
  const b=await chromium.launch(); const p=await b.newPage({viewport:{width:390,height:844}}); const errs=[]; p.on('pageerror',e=>errs.push(e.stack));
  await p.goto('http://localhost:'+srv.address().port+'/'); await p.waitForTimeout(500);
  await p.evaluate(async()=>{
    window.DB={content_edits:[],content_edits_log:[],content_reports:[{id:7,key:'g|te-iru',label:'x',comment:'ひらいている',status:'open',reporter:'u'}],content_reviewed:[]};
    const Q=t=>{ let op='sel',arg,f=[],rg; const q={select:()=>q,order:()=>q,limit:()=>q,range:(a,z)=>{rg=[a,z];return q;},eq:(k,v)=>{f.push(r=>r[k]===v);return q;},neq:(k,v)=>{f.push(r=>r[k]!==v);return q;},in:(k,v)=>{f.push(r=>v.includes(r[k]));return q;},
      upsert:a=>{op='up';arg=[].concat(a);return q;},update:a=>{op='upd';arg=a;return q;},delete:()=>{op='del';return q;},insert:a=>{op='up';arg=[].concat(a);return q;},
      then:(ok)=>{ if(window.FAIL&&op!=='sel') return ok({error:{message:'fallo'}}); const T=DB[t]=DB[t]||[]; const hit=r=>f.every(x=>x(r)); let data=T.filter(hit);
        if(op==='up') for(const a of JSON.parse(JSON.stringify(arg))){ const i=T.findIndex(r=>r.key===a.key&&r.path===a.path); if(t==='content_edits') DB.content_edits_log.unshift({id:DB.content_edits_log.length+1,key:a.key,path:a.path,item:a.item,old_value:i>=0?T[i].value:a.base,new_value:a.value,editor_email:'momo@x',at:new Date().toISOString()}); if(i>=0) T[i]=a; else T.push(a); }
        if(op==='upd') data.forEach(r=>Object.assign(r,arg)); if(op==='del') DB[t]=T.filter(r=>!hit(r));
        if(rg) data=data.slice(rg[0],rg[1]+1); ok({data:JSON.parse(JSON.stringify(data)),error:null}); }}; return q; };
    sb={from:Q,rpc:async()=>({data:true})}; USER={id:'u',email:'t@t'}; CAN_REVIEW=true; window.needsLogin=()=>false; await loadExt(); await loadMock(); await pullReports();
  });
  const out={}; let bad=0; const ok=(n,c,x)=>{ out[n]=c?'ok':'FALLO '+JSON.stringify(x); if(!c) bad++; };
  // 0) abrir y guardar sin tocar nada no genera cambios, en todos los tipos y para todos los ítems
  const noop=await p.evaluate(()=>{ const keys=[...ITEMS.keys(),...X_IDX.keys(),...READINGS.map(r=>'r|'+r.id),...MOCK_Q.map(q=>'q|'+q.id)].filter(k=>canEditKey(k)); const badK=[]; const host=document.createElement('div'); document.body.append(host);
    for(const k of keys){ try{ const c=editFields(k).map(([a,l,t])=>editWidget(k,a,l,t)).flatMap(w=>w.get()); if(c.length) badK.push([k,c[0]]); }catch(e){ badK.push([k,e.message]); } } host.remove(); return {n:keys.length,bad:badK.slice(0,8),nb:badK.length}; });
  ok('sin tocar nada ('+noop.n+' ítems)',!noop.nb,noop);
  const save=async()=>{ await p.click('.ed-foot .btn.primary'); await p.waitForTimeout(250); return p.evaluate(()=>{ const e=document.querySelector('.ed-foot [role=alert]'); return e?e.textContent:'cerrado'; }); };
  const field=(t)=>p.locator('.ed-field',{has:p.locator('.ed-label',{hasText:t})}).first();
  // 1) furigana de un fragmento dentro de una explicación
  const gk=await p.evaluate(()=>[...ITEMS.values()].find(i=>i.kind==='g'&&(GRAM_EXT[i.id].about||[]).some(a=>a.includes('窓が開いている'))).id);
  await p.evaluate(k=>{ setRevLang('es'); REPORTS[0].key='g|'+k; DB.content_reports[0].key='g|'+k; VIEW='revision'; REV.pending=false; REV.q=ITEMS.get('g|'+k).t; document.querySelector('#main').innerHTML=''; renderRevision(); },gk); await p.waitForTimeout(300);
  await p.locator('details[data-live="g|'+gk+'"] > summary').click(); await p.waitForTimeout(200);
  await p.locator('details[data-live="g|'+gk+'"] button:has-text("Editar")').first().click(); await p.waitForTimeout(400);
  ok('furigana encima del kanji',await p.evaluate(()=>{ const i=document.querySelector('.ed-tok input[aria-label="開"]'), k=i.nextSibling; return i.getBoundingClientRect().bottom<=k.getBoundingClientRect().top+4&&i.closest('.ed-line').textContent.includes('窓が開いている'); })); await p.locator('.ed-tok input[aria-label="開"]').first().evaluate(e=>e.scrollIntoView({block:'center'})); await p.screenshot({path:SHOT+'/ed1.png'});
  await p.locator('.ed-tok input[aria-label="開"]').first().fill('ひら');
  let r=await save(); const st1=await p.evaluate(k=>({f:FURI['窓が開いている'],rep:DB.content_reports[0].status,rev:!!REVIEWED['g|'+k],rows:DB.content_edits.length,shown:[...document.querySelectorAll('.gs-about ruby')].map(x=>x.textContent).includes('開ひら')}),gk);
  ok('furigana',r==='cerrado'&&st1.f==='窓|まど;開|ひら'&&st1.rep==='fixed'&&st1.rev&&st1.rows===1&&st1.shown,{r,st1});
  // 2) historial y volver atrás
  await p.locator('details[data-live="g|'+gk+'"] button:has-text("Editar")').first().click(); await p.waitForTimeout(300); await p.click('summary:has-text("Historial")'); await p.waitForTimeout(200); await p.locator('.ed-hist').first().scrollIntoViewIfNeeded(); await p.screenshot({path:SHOT+'/ed2.png'});
  await p.click('button:has-text("Volver al texto anterior")'); await p.waitForTimeout(400);
  const st2=await p.evaluate(()=>({f:FURI['窓が開いている'],n:DB.content_edits.length})); ok('volver atrás',st2.f==='窓|まど;開|あ'&&!st2.n,st2);
  // 3) ejemplo con hueco: corchetes obligatorios, lectura de la respuesta, vuelta a cargar
  const ex0=await p.evaluate(k=>ITEMS.get('g|'+k).ex[0].j,gk); const ta=field('Ejemplo 1').locator('textarea').first();
  await ta.fill('駅で友だちを待っています。'); r=await save(); ok('sin corchetes',/\[ \]/.test(r),r);
  await ta.fill('駅で友だちを[待っています|待っている]。'); r=await save(); const st3=await p.evaluate(k=>{ const e=ITEMS.get('g|'+k).ex[0]; return {e,base:DB.content_edits.map(x=>x.key+' '+x.path+' '+JSON.stringify(x.value)),same:G_IDX.get('g|'+k).ex[0].j===e.j}; },gk);
  ok('ejemplo gramática',r==='cerrado'&&st3.e.k==='まっています'&&st3.same,{r,st3});
  const rl=await p.evaluate(k=>{ const n=ITEMS.get('g|'+k).ex[0].j; EDITS=[]; applyEdits(); const o=ITEMS.get('g|'+k).ex[0].j; return pullEdits().then(()=>({n,o,again:ITEMS.get('g|'+k).ex[0].j})); },gk); ok('deshacer/aplicar',rl.o===ex0&&rl.again===rl.n,rl);
  // 4) vocabulario: cambiar palabra y lectura conserva la clave (y el progreso)
  const vk=await p.evaluate(()=>{ const v=[...ITEMS.values()].find(i=>i.kind==='v'&&i.w==='学校'); openEditor(keyOf(v)); return keyOf(v); }); await p.waitForTimeout(300);
  await field('Lectura').locator('input').fill('学こう'); r=await save(); ok('lectura no kana',/kana/.test(r),r);
  await field('Lectura').locator('input').fill('がっこお'); await field('Ejemplo').locator('textarea').fill('私は毎日学校に行きます。'); r=await save();
  const st4=await p.evaluate(k=>{ const v=ITEMS.get(k); return {r:v.r,key:keyOf(v),ex:v.ex,f:FURI['私は毎日学校に行きます'],via:keyOf({...VOCAB_BY_WORD['学校'][0],kind:'v'})}; },vk); ok('vocabulario',st4.r==='がっこお'&&st4.key===vk&&st4.via===vk&&!!st4.f,{r,st4});
  // 5) frase de examen: la lectura del dictado acompaña al texto
  const xk=[...await p.evaluate(()=>[...X_IDX.keys()])][0]; await p.evaluate(k=>openEditor(k),xk); await p.waitForTimeout(300); await field('Frase').locator('textarea').fill('今日は家にいました。'); r=await save();
  const st5=await p.evaluate(k=>({k:EXAM_KANA['今日は家にいました。'],row:revRows('x').find(x=>x.key===k).label}),xk); ok('frase de examen',st5.k==='きょうはいえにいました。'&&st5.row==='今日は家にいました。',{r,st5});
  // 6) simulacro: respuesta correcta; lectura con corchetes rotos; error de red conserva el formulario
  const qk='q|mk-n4-c1-1'; await p.evaluate(k=>openEditor(k),qk); await p.waitForTimeout(300); await p.locator('.ed-box input[type=radio]').nth(2).check(); await p.evaluate(()=>{FAIL=1}); r=await save(); ok('error al guardar',/fallo/.test(r),r); await p.evaluate(()=>{FAIL=0}); r=await save(); ok('simulacro',await p.evaluate(()=>MOCK_Q.find(q=>q.id==='mk-n4-c1-1').a===2),r);
  await p.evaluate(()=>openEditor('r|r4')); await p.waitForTimeout(300); await p.screenshot({path:SHOT+'/ed5.png'}); await p.locator('.ed-tok input[aria-label="日本"]').first().fill('にっぽん'); r=await save(); ok('furigana de lectura',await p.evaluate(()=>READINGS.find(x=>x.id==='r4').t.startsWith('[日本|にっぽん|Japón]の[電車|')),r);
  await p.evaluate(()=>openEditor('r|r4')); await p.waitForTimeout(300); const rt=field('Texto').locator('textarea'); await rt.fill((await rt.inputValue()).replace(']','')); r=await save(); ok('corchetes lectura',/corchetes/.test(r),r);
  await p.locator('.ed-foot button:has-text("Cancelar")').click(); ok('pregunta al salir',await p.locator('text=¿Salir sin guardar?').isVisible()); await p.locator('.ed-foot button:text-is("Salir")').click();
  // niveles superiores abiertos para quien revisa, con «Editar» a la vista sin desplegar
  const st7=await p.evaluate(async()=>{ S.level=1; VIEW='lectura'; READER.id=null; renderLectura(); const lock=document.querySelectorAll('#main .item.locked').length, nr=document.querySelectorAll('#main .item').length; openRevLevel(40); await new Promise(r=>setTimeout(r,300)); return {lock,nr,cards:document.querySelectorAll('details[data-live]').length,btn:document.querySelectorAll('summary .ed-open').length,lv:ITEMS.get(document.querySelector('details[data-live]').dataset.live).lv}; });
  ok('niveles abiertos',st7.lock===0&&st7.nr>50&&st7.cards>0&&st7.cards===st7.btn&&st7.lv===40,st7); await p.evaluate(()=>{setRevLang('ja');render();}); await p.waitForTimeout(300); await p.locator('.ed-open').first().evaluate(e=>e.scrollIntoView({block:'center'})); await p.screenshot({path:SHOT+'/ed4.png'}); await p.locator('.ed-open').first().click(); await p.waitForTimeout(300); ok('editar desde la lista',await p.locator('.ed-box').isVisible()&&!(await p.evaluate(()=>document.querySelector('details[data-live]').open))); await p.locator('.ed-foot button').first().click();
  // 7) kanji y vista en japonés; quien no revisa no ve el botón
  await p.evaluate(()=>{ setRevLang('ja'); openEditor('k|食'); }); await p.waitForTimeout(300); await p.screenshot({path:SHOT+'/ed3.png'}); await p.locator('.ed-foot button').first().click();
  ok('sin permiso',await p.evaluate(()=>{ CAN_REVIEW=false; IS_ADMIN=false; return editBtn('k|食')===null; }));
  ok('sin desbordes',await p.evaluate(()=>document.documentElement.scrollWidth<=390)); ok('errores',!errs.length,errs);
  console.log(JSON.stringify(out,null,1)); await b.close(); srv.close(); process.exit(bad?1:0);
})().catch(e=>{ console.error(e); process.exit(1); });
