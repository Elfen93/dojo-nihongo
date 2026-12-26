// Prueba de la variedad de frases en los repasos de gramática
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.stack));
await p.setContent(require('fs').readFileSync(__dirname+'/index.html','utf8'));await p.waitForTimeout(400);
await p.addScriptTag({path:__dirname+'/ext.js'});
const r=await p.evaluate(()=>{ EXT_STATE=2; applyEdits(); const G=[...ITEMS.values()].filter(i=>i.kind==='g'), bad=[], size={};
 for(const g of G){ const pool=gapPool(g), t=tierOf(g.lv).n; (size[t]=size[t]||{})[pool.length]=(size[t][pool.length]||0)+1; if(pool.length-(g.ex.length)!==(GRAM_GAPS[g.id]||[]).length) bad.push([g.id,'se pierde alguna']);
  for(const x of pool.filter(x=>x.id[0]==='m')){ const q=buildPrompt({...g,_ex:x.ex},'gc'); const a=q.cloze.answers[0]; if(!q.check(x.ex.k||a)||(hasKanji(a)&&!x.ex.k)) bad.push([g.id,x.ex]); if(q.cloze.answers.slice(1).some(z=>hasKanji(z)&&!(x.ex.ks||[]).length&&!q.cloze.answers.some(y=>!hasKanji(y)))) bad.push([g.id,'alternativa sin kana',x.ex]); } }
 // repasos seguidos del mismo punto: ninguna frase se repite hasta haber visto todas, y nunca dos veces seguidas
 const sim=id=>{ const it=ITEMS.get('g|'+id), k=keyOf(it), out=[]; S.items[k]={s:3,due:0,c:2,w:0}; for(let i=0;i<20;i++){ S.items[k].s=3; startSession('review',[it]); const pr=SESSION.cur.p; out.push(pr.gap); SESSION.cur.answer='x'; answerCurrent(true); clearTimeout(SESSION&&SESSION.autoT); SESSION=null; } return out; };
 S.settings.autoNext=false; const s1=sim('te-iru'), s2=sim('adj-past-neg'), s3=sim([...ITEMS.values()].find(g=>g.kind==='g'&&gapPool(g).length===3).id);
 // un fallo dentro de la misma sesión también cambia de frase
 const it=ITEMS.get('g|te-iru'); S.items['g|te-iru']={s:3,due:0,c:0,w:0}; startSession('review',[it]); const f1=SESSION.cur.p.gap; SESSION.cur.answer='x'; answerCurrent(false); nextCard(); const f2=SESSION.cur.p.gap; SESSION=null;
 const q=buildPrompt({...it,_ex:gapPool(it).find(x=>x.id==='m2').ex},'gc'); shareFuri(q.ex.j,q.cloze);
 return {bad:bad.slice(0,5),nb:bad.length,size,s1,s2,s3,f1,f2,ex:q.ex,furi:FURI[q.cloze.pre]}; });
const n=(a,k)=>new Set(a.slice(0,k)).size===k&&a.every((x,i)=>x!==a[i+1]);
console.log(JSON.stringify(r)); const ok=!r.nb&&n(r.s1,9)&&n(r.s2,9)&&n(r.s3,3)&&r.f1!==r.f2&&!errs.length; console.log(ok?'OK':'FALLO',errs); await b.close(); process.exit(ok?0:1);})();
