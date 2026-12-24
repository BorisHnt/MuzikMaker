from pathlib import Path
import math
import sys
import zipfile
import json
import wave
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import circuit_bending as cb
import numpy as np

ROOT=lab.OUT/"couplages"
cb.ROOT=ROOT
cb.SCALE=16

def run(group,name,net,nodes,header,stop=.401):
    path,d=lab.run(f"couplages/{group}",name,net,f"tran 1u {stop} 0 1u",nodes,
                  ".options method=gear reltol=3e-4")
    if d[-1,0]<stop*.999 or not np.isfinite(d).all():
        raise ValueError(f"{name}: transient incomplete")
    lab.csv_array(path/"trace.csv",d,header)
    return path,d

def oscillator(label,freq):
    cap=1/(math.log(2)*98700*freq)
    return f"""RA{label} vdd d{label} 4.7k
RB{label} d{label} c{label} 47k
CT{label} c{label} 0 {cap:.11g}
CV{label} v{label} 0 10n
RO{label} o{label} 0 100k
CO{label} o{label} 0 15p
X{label} 0 c{label} o{label} vdd v{label} c{label} d{label} vdd NE555
"""

def link(source,dest,r,cap="100n"):
    tag=source+dest
    return f"CCPL{tag} o{source} k{tag} {cap}\nRCPL{tag} k{tag} v{dest} {r}\n"

def timing(t,a,b,c=None):
    use=t>.08
    t=t[use]
    aa=lab.edges(t,a[use],4,True)
    bb=lab.edges(t,b[use],4,True)
    if len(aa)<4 or len(bb)<4:
        raise ValueError(f"Oscillator stalled: {len(aa)}, {len(bb)}")
    p=np.searchsorted(aa,bb)-1
    i=(p>=0)&(p+1<len(aa))
    p=p[i]
    phase=(bb[i]-aa[p])/(aa[p+1]-aa[p])
    phase_resultant=np.abs(np.mean(np.exp(2j*np.pi*phase))) if len(phase) else 0
    data=dict(frequence_A_hz=float(1/np.mean(np.diff(aa))),
              frequence_B_hz=float(1/np.mean(np.diff(bb))),
              coherence_phase_AB=float(phase_resultant),
              A_fronts=len(aa),B_fronts=len(bb))
    if c is not None:
        cc=lab.edges(t,c[use],4,True)
        data["frequence_C_hz"]=float(1/np.mean(np.diff(cc))) if len(cc)>2 else None
    return data

def oscillators(selected=None):
    sweep=[
        ("555x2-reference",[],None),
        ("555x2-A-vers-B-faible",[("a","b","47k")],None),
        ("555x2-A-vers-B-fort",[("a","b","4.7k")],None),
        ("555x2-AB-bidirectionnel",[("a","b","10k"),("b","a","10k")],None),
        ("555x3-C-vers-B",[("a","b","10k"),("c","b","6.8k")],55),
        ("555x3-boucle-ABC",[("a","b","10k"),("b","c","10k"),("c","a","10k")],73),
        ("555x3-modulation-croisee",[("a","b","4.7k"),("b","a","10k"),
                                    ("c","a","3.3k"),("c","b","6.8k")],37),
    ]
    rows=[]
    for name,links,third in sweep:
        if selected is not None and name not in selected:
            continue
        core=""".include "../../../.././modeles-locaux/ne555-tiers.lib"
VDD vdd 0 PWL(0 0 10u 9)
"""+oscillator("a",440)+oscillator("b",448)
        if third:
            core+=oscillator("c",third)
        core+="".join(link(s,d,r) for s,d,r in links)
        if third:
            core+="Bmix out 0 V=0.36*V(oa)+0.36*V(ob)+0.28*V(oc)\n"
            cols="v(oa) v(ob) v(out) v(oc) v(va) v(vb) v(vc)"
            header="temps_s,sortie_A_v,sortie_B_v,melange_v,sortie_C_v,control_A_v,control_B_v,control_C_v"
        else:
            core+="Bmix out 0 V=0.5*(V(oa)+V(ob))\n"
            cols="v(oa) v(ob) v(out) v(va) v(vb)"
            header="temps_s,sortie_A_v,sortie_B_v,melange_v,control_A_v,control_B_v"
        p,d=run("555",name,core,cols,header)
        t,a,b,y=d[:,:4].T
        m=timing(t,a,b,d[:,4] if third else None)
        m.update(nombre_555=3 if third else 2,liens=[dict(de=s,vers=v,serie=r) for s,v,r in links])
        rows.append(dict(case=name,famille="555",**cb.render(p,t,a,y,m)))
        print(name,m,flush=True)
    return rows

SUPPLY="""VP vp 0 15
VN vn 0 -15
"""
MODELS={
    "LM741":'.include "../../../.././modeles-locaux/lm741/lm741.lib"\n',
    "TL072":'.include "../../../.././modeles-locaux/TL072.301"\n',
    "LM386":'.include "../../../.././modeles-locaux/LM386.sub"\n',
}
def op(model,tag,inp,out,gain):
    return f"""X{tag} {inp} inv{tag} vp vn {out} {model}
RF{tag} {out} inv{tag} {(gain-1)*1000}
RG{tag} inv{tag} 0 1k
RL{tag} {out} 0 10k
"""

def amps():
    rows=[]
    for first,second,tag,input_amp in (
            ("LM741","TL072","deux-tons",.04),("TL072","LM741","deux-tons",.04),
            ("LM741","TL072","deux-tons",.18),("TL072","LM741","deux-tons",.18),
            ("LM741","TL072","train-555",.18),("TL072","LM741","train-555",.18)):
        name=f"{first}-{second}-{tag}-V{input_amp:g}"
        if tag=="deux-tons":
            stimulus=f"""VLOW lo 0 SIN(0 {input_amp/2} 440)
VHIGH hi 0 SIN(0 {input_amp/2} 7040)
Bsrc src 0 V=V(lo)+V(hi)
"""
        else:
            stimulus=f"Vsrc src 0 PULSE({-input_amp} {input_amp} 2m 2u 2u 1.18m 2.279m)\n"
        gain={"LM741":20,"TL072":5}
        core=SUPPLY+MODELS[first]+MODELS[second]+stimulus
        core+=op(first,"F","src","mid",gain[first])+op(second,"S","mid","out",gain[second])
        p,d=run("amplis",name,core,"v(src) v(mid) v(out)",
                "temps_s,entree_v,etage_1_v,sortie_v")
        t,x,mid,y=d.T
        stable=t>.08
        m=dict(ordre=[first,second],entree=tag,commande_v=input_amp,
               eff_etage1_v=float(np.std(mid[stable])),cretes_sortie_v=[float(y[stable].min()),float(y[stable].max())])
        if tag=="deux-tons":
            grid=.1+np.arange(96000)/384000
            vy=np.interp(grid,t,y)
            m["amplitudes_tons_vcrete"]={str(f):float(2*abs(np.mean(vy*np.exp(-2j*np.pi*f*grid))))
                for f in (440,6600,7040,7480,7920,13200)}
        rows.append(dict(case=name,famille="amplis",**cb.render(p,t,x,y,m)))
        print(name,m,flush=True)
    return rows

def cascade():
    rows=[]
    for gain in (.015,.055):
        name=f"555-TL072-LM386-Drive{gain:g}"
        core=SUPPLY+MODELS["TL072"]+MODELS["LM386"]+f"""VDD pwr 0 9
Vsrc src 0 PULSE(-0.15 0.15 2m 2u 2u 1.18m 2.279m)
{op("TL072","PRE","src","mid",10)}
Eatten drv 0 mid 0 {gain}
Ccouple drv inp 1u
Rin inp 0 100k
Xamp g1 0 inp 0 pin pwr byp g8 LM386
Rref1 g1 0 1G
Rref8 g8 0 1G
CB byp 0 10u
CO pin out 250u
RL out 0 8
"""
        p,d=run("amplis",name,core,"v(src) v(mid) v(out)",
                "temps_s,entree_v,etage_1_v,sortie_v")
        t,x,mid,y=d.T
        mask=t>.15
        power=float(np.mean(y[mask]**2)/8)
        m=dict(ordre=["TL072","LM386"],attenuation=gain,charge_ohm=8,puissance_moyenne_w=power,
               source="train d'impulsions à 555 rejoué")
        rows.append(dict(case=name,famille="amplis",**cb.render(p,t,x,y,m)))
        print(name,m,flush=True)
    return rows

def main():
    rows=[]
    failures=[]
    for experiment in (oscillators,amps,cascade):
        try:
            rows.extend(experiment())
        except Exception as exc:
            failures.append(dict(experiment=experiment.__name__,error=str(exc)))
            print(str(exc),flush=True)
    lab.write_rows("couplages.csv",rows)
    lab.write_rows("couplages-echecs.csv",failures)

if __name__=="__main__":
    main()
