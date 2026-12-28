"""사용: python3 find.py '정규식' [시작일 2026.09.07] — 10대 회의록 전체에서 발언을 찾는다"""
import json,re,sys,os
C=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'corp.json')))
r=re.compile(sys.argv[1]); s=sys.argv[2] if len(sys.argv)>2 else ''; n=0
for c in C:
    if c['date']<s: continue
    for b in c['b']:
        m=r.search(b['t'])
        if m:
            n+=1
            if n<=60: print(f"[{c['uid']}#{b['i']}] {c['date']} {'의원' if b['member'] else '공무원'} {b['sp']}: …{b['t'][max(0,m.start()-90):m.end()+130]}…")
print('총',n,'건')
