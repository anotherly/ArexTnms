"""Targeted CSS cascade regression (no browser dependency).

Matches the ordinary, descendant, :is and :not selectors used by the dashboard
state/selection rules. Checks winning declarations with CSS specificity,
!important, source order and inherited custom properties. Not a browser renderer.
"""
from pathlib import Path
import re
from dataclasses import dataclass

ROOT=Path(__file__).resolve().parents[1]/'src/main/webapp/css/tnms'
def split_ungrouped(s,sep):
    out=[];start=0;depth=0
    for i,c in enumerate(s):
        if c in '([':depth+=1
        elif c in ')]':depth-=1
        elif c==sep and depth==0:out.append(s[start:i]);start=i+1
    out.append(s[start:])
    return out
@dataclass
class Node:
    tag:str
    classes:set
    parent:object=None
def node(tag, classes='',parent=None):return Node(tag,set(classes.split()),parent)
def chain(sel):
    return [x.strip() for x in split_ungrouped(re.sub(r'\s+',' ',sel.strip()),' ') if x.strip()]
def simple(sel,n):
    if n is None:return False,(0,0,0)
    spec=[0,0,0]
    m=re.match(r'^[a-zA-Z][\w-]*',sel)
    if m:
        if m[0]!=n.tag:return False,(0,0,0)
        spec[2]+=1;sel=sel[len(m[0]):]
    while sel:
        if sel[0]=='.':
            m=re.match(r'^\.([\w-]+)',sel)
            if not m or m[1] not in n.classes:return False,(0,0,0)
            spec[1]+=1;sel=sel[len(m[0]):]
        elif sel.startswith(':is(') or sel.startswith(':not('):
            negate=sel.startswith(':not(')
            start=sel.index('(');depth=1;j=start+1
            while j<len(sel) and depth:
                depth+=(sel[j]=='(')-(sel[j]==')');j+=1
            opts=split_ungrouped(sel[start+1:j-1],',')
            matches=[simple(o.strip(),n) for o in opts]
            yes=any(v[0] for v in matches)
            if yes==negate:return False,(0,0,0)
            # Tested selectors contain only class alternatives of identical specificity.
            sizes=[(0,len(re.findall(r'\.[\w-]+',o)),0) for o in opts]
            for i,v in enumerate(max(sizes)):spec[i]+=v
            sel=sel[j:]
        else:return False,(0,0,0) # unsupported pseudo/attribute/combinator
    return True,tuple(spec)
def match(sel,n):
    parts=chain(sel);total=[0,0,0]
    if not parts:return None
    for index,p in enumerate(reversed(parts)):
        ok,sp=simple(p,n)
        if index:
            while not ok and n is not None:
                n=n.parent;ok,sp=simple(p,n)
        if not ok:return None
        for i,x in enumerate(sp):total[i]+=x
        n=n.parent
    return tuple(total)
def rules(*files):
    out=[]
    for f in files:
        s=re.sub(r'/\*.*?\*/','',f.read_text(),flags=re.S)
        for m in re.finditer(r'([^{}]+)\{([^{}]*)\}',s):
            sels=[x.strip() for x in split_ungrouped(m[1],',')]
            ds=[]
            for decl in m[2].split(';'):
                if ':' not in decl:continue
                k,v=map(str.strip,decl.split(':',1))
                imp=v.endswith('!important');v=v.removesuffix('!important').strip()
                ds.append((k,v,imp))
            for sel in sels:out.append((f.name,sel,ds))
    return out
def cascade(rules,n,prop):
    candidates=[]
    for i,(f,s,ds) in enumerate(rules):
        m=match(s,n)
        if m is None:continue
        for j,(k,v,imp) in enumerate(ds):
            if k==prop or (k=='border' and prop=='border-color') or (k=='background-color' and prop=='background'):
                candidates.append(((imp,*m,i,j),v,f,s))
    if candidates:return max(candidates)[1:]
    if prop.startswith('--') and n.parent:return cascade(rules,n.parent,prop)
    return None
def value(rr,n,k):
    r=cascade(rr,n,k);return r[0] if r else None
def resolve(rr,n,v,roots):
    for _ in range(8):
        def sub(m):
            key=m[1];return roots.get(key) or value(rr,n,key) or m[0]
        new=re.sub(r'var\((--[\w-]+)\)',sub,v)
        if new==v:return v
        v=new
    return v

map_rules=rules(ROOT/'planner-dashboard-map/style.css',ROOT/'dashboard-theme.css')
hex_rules=rules(ROOT/'planner-dashboard-system/style.css',ROOT/'dashboard-theme.css')
for color in ['#ff00cc','#14c4f4','#db8b00']:
 roots={'--orange':color,'--red':'#ff0000','--green':'#3f9e00'}
 for dark in [False,True]:
    body=node('body','embedded-dashboard dashboard-type-map'+(' dashboard-dark' if dark else ''))
    svg=node('svg','route-svg',body)
    for state,accent in [('db-warning',color),('db-critical','#ff0000'),('db-normal','#3f9e00')]:
      for selected in [False,True]:
        watch=node('button','tnms-map-watch-chip tnms-watch-hq watch-chip '+state+(' point-active' if selected else ''),svg)
        logo=node('img','tnms-hq-logo',watch)
        caption=node('span','tnms-hq-caption',watch)
        bg=value(map_rules,watch,'background')
        assert bg==('#17293e' if dark else 'linear-gradient(var(--tnms-state-soft),var(--tnms-state-soft)),#fff'),(dark,state,selected,bg,cascade(map_rules,watch,'background'))
        assert accent in resolve(map_rules,watch,value(map_rules,watch,'border-color'),roots),(dark,state,selected,cascade(map_rules,watch,'border-color'))
        assert value(map_rules,logo,'filter')==('brightness(0) invert(1)' if dark else 'none'),(dark,state,selected,cascade(map_rules,logo,'filter'))
        assert value(map_rules,caption,'color')=='inherit',(dark,state,selected,cascade(map_rules,caption,'color'))
        if selected:assert value(map_rules,watch,'outline')=='2px dashed #2474e5'
    # The plain blue HQ selection has a white logo; unselected plain light has original image.
    no_data=node('button','tnms-map-watch-chip tnms-watch-hq watch-chip db-mnls point-active',svg)
    assert value(map_rules,node('img','tnms-hq-logo',no_data),'filter')=='brightness(0) invert(1)'
    if dark:
      panel=node('div','station-panel',body)
      for cls,accent in [('warn',color),('danger','#ff0000'),('success','#3f9e00')]:
        row=node('div','system-row '+cls,panel)
        em=node('em','',row)
        assert value(map_rules,row,'background')=='linear-gradient(var(--tnms-state-soft),var(--tnms-state-soft)),#182c42'
        assert accent in resolve(map_rules,em,value(map_rules,em,'color'),roots)
    hexbody=node('body','embedded-dashboard dashboard-type-system'+(' dashboard-dark' if dark else ''))
    for cls,accent in [('warning',color),('normal','#3f9e00'),('danger','#ff0000')]:
      for kind in ['figma-summary-item','figma-device','status-chip']:
        item=node('div',kind+' '+cls,hexbody)
        # Dark/Light operating status cards both use dynamic accent.
        assert accent in resolve(hex_rules,item,value(hex_rules,item,'color'),roots)
        assert 'var(--tnms-state-accent)' in value(hex_rules,item,'background')
print('PASS: configured warning color (3 variants), all registered watch states x Light/Dark x selection, AREX logo filter, status cards and hex palette')
