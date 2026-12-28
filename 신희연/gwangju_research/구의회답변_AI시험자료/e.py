import re,html,subprocess,urllib.parse,os,time
def cl(s): return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]*>',' ',re.sub(r'<(script|style).*?</\1>','',s,flags=re.S))))
def T(u):
    f=f'min/{u}.html'
    if not os.path.exists(f): subprocess.run(['curl','-sL','-m','60','https://gjdc-assem.donggu.kr/viewer/minutes.do?uid='+u,'-o',f]); time.sleep(.3)
    return cl(open(f,encoding='utf-8',errors='replace').read())
def S(k,th='10',pg=1):
    u='https://gjdc-assem.donggu.kr/promote/minutes/search.do?'+urllib.parse.urlencode({'th_sch':th,'sess_sch':'all','cmt_sch':'all','mem_sch':'','schwrd':k,'page':pg})
    s=subprocess.run(['curl','-sL','-m','30',u],capture_output=True).stdout.decode('utf-8','replace')
    out=[]
    for r in re.findall(r'<tr.*?</tr>',s,flags=re.S):
        m=re.search(r'uid=(\d+)',r)
        if m: out.append((m[1],re.sub(r'\s+',' ',re.sub('<[^>]*>',' ',r)).strip()))
    return out
