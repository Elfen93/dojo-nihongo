# Convierte las frases de ejemplo de la ficha ampliada en ejercicios de completar: data/gram_gaps.json = {id:[[nº de frase,"respuesta|alternativas","palabra"]]}
# Uso: OUT=gram.json (volcado de los puntos: id, lv, ex, m) → python3 -I tools/gen_gaps.py gram.json
import json,re,sys
from sudachipy import dictionary,tokenizer
G=json.load(open(sys.argv[1])); tk=dictionary.Dictionary().create(); A_=tokenizer.Tokenizer.SplitMode.A
kj=re.compile('[一-龯々]')
def toks(j):
    p=0;o=[]
    for t in tk.tokenize(j,A_): o.append((p,p+len(t.surface()),t.part_of_speech()[0],t.part_of_speech()[1],t.dictionary_form())); p=o[-1][1]
    return o
END=r'(?=。|？)'
# puntos conjugados de N5: qué terminación se pide
SUF={'masu':r'(ませんでした|ました|ません|ます)'+END,'te-form':r'[てで](?=、)','te-kudasai':r'[てで]ください','te-iru':r'[てで]います','te-mo-ii':r'[てで]もいい','te-wa-ikemasen':r'[てで]はいけません','mashou':r'(ましょう|ませんか)'+END,'tai':r'(たくない|たかった|たい)','ni-iku':r'に(?=[^。]*[行来帰])','nai-form':r'ない'+END,'naide-kudasai':r'ないでください','ta-form':r'[ただ]'+END,'ta-koto-ga-aru':r'[ただ]ことがあり(ますか|ます|ません)','tari-tari':r'[ただ]り(?=、)','ta-hou-ga-ii':r'([ただ]|ない)ほうがいい','koto-ga-dekiru':r'ことができ(ますか|ます|ません)','mae-ni':r'(前に|[てで]から)','masen-ka-invite':r'ましょうか'+END,'te-kara':r'[てで]から','to-omou':r'と思います'+END}
def conj(id,j):
    m=next((x for x in re.finditer(SUF[id],j) if j[max(0,x.start()-1):x.start()]!='冷'),None); T=toks(j)
    if not m: return None
    c=[t for t in T if t[0]<=m.start() and t[2] in('動詞','形容詞') and t[4] not in('いる','ある','ない')or t[0]<m.start() and t[4] in('いる',) and t[2]=='動詞' and not kj.search(j)]
    if not c: return None
    h=c[-1]; between=[t for t in T if h[1]<=t[0]<m.start()]
    if any(t[2] not in('助動詞','助詞') and t[4]!='ない' or t[4] in('を','は','が','も') for t in between): return None
    st=h[0]; x=h[4]; notes=[]
    if x=='かける' and j[st-1:st]=='出': st-=1; x='出かける'
    a=j[st:m.end()]
    if id not in('nai-form','naide-kudasai','te-wa-ikemasen') and re.search('ない|ません(?!か)',a): notes.append('negativo')
    if id in('masu','tai') and re.search('でした|ました|かった',a): notes.append('pasado')
    if id=='mashou' and a.endswith('ませんか'): notes=['invitación']
    if id=='ta-koto-ga-aru' and a.endswith('か'): notes.append('pregunta')
    return [a,', '.join([x,' '.join(notes[::-1])]) if notes else x]
MAN={
 'adj-i-na':{0:('新しい','新しい'),1:('有名な','有名'),2:('親切な','親切'),3:('白い','白い'),4:('便利な','便利'),5:('小さい','小さい')},
 'adj-past-neg':{0:('簡単でした','簡単, pasado'),1:('広くありません|広くない','広い, negativo'),2:('忙しくなかった','忙しい, pasado negativo'),3:('よかった','いい, pasado'),4:('静かじゃありませんでした|静かではありませんでした','静か, pasado negativo'),5:('寒くない','寒い, negativo')},
 'dictionary-form':{0:('作ること','作る + こと'),1:('走るの|走ること','走る + の'),2:('話すの|話すこと','話す + の'),3:('撮ること|撮るの','撮る + こと'),4:('歌うの|歌うこと','歌う + の'),5:('起きるの|起きること','起きる + の')},
 'counter':{0:('六つ','六 + つ'),1:('十人','十 + 人'),2:('三枚','三 + 枚'),3:('二本','二 + 本'),4:('二匹','二 + 匹'),5:('一本','一 + 本')},
 'ni-naru':{1:('夜になりました','夜, pasado'),2:('上手になりました','上手, pasado'),3:('暗くなりました','暗い, pasado')},
 'to-iu':{0:('と言いました','言う, pasado'),1:('と言っていました','言う + ていた'),2:('と言いました|と言っていました','言う, pasado'),4:('と言いました','言う, pasado'),5:('と言いました|と言っていました','言う, pasado')},
 'nagara-kata':{0:('使い方','使う + 方'),1:('かけ方','かける + 方'),2:('書き方','書く + 方'),3:('覚え方','覚える + 方'),4:('行き方','行く + 方'),5:('話し方','話す + 方')},
}
# frases que no sirven como hueco, y formas intercambiables que se aceptan entre sí
SKIP={('desu',6)}
SKIP_ID={'sasete-kudasai'}
ALT={'ni-kuraberu':['に比べて','と比べて','にくらべて','とくらべて'],'to-iu-koto':['ということです','とのことです']}
# huecos escritos a mano (tools/gaps_n4.txt): «nº respuesta|alternativas;palabra» debajo de «#id»
HAND={}; cur=None
for l in open('tools/gaps_n4.txt',encoding='utf-8').read().split('\n'):
    if l.startswith('#'): cur=HAND.setdefault(l[1:].strip(),[])
    elif l.strip():
        i,r=l.split(' ',1); a,_,w=r.partition(';'); cur.append([int(i),a]+([w] if w else []))
out={}
for g in G:
    if g['id'] in HAND:
        for x in HAND[g['id']]:
            if g['m'][x[0]]['j'].count(x[1].split('|')[0])!=1: print('NO ENCAJA',g['id'],x,g['m'][x[0]]['j'])
        out[g['id']]=[x for x in HAND[g['id']] if g['m'][x[0]]['j'].count(x[1].split('|')[0])==1]; continue
    if g['id'] in SKIP_ID: continue
    r=[]
    for i,s in enumerate(g['m']):
        j=s['j']
        if g['id'] in MAN:
            x=MAN[g['id']].get(i)
            if x: r.append([i,x[0],x[1]])
            continue
        if g['id'] in SUF:
            x=conj(g['id'],j)
            if x: r.append([i,*x])
            continue
        if (g['id'],i) in SKIP: continue
        best=None; T=toks(j); B={0}|{t[1] for t in T}
        cand={}
        for e in g['ex']:
            m=re.search(r'\[([^\]]+)\]',e['j'])
            if not m or (kj.search(m[1]) and e.get('h')): continue
            a=m[1].split('|')
            for x in a: cand.setdefault(x,([x]+[y for y in a if y!=x],e.get('h')))
        # en N3 y N2, solo los puntos con una única forma (si hay varias, más de una puede valer)
        if g['lv']>13 and len({c[0][0] for c in cand.values()})>1: continue
        for x in sorted(cand,key=len,reverse=True):
            k=j.find(x)
            if j.count(x)==1 and k in B and k+len(x) in B: best=x;break
        if best:
            a,h=cand[best]
            if h and h.startswith('雨'): h=None
            if a[0] in ALT.get(g['id'],[]): a=[a[0]]+[y for y in ALT[g['id']] if y!=a[0]]
            r.append([i,'|'.join(a)]+([h] if h else []))
    r=[x for x in r if g['m'][x[0]]['j'].count(x[1].split('|')[0])==1]
    if r: out[g['id']]=r
json.dump(out,open('data/gram_gaps.json','w'),ensure_ascii=False,separators=(',',':'))
n5={g['id']:g for g in G}
print(sum(map(len,out.values())),'frases en',len(out),'puntos de',len(G))
if '-v' in sys.argv:
    for k,r in out.items():
        g=n5[k]
        if g['lv']<=int(sys.argv[-1]): print(k,g['t'],' // '.join(g['m'][x[0]]['j'].replace(x[1].split('|')[0],'['+x[1]+']')+('('+x[2]+')' if len(x)>2 else '') for x in r))
