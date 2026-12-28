import sys; sys.path.insert(0,'.')
import re,html,json,os
exec(open('e.py').read())
L={}
for p in range(1,12):
    r=S('회의',pg=p)
    new=[x for x in r if x[0] not in L]
    if not new: break
    for u,t in new: L[u]=t
    time.sleep(.3)
C=[]
for u,t in L.items():
    T(u); s=open(f'min/{u}.html',encoding='utf-8',errors='replace').read()
    bl=re.findall(r"<div class='contents-block speaker-block[^']*' data-con_idx='(\d+)' data-member_code='(\d*)'>(.*?)</div>",s,flags=re.S)
    B=[]
    for i,m,x in bl:
        sp=re.search(r'<strong>(.*?)</strong>',x,flags=re.S); 
        B.append(dict(i=int(i),member=bool(m),sp=cl(sp[1]).strip(' ○') if sp else '',t=cl(x[sp.end():] if sp else x).strip()))
    d=re.search(r'20\d\d[-.]\s?\d\d[-.]\s?\d\d',t)
    C.append(dict(uid=u,meta=t,date=d[0] if d else '',b=B))
C.sort(key=lambda c:(c['date'],int(c['uid'])))
json.dump(C,open('corp.json','w'),ensure_ascii=False)
for c in C: print(c['uid'],c['date'],len(c['b']),sum(not b['member'] for b in c['b']),sum(len(b['t']) for b in c['b']),c['meta'][:95])
