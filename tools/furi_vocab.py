# Fuerza la lectura de la palabra de cada ficha de vocabulario dentro de su propia frase de ejemplo (furigana y voz).
# Sudachi a veces elige otra lectura (鶏肉→けいにく, 辛い→つらい, 描く→えがく, 一日→いちにち…); la ficha sabe la buena.
# Uso: python3 -I tools/furi_vocab.py [n]   (después de tools/furi.py y antes de tools/furi_fix.py; idempotente)
import json,re,glob,sys
P='data/furi.json'; F=json.load(open(P,encoding='utf-8'))
RUN=re.compile(r'[\u3040-\u30ff\u3400-\u9fff〜～々ー・]+'); KJ=re.compile(r'[\u3400-\u9fff々]')
kana=lambda c:'\u3040'<=c<='\u309f'
def trim(sf,rd):
    while len(sf)>1 and len(rd)>1 and kana(sf[-1]) and sf[-1]==rd[-1]: sf,rd=sf[:-1],rd[:-1]
    while len(sf)>1 and len(rd)>1 and kana(sf[0]) and sf[0]==rd[0]: sf,rd=sf[1:],rd[1:]
    return sf,rd
items=[]
for f in sorted(glob.glob('data/vocab*.js')):
    for m in re.finditer(r'\{w:"([^"]+)",r:"([^"]+)"[^{}]*?(?:p:"([^"]*)")?[^{}]*?ex:"([^"]*)"',open(f,encoding='utf-8').read()):
        items.append(m.groups())
ch=[]
for w,r,p,ex in items:
    if not KJ.search(w) or p=='vk' or w in ('来る','する'): continue
    sf,rd=trim(w,r)
    if not KJ.search(sf) or KJ.search(rd): continue
    for run in RUN.findall(ex):
        i=run.find(sf)
        if i<0: continue
        pairs=[x.split('|') for x in F.get(run,'').split(';') if '|' in x]
        pos=[]; cur=0
        for a,b in pairs:
            j=run.find(a,cur)
            if j<0: j=cur
            pos.append((j,a,b)); cur=j+len(a)
        if any(j<=i and j+len(a)>=i+len(sf) and len(a)>len(sf) for j,a,b in pos): continue  # forma parte de una palabra más larga (空き缶)
        if any((j<i<j+len(a)) or (j<i+len(sf)<j+len(a)) for j,a,b in pos): continue  # un token corta la palabra a medias (十日間)
        keep=[(j,a,b) for j,a,b in pos if j+len(a)<=i or j>=i+len(sf)]
        new=sorted(keep+[(i,sf,rd)])
        val=';'.join(a+'|'+b for _,a,b in new)
        if F.get(run)!=val: ch.append((run,F.get(run),val)); F[run]=val
json.dump(F,open(P,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('ejemplos corregidos:',len(ch))
for x in ch[:int(sys.argv[1]) if len(sys.argv)>1 else 0]: print(' ',x)
