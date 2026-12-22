// ===================== Editor de contenido en directo (revisores y administración) =====================
// Cada corrección es una fila de content_edits: clave del ítem + campo + valor nuevo + valor original.
// Se aplican por encima de los datos de la app (y de las reglas automáticas del furigana) y se comparten con todos.
let EDITS=[]; try{ EDITS=JSON.parse(localStorage.getItem('dojo.edits')||'[]')||[]; }catch(e){ EDITS=[]; }
const saveEditsLocal=()=>{ try{ localStorage.setItem('dojo.edits',JSON.stringify(EDITS)); }catch(e){} };
const canEdit=()=>CAN_REVIEW||IS_ADMIN;
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
// Comparación sin depender del orden de las propiedades (la base de datos las reordena)
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!=null).sort().map(k=>k+':'+canon(v[k])).join(',')+'}':JSON.stringify(v==null?null:v);
const sameVal=(a,b)=>canon(a)===canon(b);
const X_IDX=new Map(); if(typeof EXAM_SENTS!=='undefined') for(const x of EXAM_SENTS){ const k='x|'+x.j; if(!X_IDX.has(k)) X_IDX.set(k,x); Object.defineProperty(x,'_k',{value:k,enumerable:true}); }
const V_IDX=new Map(VOCAB_ALL.map(v=>['v|'+v.w+'|'+v.r,v])), G_IDX=new Map(GRAMMAR_ALL.map(g=>['g|'+g.id,g]));
// Objetos que hay que cambiar para una clave (el catálogo guarda una copia de cada ítem)
function editRoots(key){
  const c=key[0];
  if(c==='x') return [X_IDX.get(key)].filter(Boolean);
  if(c==='r') return [READINGS.find(r=>r.id===key.slice(2)&&!r.user)].filter(Boolean);
  if(c==='q') return [MOCK_Q.find(q=>q.id===key.slice(2))].filter(Boolean);
  return [ITEMS.get(key), c==='v'?V_IDX.get(key):c==='g'?G_IDX.get(key):KANJI_META[key.slice(2)]].filter(Boolean);
}
const canEditKey=key=>{ if(!canEdit()) return false; const r=editRoots(key)[0]; return !!r&&!(typeof r.lv==='number'&&r.lv>53); };
const APPLIED=[], STALE=new Set();
function putVal(o,p,v){ APPLIED.push({o,p,had:Object.prototype.hasOwnProperty.call(o,p),v:o[p]}); o[p]=v; }
function applyOne(r){
  if(r.key.startsWith('f|')){ if(EXT_STATE===2) putVal(FURI,r.key.slice(2),String(r.value||'')); return; }
  let parts=r.path.split('.'), roots=editRoots(r.key);
  if(parts[0]==='X'){ if(EXT_STATE!==2) return; parts=parts.slice(1); roots=[GRAM_EXT[r.key.slice(2)]].filter(Boolean); }
  if(r.path==='kana'){ const x=roots[0]; if(x&&r.value&&r.value.j===x.j) putVal(EXAM_KANA,x.j,r.value.k); return; }
  for(const root of roots){
    const [p,i]=parts;
    if(i===undefined){ const cur=root[p]; if(cur!=null&&(typeof cur!==typeof r.value||Array.isArray(cur)!==Array.isArray(r.value))){ STALE.add(r); continue; }
      if(r.key[0]==='v'&&!root._k) Object.defineProperty(root,'_k',{value:r.key,enumerable:true});
      putVal(root,p,clone(r.value)); continue; }
    // elemento de una lista: se busca por su texto original, por si en una versión nueva ha cambiado de posición
    const arr=root[p]; if(!Array.isArray(arr)) continue;
    const at=sameVal(arr[+i],r.base)?+i:arr.findIndex(x=>sameVal(x,r.base));
    if(at>=0) putVal(arr,at,clone(r.value)); else if(!arr.some(x=>sameVal(x,r.value))) STALE.add(r);
  }
}
function applyEdits(){
  while(APPLIED.length){ const a=APPLIED.pop(); if(a.had) a.o[a.p]=a.v; else delete a.o[a.p]; }
  for(const k of FURI_BITS) delete FURI[k]; FURI_BITS.clear(); STALE.clear();
  for(const last of [false,true]) for(const r of EDITS) if((r.path==='kana')===last){ try{ applyOne(r); }catch(e){ console.warn('edición',r.key,r.path,e); } }
  for(const k of Object.keys(furiCache)) delete furiCache[k]; GLOSS_IDX=null; MEANING_SET=null;
}
let EDITS_AT=0, EDITS_CH=null, editsT=null;
async function pullEdits(){
  if(!sb||!USER) return; EDITS_AT=now();
  try{ const rows=await fetchAllRows('content_edits','id,key,path,item,value,base','id'); if(canon(rows)!==canon(EDITS)){ EDITS=rows; saveEditsLocal(); applyEdits(); } }catch(e){ console.warn('ediciones',e); }
}
// Avisos en tiempo real: cuando alguien guarda una corrección, los demás dispositivos la reciben sin recargar
async function startEdits(){
  await pullEdits();
  if(EDITS_CH||!sb||!sb.channel) return;
  try{ EDITS_CH=sb.channel('content_edits').on('postgres_changes',{event:'*',schema:'public',table:'content_edits'},()=>{ clearTimeout(editsT); editsT=setTimeout(pullEdits,400); }).subscribe(); }catch(e){ EDITS_CH=null; }
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&now()-EDITS_AT>6e4) pullEdits(); });

function currentVal(key,path){
  if(key.startsWith('f|')) return FURI[key.slice(2)]??null;
  if(path==='kana') return null;
  let p=path.split('.'), root=editRoots(key)[0]; if(p[0]==='X'){ p=p.slice(1); root=GRAM_EXT[key.slice(2)]; }
  let v=root; for(const s of p) v=v==null?null:v[s]; return clone(v)??null;
}
// Guarda cambios [{key,path,value}]; si un valor vuelve a ser el original, se borra la corrección
async function commitEdits(item,changes){
  if(!sb||!USER) throw new Error(tr('Sin conexión'));
  const up=[], del=[];
  for(const c of changes){
    const old=EDITS.find(r=>r.key===c.key&&r.path===c.path); const base=old&&!STALE.has(old)?old.base:currentVal(c.key,c.path);
    if(sameVal(c.value,base)){ if(old) del.push(old); }
    else if(!old||!sameVal(old.value,c.value)||STALE.has(old)) up.push({key:c.key,path:c.path,item,value:c.value,base});
  }
  if(up.length){ const r=await sb.from('content_edits').upsert(up,{onConflict:'key,path'}); if(r.error) throw r.error; }
  for(const d of del){ const r=await sb.from('content_edits').delete().eq('key',d.key).eq('path',d.path); if(r.error) throw r.error; }
  const gone=new Set([...up,...del].map(r=>r.key+'\n'+r.path)); EDITS=[...EDITS.filter(r=>!gone.has(r.key+'\n'+r.path)),...up]; saveEditsLocal(); applyEdits();
  return up.length+del.length;
}
// Vuelve a pintar lo que esté en pantalla de ese ítem
function refreshLive(key){ document.querySelectorAll('[data-live]').forEach(el=>{ if(el.dataset.live===key&&el._live&&el.isConnected) el._live(); }); }
const setLive=(el,key,fn)=>{ el.dataset.live=key; el._live=fn; return el; };

// ---------- Furigana editable ----------
const KJ_CH=/[一-龯々〆ヶ]/;
let FDICT=null;
function furiDict(){
  if(FDICT) return FDICT; const d={}; const add=(k,rd)=>{ const m=d[k]=d[k]||{}; m[rd]=(m[rd]||0)+1; };
  for(const [run,f] of Object.entries(FURI)) for(const t of parseFuri(run,f)){ add(t.sf,t.rd); add(t.sf+'>'+(run[t.i+t.sf.length]||''),t.rd); }
  for(const k in d) d[k]=Object.entries(d[k]).sort((a,b)=>b[1]-a[1])[0][0];
  return FDICT=d;
}
function parseFuri(run,f){ const out=[]; let cur=0; for(const x of String(f||'').split(';')){ const [sf,rd]=x.split('|'); if(!sf||!rd) continue; const i=run.indexOf(sf,cur); if(i<0) continue; out.push({i,sf,rd}); cur=i+sf.length; } return out; }
function guessFuri(run){
  const d=furiDict(), out=[];
  for(let i=0;i<run.length;){ if(!KJ_CH.test(run[i])){ i++; continue; }
    let e=i; while(e<run.length&&KJ_CH.test(run[e])) e++;
    let n=Math.min(e-i,8); while(n>1&&!d[run.slice(i,i+n)]) n--;
    const sf=run.slice(i,i+n); out.push({i,sf,rd:d[sf+'>'+(run[i+n]||'')]||d[sf]||''}); i+=n; }
  return out;
}
// Palabras con kanji de un texto; los kanji sin lectura conocida salen con la casilla vacía
function textTokens(text,off=0){
  const out=[]; for(const m of text.matchAll(JP_RUN)){ const run=m[0]; if(![...run].some(c=>KJ_CH.test(c))) continue;
    const known=FURI[run]!==undefined; const ts=known?parseFuri(run,FURI[run]):guessFuri(run);
    if(known) for(const g of guessFuri(run)) if(!ts.some(t=>g.i<t.i+t.sf.length&&t.i<g.i+g.sf.length)) ts.push({...g,rd:''});
    for(const t of ts.sort((a,b)=>a.i-b.i)) out.push({...t,i:off+m.index+t.i}); }
  return out;
}
// Texto japonés de un campo: la frase entera y los trozos que la app muestra por separado
function jpParts(text,cloze){ if(!cloze) return {full:text,bits:[{t:text,o:0}]}; const c=parseCloze(text), mid=c.answers[0]||''; return {full:c.pre+mid+c.post,mid:{t:mid,o:c.pre.length},bits:[{t:c.pre,o:0},{t:mid,o:c.pre.length},{t:c.post,o:c.pre.length+mid.length}]}; }
const edW=v=>'width:'+(Math.max(1.4,v.length)+.7)+'em';
// La frase tal como se ve en la app, con cada lectura encima de su kanji y editable ahí mismo
function furiLine(text,toks,onEdit){
  const line=h('div',{class:'ed-line',lang:'ja'}); let c=0;
  for(const t of toks){ if(t.i<c) continue; if(t.i>c) line.append(text.slice(c,t.i));
    const inp=h('input',{type:'text',lang:'ja',value:t.rd,'aria-label':t.sf,autocapitalize:'off',autocomplete:'off',spellcheck:'false',style:edW(t.rd),class:t.rd?null:'bad',oninput:e=>{ const v=e.target.value.trim(); inp.style.cssText=edW(v); inp.classList.toggle('bad',!v); onEdit(t,v); }});
    line.append(h('label',{class:'ed-tok'},inp,h('span',{class:'jp'},t.sf))); c=t.i+t.sf.length; }
  if(c<text.length) line.append(text.slice(c)); return line;
}
const furiBox=()=>h('div',{class:'ed-furi'});
const furiHint=()=>h('div',{class:'small muted'},tr('Toca la lectura encima del kanji para corregirla'));
// Lecturas: el furigana va dentro del propio texto, [palabra|lectura|significado]
function readingFuriPanel(ta){
  const wrap=furiBox(); let segs=[];
  const draw=()=>{ segs=[]; const toks=[]; let last=0, text=''; const v=ta.value;
    for(const m of v.matchAll(/\[([^\[\]|]+)\|([^\[\]|]+)\|([^\[\]|]*)\]/g)){ const pre=v.slice(last,m.index); segs.push(pre); text+=pre; const t={i:text.length,sf:m[1],rd:m[2],gl:m[3],mod:false}; segs.push(t); if([...m[1]].some(c=>KJ_CH.test(c))) toks.push(t); text+=m[1]; last=m.index+m[0].length; }
    segs.push(v.slice(last)); text+=v.slice(last);
    wrap.innerHTML=''; wrap.hidden=!toks.length; wrap.append(furiHint(),furiLine(text,toks,(t,x)=>{ t.rd=x; t.mod=true; ta.value=segs.map(s=>typeof s==='string'?s:'['+s.sf+'|'+s.rd+'|'+s.gl+']').join(''); })); };
  draw(); ta.addEventListener('input',draw);
  return {el:wrap,wrong:()=>segs.find(s=>s.mod&&!/^[ぁ-ゖァ-ヺー・]+$/.test(s.rd))};
}
function furiPanel(ta,cloze){
  const orig=ta.value, mods=new Map(); let toks=[]; const wrap=furiBox();
  const draw=()=>{
    const P=jpParts(ta.value,cloze), seen={}; toks=P.bits.flatMap(b=>textTokens(b.t,b.o));
    wrap.innerHTML=''; wrap.hidden=!toks.length;
    for(const t of toks){ const n=seen[t.sf]=(seen[t.sf]||0)+1, id=t.id=t.sf+'#'+n; t.mod=mods.has(id)&&mods.get(id)!==t.rd; if(mods.has(id)) t.rd=mods.get(id);
    }
    wrap.append(furiHint(),furiLine(P.full,toks,(t,v)=>{ mods.set(t.id,v); t.rd=v; t.mod=true; }));
  };
  draw(); ta.addEventListener('input',draw);
  const api={el:wrap, changed:()=>ta.value.trim()!==orig.trim(), modded:()=>toks.some(t=>t.mod), toks:()=>toks,
    missing:()=>toks.some(t=>!t.rd), wrong:()=>toks.find(t=>t.rd&&!/^[ぁ-ゖァ-ヺー・]+$/.test(t.rd)),
    kana:(from,text)=>{ let out='',c=0; for(const t of toks){ const a=t.i-from; if(a<c||a+t.sf.length>text.length) continue; out+=text.slice(c,a)+t.rd; c=a+t.sf.length; } return out+text.slice(c); },
    // furigana que hay que guardar: el de los textos nuevos y el que se ha corregido a mano
    writes:()=>{ const P=jpParts(ta.value.trim(),cloze), out=new Map(); const lead=ta.value.length-ta.value.trimStart().length;
      for(const b of [...P.bits,...(cloze?[{t:P.full,o:0}]:[])]) for(const m of b.t.matchAll(JP_RUN)){ const run=m[0], s=b.o+m.index+(cloze?0:lead);
        const inn=toks.filter(t=>t.i>=s&&t.i+t.sf.length<=s+run.length); if(!inn.length) continue;
        if(!(inn.some(t=>t.mod)||(FURI[run]===undefined&&api.changed()))) continue;
        out.set('f|'+run,inn.filter(t=>t.rd).map(t=>t.sf+'|'+t.rd).join(';')); }
      return [...out].map(([key,value])=>({key,path:'furi',value})); }};
  return api;
}

// ---------- Formulario ----------
// Campos editables de cada tipo de ítem: [ruta, etiqueta, tipo]
function editFields(key){
  const o=editRoots(key)[0], F=[]; const has=(p,l,t)=>{ if(o[p]!=null) F.push([p,l,t]); };
  const each=(root,p,pre,l,t)=>(root[p]||[]).forEach((x,i)=>F.push([pre+p+'.'+i,tr(l)+' '+(i+1),t]));
  if(key[0]==='v') F.push(['w','Palabra','str'],['r','Lectura','str'],['m','Significado','list'],['kj','Con kanji','furi'],['ex','Ejemplo','jp'],['es','Traducción','text']);
  else if(key[0]==='k') F.push(['m','Significado','list'],['on','On','list'],['kun','Kun','list'],['mn','Mnemotecnia','text']);
  else if(key[0]==='g'){ const X=GRAM_EXT[o.id]||{}; F.push(['t','Punto','furi'],['s','Estructura','furi']); if((X.about||[]).length) each(X,'about','X.','Cómo se usa','furi'); F.push(['e','Explicación breve','furi']); if(X.ojo!=null) F.push(['X.ojo','Ojo','furi']); each(o,'ex','','Ejemplo','cloze'); each(X,'m','X.','Más ejemplos','pair'); each(X,'r','X.','Comparación','rel'); }
  else if(key[0]==='x') F.push(['j','Frase','jp'],['es','Traducción','text']);
  else if(key[0]==='r'){ has('title','Título','str'); has('sub','Subtítulo','str'); has('t','Texto','reading'); has('es','Traducción','text'); each(o,'q','','Pregunta','question'); }
  else if(key[0]==='q'){ has('w','Palabra','str'); has('pre','Antes','str'); each(o,'parts','','Parte','str'); has('post','Después','str'); has('s','Frase','text'); each(o,'lines','','Diálogo','line'); has('j','Frase','furi'); has('p','Texto','text'); if(typeof o.q==='string') has('q','Pregunta','text'); else each(o,'q','','Pregunta','question'); if(o.o) F.push(['o','Opciones','options']); has('why','Explicación (en español)','text'); }
  return F;
}
const JPISH=new Set(['w','r','ex','j','title','kj','t','s','pre','post','p','on','kun','q']);
function edArea(v,jp){ const ta=h('textarea',{rows:1,lang:jp?'ja':null,spellcheck:'false'}); ta.value=v??''; const fit=()=>{ ta.style.height='auto'; ta.style.height=Math.max(44,ta.scrollHeight+2)+'px'; }; ta.addEventListener('input',fit); ta._fit=fit; return ta; }
class EditError extends Error{ constructor(msg,el){ super(msg); this.el=el; } }
function optionsEditor(list,ans){
  let a=ans; const name='o'+Math.random().toString(36).slice(2); const ins=list.map(x=>h('input',{type:'text',lang:'ja',value:x,style:'flex:1;min-width:0'}));
  const el=h('div',{class:'stack',style:'gap:6px'}, h('div',{class:'small muted'},tr('Marca la respuesta correcta')), ins.map((inp,i)=>h('div',{class:'row',style:'flex-wrap:nowrap;align-items:center;gap:8px'}, h('input',{type:'radio',name,checked:i===ans,'aria-label':tr('Respuesta correcta')+' '+(i+1),onchange:()=>{ a=i; }}), inp)));
  return {el,get:()=>{ const o=ins.map(i=>i.value.trim()); const bad=o.findIndex(x=>!x); if(bad>=0) throw new EditError(tr('No puede quedar vacío'),ins[bad]); if(new Set(o).size!==o.length) throw new EditError(tr('Hay opciones repetidas'),ins[0]); return {o,a}; }};
}
// Un campo del formulario: {el, get()} donde get() devuelve los cambios que hay que guardar
function editWidget(key,path,label,type){
  const cur=currentVal(key,path), jp=JPISH.has(path.split('.')[0]); const box=h('div',{class:'ed-field'}, h('div',{class:'ed-label'},tr(label)));
  const need=(ta)=>{ const v=ta.value.trim(); if(!v) throw new EditError(tr('No puede quedar vacío'),ta); return v; };
  const out=v=>sameVal(v,cur)?[]:[{key,path,value:v}];
  const furi=(ta,cloze)=>{ const f=furiPanel(ta,cloze); f.check=strict=>{ const w=f.wrong(); if(w) throw new EditError(tr('La lectura debe ir en kana')+': '+w.sf,ta); if(strict&&(f.changed()||f.modded())&&f.missing()) throw new EditError(tr('Falta la lectura de algún kanji'),ta); }; return f; };
  const sub=t=>h('div',{class:'small muted'},tr(t));
  if(type==='list'){ const ta=edArea((cur||[]).join('\n'),jp); box.append(sub('Uno por línea'),ta); return {el:box,get:()=>{ const v=ta.value.split('\n').map(x=>x.trim()).filter(Boolean); if(!v.length&&path==='m') throw new EditError(tr('No puede quedar vacío'),ta); return out(v); }}; }
  if(type==='str'){ const inp=h('input',{type:'text',lang:jp||/^parts/.test(path)?'ja':null,value:cur??''}); box.append(inp); const opt=['kj','sub','pre','post'].includes(path);
    return {el:box,get:()=>{ const v=inp.value.trim(); if(!v&&!opt) throw new EditError(tr('No puede quedar vacío'),inp); if(path==='r'&&!/^[ぁ-ゖァ-ヺー・〜～、 ]+$/.test(v)&&v!==cur) throw new EditError(tr('La lectura debe ir en kana'),inp); return !v&&cur==null?[]:out(v); }}; }
  if(type==='options'){ const o=editRoots(key)[0], ed=optionsEditor(o.o,o.a); box.append(ed.el); return {el:box,get:()=>{ const v=ed.get(); return [...out(v.o),...(v.a!==o.a?[{key,path:'a',value:v.a}]:[])]; }}; }
  if(type==='question'){ const q=edArea(cur.q,true), ed=optionsEditor(cur.o,cur.a), w=cur.why!=null?edArea(cur.why):null; if(cur.q!=null) box.append(q); box.append(ed.el); if(w) box.append(sub('Explicación (en español)'),w); return {el:box,get:()=>{ const v={...cur,...ed.get()}; if(cur.q!=null) v.q=need(q); if(w) v.why=w.value.trim(); return out(v); }}; }
  if(type==='reading'){ const ta=edArea(cur,true), f=readingFuriPanel(ta); box.append(f.el,h('div',{class:'small muted'},tr('Formato: [palabra|lectura|significado]. Conserva los corchetes y las barras.')),ta); return {el:box,get:()=>{ const w=f.wrong(); if(w) throw new EditError(tr('La lectura debe ir en kana')+': '+w.sf,ta); const v=need(ta); if(v!==cur&&/[\[\]|]/.test(v.replace(/\[[^\[\]|]+\|[^\[\]|]+\|[^\[\]|]*\]/g,''))) throw new EditError(tr('Revisa los corchetes: [palabra|lectura|significado]'),ta); return out(v); }}; }
  if(type==='text'){ const ta=edArea(cur,jp); box.append(ta); return {el:box,get:()=>{ const v=cur?need(ta):ta.value.trim(); return !v&&cur==null?[]:out(v); }}; }
  if(type==='rel'){ const ta=edArea(cur.d), f=furi(ta); box.append(h('div',{class:'small jp'},cur.t),f.el,ta); return {el:box,get:()=>{ f.check(); return [...out({...cur,d:need(ta)}),...f.writes()]; }}; }
  if(type==='furi'||type==='jp'){ const ta=edArea(cur,type==='jp'||key[0]!=='g'), f=furi(ta); box.append(f.el,ta);
    return {el:box,get:()=>{ f.check(type==='jp'); const v=cur&&path!=='kj'?need(ta):ta.value.trim(); const ch=!v&&cur==null?[]:[...out(v),...f.writes()];
      if(key[0]==='x'&&path==='j'&&(f.changed()||f.modded())) ch.push({key,path:'kana',value:{j:v,k:f.kana(ta.value.length-ta.value.trimStart().length,v)}});
      return ch; }}; }
  // frase + traducción (ejemplos de gramática y diálogos)
  const cloze=type==='cloze', ta=edArea(cur.j,true), f=furi(ta,cloze), es=type==='line'?null:edArea(cur.s), hint=cloze&&cur.h!=null?h('input',{type:'text',value:cur.h}):null;
  if(type==='line') box.append(sub(cur.s)); box.append(f.el);
  if(cloze) box.append(h('div',{class:'small muted'},tr('Entre [ ] va la respuesta; con | se separan las alternativas.')));
  box.append(ta); if(es) box.append(sub('Traducción'),es); if(hint) box.append(sub('Pista'),hint);
  return {el:box,get:()=>{ f.check(true); const v={...cur,j:need(ta)}; if(es) v.s=need(es); if(hint) v.h=hint.value.trim();
    if(cloze){ if(v.j!==cur.j&&!/^[^\[\]|]*\[[^\[\]|]+(\|[^\[\]|]+)*\][^\[\]|]*$/.test(v.j)&&!/\].*\[/s.test(cur.j)) throw new EditError(tr('La respuesta debe ir entre [ ]'),ta);
      const P=jpParts(ta.value,true), was=jpParts(cur.j,true); const inMid=f.toks().some(t=>t.mod&&t.i>=P.mid.o&&t.i<P.mid.o+P.mid.t.length);
      if(P.mid.t!==was.mid.t||inMid){ if(hasKanji(P.mid.t)) v.k=f.kana(P.mid.o,P.mid.t); else delete v.k; } }
    return [...out(v),...f.writes()]; }};
}
const editBtn=key=>canEditKey(key)?h('button',{class:'btn sm ghost',onclick:e=>{ e.stopPropagation(); openEditor(key); }},tr('Editar'),EDITS.some(r=>(r.item||r.key)===key)?h('span',{class:'badge soft',style:'margin-left:6px'},tr('Editado')):null):null;
async function openEditor(key){
  if(!canEditKey(key)) return;
  if(EXT_STATE!==2) await loadExt(); if(EXT_STATE!==2){ toast(tr('Sin conexión')); return; }
  await pullEdits();
  const fields=editFields(key), names=Object.fromEntries(fields.map(([p,l])=>[p,tr(l)])); names.a=tr('Respuesta correcta');
  const ws=fields.map(([p,l,t])=>editWidget(key,p,l,t));
  const snap=()=>box?[...box.querySelectorAll('.ed-field input,.ed-field textarea')].map(i=>i.type==='radio'?i.checked:i.value).join('\n'):'';
  let box,veil,start; const close=()=>{ box.remove(); veil.remove(); };
  const askClose=()=>{ if(snap()===start) close(); else { foot.hidden=true; leave.hidden=false; } };
  const open=reportsOf(key).filter(r=>r.status==='open');
  const cbRep=h('input',{type:'checkbox',checked:true}), cbRev=h('input',{type:'checkbox',checked:true}), err=h('div',{class:'small',role:'alert',style:'color:var(--warn)'});
  const save=h('button',{class:'btn primary',onclick:async()=>{
    err.textContent=''; let changes;
    try{ const m=new Map(); for(const c of ws.flatMap(w=>w.get())) m.set(c.key+'\n'+c.path,c); changes=[...m.values()]; }
    catch(e){ err.textContent=e.message; if(e.el){ e.el.scrollIntoView({block:'center'}); e.el.focus(); } return; }
    save.disabled=true;
    try{
      const n=await commitEdits(key,changes);
      if(open.length&&cbRep.checked){ const u=await sb.from('content_reports').update({status:'fixed',resolved_email:USER.email||null,resolved_at:new Date().toISOString()}).in('id',open.map(r=>r.id).filter(Boolean)); if(u.error) throw u.error; open.forEach(r=>{ r.status='fixed'; }); saveReportsLocal(); }
      if(!REVIEWED[key]&&cbRev.checked) await setReviewed(key,true);
      close(); refreshLive(key); toast(n?tr('Guardado: ya se ve en todos los dispositivos'):tr('Sin cambios'));
    }catch(e){ save.disabled=false; err.textContent=tr('No se pudo guardar')+': '+(e.message||e); }
  }},tr('Guardar'));
  const foot=h('div',{class:'row'}, h('button',{class:'btn',onclick:askClose},tr('Cancelar')), h('span',{class:'sp'}), save);
  const leave=h('div',{class:'row',hidden:true}, h('span',{class:'small',style:'flex:1'},tr('¿Salir sin guardar?')), h('button',{class:'btn',onclick:()=>{ leave.hidden=true; foot.hidden=false; }},tr('Seguir editando')), h('button',{class:'btn warn',onclick:close},tr('Salir')));
  const hist=h('details',{class:'gs-more'},h('summary',{},tr('Historial de cambios'))); hist.addEventListener('toggle',()=>{ if(hist.open&&!hist._d){ hist._d=true; editHistory(key,names,()=>{ close(); refreshLive(key); openEditor(key); }).then(x=>hist.append(x)); } });
  box=h('div',{class:'card ed-box',role:'dialog','aria-modal':'true','aria-label':tr('Editar')}, h('div',{class:'ed-body stack'}, h('h3',{},tr('Editar')), ws.map(w=>w.el), hist),
    h('div',{class:'ed-foot stack'}, open.length?h('label',{class:'row small ed-check'},cbRep,tr('Marcar sus avisos como corregidos')):null, !REVIEWED[key]?h('label',{class:'row small ed-check'},cbRev,tr('Marcar revisado')):null, err, foot, leave));
  veil=h('div',{style:'position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.35)',onclick:askClose});
  document.body.append(veil,box); box.querySelectorAll('textarea').forEach(t=>t._fit&&t._fit()); start=snap();
}
const editValText=v=>v==null?'—':typeof v==='string'?v:Array.isArray(v)?v.join('、'):typeof v==='object'?[v.j||v.q||v.d,typeof v.s==='string'?v.s:null,v.o&&v.o.map((x,i)=>(i===v.a?'✓':'')+x).join(' / ')].filter(Boolean).join('\n'):String(v);
async function editHistory(key,names,after){
  const box=h('div',{class:'stack',style:'gap:8px;margin-top:8px'});
  try{ const r=await sb.from('content_edits_log').select('*').eq('item',key).neq('path','kana').order('id',{ascending:false}).limit(60); if(r.error) throw r.error;
    if(!r.data.length) box.append(h('div',{class:'small muted'},tr('Todavía no hay cambios.')));
    for(const x of r.data){ const f=x.key.startsWith('f|'); const val=v=>f?String(v||'—').replace(/\|/g,'（').replace(/;/g,'）　')+(v?'）':''):editValText(v);
      box.append(h('div',{class:'ed-hist'}, h('div',{class:'row between small muted'}, h('span',{},f?tr('Furigana')+': '+x.key.slice(2):(names[x.path]||x.path)), h('span',{},new Date(x.at).toLocaleString(revLang()==='ja'?'ja-JP':'es-ES',{dateStyle:'short',timeStyle:'short'})+(x.editor_email?' · '+x.editor_email.split('@')[0]:''))),
        h('div',{class:'small jp ed-old'},val(x.old_value)), h('div',{class:'small jp'},val(x.new_value)),
        h('div',{class:'row'},h('span',{class:'sp'}),h('button',{class:'btn sm ghost',onclick:async e=>{ e.currentTarget.disabled=true; try{ await commitEdits(key,[{key:x.key,path:x.path,value:x.old_value}]); toast(tr('Restaurado')); after(); }catch(er){ toast(tr('No se pudo guardar')+': '+er.message); } }},tr('Volver al texto anterior'))))); }
  }catch(e){ box.append(h('div',{class:'small muted'},tr('No se pudo leer')+': '+e.message)); }
  return box;
}
applyEdits();
