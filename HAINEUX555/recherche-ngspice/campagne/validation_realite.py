from pathlib import Path
import sys, math
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
import matrice_controles as m
import couplages as c
from couplages_fonctionnels import FUNC
import numpy as np

def amp(a,f):
    net=m.circuit(a)
    out=[]
    for v in (.04,.15,.3,.45,.6):
        dur=max(.035,14/f)
        case=f"{a}-{f}-{v:g}"
        p,d=l.run("validation/amp",case,f"VIN inp 0 SIN(0 {v} {f})\n"+net,
                  f"tran {1/f/100} {dur} 0 {1/f/100}","v(inp) v(out)",".options method=gear reltol=1e-4")
        assert d[-1,0]>.999*dur
        t,x,y=d.T
        t0=dur-8/f
        q=t0+np.arange(4096)*8/(4096*f)
        yy=np.interp(q,t,y)
        h=2*abs(np.fft.rfft(yy)/len(yy))
        out.append(dict(ampli=a,hz=f,entree_v=v,fondamentale_v=h[8],thd_pct=100*np.linalg.norm(h[16:81:8])/h[8],gain_db=20*np.log10(h[8]/v)))
    return out

def burst(a):
    rows=[]
    for step in (2e-6,1e-6):
        net=m.circuit(a)+"""Venv env 0 PWL(0 .012 20m .012 20.05m 1.2 35m 1.2 35.05m .012)
V1 a 0 SIN(0 1 440)
V2 b 0 SIN(0 1 7043)
Bin inp 0 V=V(env)*(.6*V(a)+.4*V(b))
"""
        p,d=l.run("validation/salves",f"{a}-{step:g}",net,f"tran {step} .060 0 {step}",
                  "v(inp) v(out)",".options method=gear reltol=1e-4")
        assert d[-1,0]>.0599
        t,x,y=d.T
        l.csv_array(p/"trace.csv",d,"temps_s,entree_v,sortie_v")
        baseline=np.std(np.interp(np.linspace(.008,.018,4096),t,y))
        # Residual from time-aligned undisturbed two-tone linear fit.
        def design(q):
            return np.column_stack([np.ones(len(q))]+[fun(2*np.pi*f*q) for f in (440,7043) for fun in (np.sin,np.cos)])
        q=np.linspace(.006,.019,4096)
        coef=np.linalg.lstsq(design(q),np.interp(q,t,y),rcond=None)[0]
        q=.03505+np.arange(10000)*2e-6
        err=np.abs(np.interp(q,t,y)-design(q)@coef)
        bad=np.flatnonzero(err>max(.02,.1*baseline))
        rec=0 if not len(bad) else (float((bad[-1]+1)*2) if bad[-1]<len(q)-1 else None)
        rows.append(dict(ampli=a,pas_us=step*1e6,recuperation_us=rec,crete_v=max(abs(y))))
    return rows

def lock(f,step):
    net="VDD vdd 0 PWL(0 0 10u 9)\n"+FUNC+c.oscillator("a",440)+c.oscillator("b",f)+c.link("a","b","47k")
    p,d=l.run("validation/timers",f"B-{f}-{step:g}",net,f"tran {step} .241 0 {step}","v(oa) v(ob)",
              ".options method=gear reltol=1e-4")
    assert d[-1,0]>.24
    return [dict(B_cible_hz=f,pas_us=step*1e6,**c.timing(*d.T))]

def main():
    tasks=[(amp,(a,f)) for a in ("LM741","TL072","NJM4558","LM386") for f in (55,440,1760,7040,14080)]
    tasks += [(burst,(a,)) for a in ("LM741","TL072","NJM4558","LM386")]
    tasks += [(lock,(f,step)) for f in (400,420,435,440,445,460,480) for step in (4e-6,2e-6)]
    def safe(task):
        fn,args=task
        try:return fn.__name__,fn(*args),None
        except Exception as e:return fn.__name__,[],dict(cas=str(args),erreur=str(e))
    results={}
    failures=[]
    with ThreadPoolExecutor(max_workers=5) as pool:
        for name,rows,err in pool.map(safe,tasks):
            results.setdefault(name,[]).extend(rows)
            print(name,len(rows),err or "",flush=True)
            if err:failures.append(err)
    for name,rows in results.items():l.write_rows("validation-"+name+".csv",rows)
    l.write_rows("validation-incidents.csv",failures)
if __name__=="__main__":main()

