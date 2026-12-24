from pathlib import Path
import sys
import time
sys.path.insert(0,str(Path(__file__).resolve().parent))
import couplages as c
import campagne as lab
import circuit_bending as cb
import numpy as np

def pwl(label,t,y):
    low,high=np.quantile(y[t>.08],[.1,.9])
    threshold=(low+high)/2
    edges=sorted([(e,high) for e in lab.edges(t,y,threshold,True)]+
                 [(e,low) for e in lab.edges(t,y,threshold,False)])
    old=high if y[0]>threshold else low
    points=[(0,old)]
    for e,value in edges:
        if e-1e-6<points[-1][0]:
            continue
        points.extend([(e-1e-6,old),(e+1e-6,value)])
        old=value
    text=[f"{time:.9g} {value:.9g}" for time,value in points]
    return f"V{label} {label} 0 PWL("+"\n+ ".join(
        " ".join(text[i:i+10]) for i in range(0,len(text),10))+")\n"

def main():
    prefixes=("", "F-")
    targets=("555x2-A-vers-B-fort", "555x3-C-vers-B")
    both=lambda prefix: all((c.ROOT/"555"/(prefix+target)/"meta.json").exists() for target in targets)
    deadline=time.monotonic()+80
    while not both("") and time.monotonic()<deadline:
        time.sleep(3)
    prefix=next((p for p in prefixes if both(p)),None)
    if prefix is None:
        raise RuntimeError("No matching pair of rendered source oscillators")
    rows=[]
    for number,suffix,drive in ((2,"555x2-A-vers-B-fort",.035),(3,"555x3-C-vers-B",.035)):
        src=c.ROOT/"555"/(prefix+suffix)
        if not (src/"meta.json").exists():
            raise RuntimeError(f"No rendered oscillator for {suffix}")
        t,a,b=np.loadtxt(src/"trace.csv",delimiter=",",skiprows=1,usecols=(0,1,2)).T
        name=f"555x{number}-rejeu-TL072-LM386"
        net=c.SUPPLY+c.MODELS["TL072"]+c.MODELS["LM386"]+pwl("wa",t,a)+pwl("wb",t,b)+f"""VPOWER pwr 0 9
Bdry dry 0 V=0.5*(V(wa)+V(wb))
C1 dry ac 100n
R1 ac 0 100k
Epre src 0 ac 0 0.035
{c.op("TL072","PRE","src","mid",10)}
Eatten drv 0 mid 0 {drive}
Ccouple drv inp 1u
Rin inp 0 100k
Xamp g1 0 inp 0 pin pwr byp g8 LM386
Rref1 g1 0 1G
Rref8 g8 0 1G
CB byp 0 10u
CO pin out 250u
RL out 0 8
"""
        p,d=c.run("hybrides",name,net,"v(wa) v(wb) v(src) v(mid) v(out)",
                  "temps_s,sortie_A_rejouee_v,sortie_B_rejouee_v,entree_TL072_v,sortie_TL072_v,sortie_LM386_v")
        now,_,_,x,mid,y=d.T
        m=dict(nombre_555=number,drive=drive,charge_ohm=8,ordre=["TL072","LM386"],
               source_timer=src.name,rejeu_front_us=2)
        rows.append(dict(case=name,famille="hybrides",**cb.render(p,now,x,y,m)))
        print(name,m,flush=True)
    lab.write_rows("couplages-hybrides-rejeu.csv",rows)
if __name__=="__main__":
    main()
