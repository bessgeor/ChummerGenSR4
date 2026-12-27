"""Writes a wave's review file from the block's own records (stand-in: the task Logs)."""
import os,re,sys,pathlib,json
cycle=sys.argv[5]; block=os.environ.get('BLOCK') if cycle=='1' else None
root,wave,depth,out=pathlib.Path(sys.argv[1]),sys.argv[2],sys.argv[3],pathlib.Path(sys.argv[4])
intent=(root/'.project/intent/INTENT.md').read_text(encoding='utf-8'); sc=dict(re.findall(r'^(\d+)\. (.*)$',intent.split('## Success criteria')[1].split('##')[0],re.M))
L=[];own=[]
for p in sorted((root/'.project/tasks').glob('*.md')):
    t=p.read_text(encoding='utf-8')
    if f'\nwave: {wave}\n' not in t: continue
    i=re.search(r'^id: (.*)$',t,re.M)[1]; ti=re.search(r'^title: (.*)$',t,re.M)[1]
    ac=re.findall(r'^\d+\. (.*)$',t.split('## Acceptance criteria')[1].split('##')[0],re.M)
    L+= [f'## {i} — {ti}: '+('fail' if i==block else 'pass'),'']+(['- ❌ '+ac[0]+' — found: the check of T001 fails on the combined result, src/b.txt:2','  fix: take the second line of src/b.txt back'] if i==block else [f'- ✅ {i}/AC{n} — Verify passed at landing; the block\'s reviewer approved the change' for n,_ in enumerate(ac,1)])+['','Warnings (non-blocking):','- none','','Contract violations (blocking):','- none','']
    own+=re.findall(r'^- SC(\d+)',t.split('## Intent coverage')[1].split('##')[0],re.M)
n=sum(x.startswith('## T') for x in L)
H=[f'# Review — wave {wave}, cycle {cycle}','','Wave verdict: '+('blocked' if block else 'pass'),'Cycle: '+cycle,f'Depth: {depth}',f'Tasks reviewed: {n}','']
if own: L+=['## Intent coverage','']+[y for s in own for y in (f'### SC{s} — {sc[s]}: pass','- ✅ Verify passed at landing','')]
if cycle!='1': L+=['## Fixed since last cycle','','- The file exists. — confirmed fixed: the check of T001 passes on the combined result','']
L+=['## Summary for orchestrator','','- blocked findings: '+('T003 src/b.txt' if block else 'none'),'- repeat offenders: none','- warnings worth a human eye: none']
out.parent.mkdir(parents=True,exist_ok=True); out.write_bytes(('\n'.join(H+L)+'\n').encode('utf-8'))
