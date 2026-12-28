import json,sys
C={c['uid']:c for c in json.load(open('corp.json'))}
for a in sys.argv[2:]:
    u,r=a.split('#'); x,y=map(int,r.split('-')); print('\n##',a,C[u]['date'])
    for b in C[u]['b']:
        if x<=b['i']<=y: print(f"[{b['i']}] {b['sp'][:13]}: {b['t'][:int(sys.argv[1])]}")
