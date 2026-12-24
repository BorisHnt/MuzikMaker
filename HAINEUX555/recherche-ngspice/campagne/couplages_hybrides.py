from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import couplages as c
import campagne as lab
import circuit_bending as cb
import numpy as np

def main():
    rows=[]
    for third,drive in ((False,.03),(True,.07)):
        name=f"{'555x3' if third else '555x2'}-TL072-LM386-Drive{drive:g}"
        net=""".include "../../../.././modeles-locaux/ne555-tiers.lib"
VDD vdd 0 PWL(0 0 10u 9)
VPOWER pwr 0 9
"""+c.oscillator("a",440)+c.oscillator("b",448)+c.link("a","b","10k")
        if third:
            net+=c.oscillator("c",55)+c.link("c","b","6.8k")
        net+=c.SUPPLY+c.MODELS["TL072"]+c.MODELS["LM386"]+f"""Bdry dry 0 V=0.5*(V(oa)+V(ob))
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
        p,d=c.run("hybrides",name,net,"v(oa) v(ob) v(src) v(mid) v(out)",
                  "temps_s,sortie_A_v,sortie_B_v,entree_TL072_v,sortie_TL072_v,sortie_LM386_v")
        t,a,b,x,mid,y=d.T
        m=c.timing(t,a,b)
        m.update(nombre_555=3 if third else 2,drive=drive,charge_ohm=8,ordre=["TL072","LM386"])
        rows.append(dict(case=name,famille="hybrides",**cb.render(p,t,x,y,m)))
        print(name,m,flush=True)
    lab.write_rows("couplages-hybrides.csv",rows)
if __name__=="__main__":
    main()

