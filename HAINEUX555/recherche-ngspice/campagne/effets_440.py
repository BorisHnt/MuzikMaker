from pathlib import Path
import math
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import circuit_bending as cb
import amplis_experimentaux as exp
import numpy as np
from scipy import signal
from scipy.io import wavfile

OUT=lab.OUT/"effets-440"
cb.ROOT=OUT
cb.SCALE=8
def run(name,kind,net,cols="v(inp) v(out)"):
    p,d=lab.run("effets-440",name,net,"tran 2u .251 0 2u",cols,
                ".options method=gear reltol=3e-4")
    if d[-1,0]<.2509 or not np.isfinite(d).all():
        raise ValueError(f"{name}: truncated")
    t,x,y=d.T
    lab.csv_array(p/"trace.csv",d,"temps_s,entree_v,sortie_v")
    m=cb.render(p,t,x,y,dict(modele=kind,entree_hz=440),duration=.24)
    return dict(case=name,**m)

def bench():
    for offset in (0,1.5,3):
        yield f"AD633-offset{offset:g}","equation publique",f"""VX inp 0 SIN(0 1 440)
VY y 0 SIN({offset} 2 125)
Bprod out 0 V=V(inp)*V(y)/10
Rout out 0 10k
""","v(inp) v(out)"
    for rf in ("100k","470k","1Meg"):
        yield f"CD4069UB-principe-Rf{rf}","paire MOS generique",f"""VD d 0 5
VIN inp 0 SIN(0 1 440)
CI inp src 1u
RI src g 100k
RF out g {rf}
MN out g 0 0 NM
MP out g d d PM
.model NM NMOS(level=1 VTO=.9 KP=100u LAMBDA=.025)
.model PM PMOS(level=1 VTO=-1.15 KP=65u LAMBDA=.025)
RL out 0 100k
""","v(inp) v(out)"
    for offset in (2,2.5,3):
        yield f"CD40106B-principe-biais{offset:g}","Schmitt a seuils choisis",f"""VD d 0 5
VIN inp 0 SIN({offset} 1 440)
Vref ref 0 2.5
Slo out 0 inp ref SM
Shi d out ref inp SM
.model SM SW(Ron=30 Roff=1G Vt=0 Vh=0.4)
CL out 0 50p
RL out 0 100k
""","v(inp) v(out)"
    for threshold in (2.1,2.5,2.9):
        yield f"LM339-principe-seuil{threshold:g}","collecteur ouvert comportemental",f"""VD d 0 5
VIN inp 0 SIN(2.5 1 440)
VTH ref 0 {threshold}
RI inp ip 100k
RH out ip 4700k
Ediff ctrl0 0 ref ip 1
Rlag ctrl0 ctrl 1k
Clag ctrl 0 1n
Bsink out 0 I={{V(out)*(1e-10+(1/60)*(.5+.5*tanh(V(ctrl)/.018)))}}
RP out d 10k
CL out 0 470p
""","v(inp) v(out)"
    for duty in (.2,.5,.75):
        yield f"CD4066B-principe-d{round(duty*100)}","interrupteur Ron fixe",f"""VREF ref 0 2.5
VIN inp ref SIN(0 1 440)
VG ctl 0 PULSE(0 5 0 0.2u 0.2u {duty/137} {1/137})
SG inp wet ctl 0 SW1
.model SW1 SW(Ron=125 Roff=1G Vt=2.5 Vh=0.08)
RW wet ref 10k
EO out 0 wet ref 1
""","v(inp,ref) v(out)"
    diode=".model Dclip D(Is=3n N=1.7 Rs=.6 Cjo=3p)"
    for reverse in (1,2,3):
        lines="\n".join(f"DN{i} {'0' if i==0 else f'm{i}'} {'out' if i+1==reverse else f'm{i+1}'} Dclip" for i in range(reverse))
        yield f"Diodes-1plus-{reverse}moins","silicium generique",f"""VIN inp 0 SIN(0 1 440)
RS inp out 4.7k
RL out 0 100k
DP out 0 Dclip
{lines}
{diode}
""","v(inp) v(out)"
    for bias,diode,level in ((50e-6,0,.005),(500e-6,0,.12),(500e-6,500e-6,.12)):
        net=exp.OTA.format(bias=bias,diode=diode,level=level)
        yield f"LM13700-I{bias*1e6:g}-D{diode*1e6:g}","National Semiconductor",net,"v(src) v(out)"
    for bias,amp in ((2.5,.4),(2.5,2.1),(2.5,3.8)):
        net=exp.NORTON.replace("{offset}",str(bias)).replace("{amplitude}",str(amp))
        yield f"LM3900-principe-V{amp:g}","Norton comportemental",net,"v(in) v(out)"

def delay():
    rows=[]
    fs=96000
    t=np.arange(2*fs)/fs
    x=np.sin(2*np.pi*440*t)*np.clip((.10-(t%.34))/.025,0,1)*np.clip((t%.34)/.015,0,1)
    for base,sweep,feedback in ((.11,0,.4),(.11,.012,.4),(.21,.036,.75)):
        y=np.zeros_like(x)
        mem=np.zeros_like(x)
        wet=0
        dt=base+sweep*np.sin(2*np.pi*1.1*t)
        pos=np.arange(len(t))-dt*fs
        idx=np.floor(pos).astype(int)
        frac=pos-idx
        alpha=1-math.exp(-2*np.pi*2200/fs)
        for i,j in enumerate(idx):
            if j>=0:
                delayed=(1-frac[i])*mem[j]+frac[i]*mem[j+1]
                wet+=alpha*(delayed-wet)
            mem[i]=x[i]+feedback*wet
            y[i]=.4*x[i]+.7*wet
        name=f"PT2399-DSP-M{sweep*1000:g}-FB{feedback:g}"
        path=OUT/name
        path.mkdir(parents=True,exist_ok=True)
        lab.csv_array(path/"trace.csv",np.column_stack((t,x,y,dt)),"temps_s,entree_v,sortie_v,retard_s")
        rows.append(dict(case=name,**cb.render(path,t,x,y,dict(
            modele="retard DSP, pas de convertisseur PT2399",entree_hz=440,excursion_ms=sweep*1000,
            feedback=feedback),duration=2)))
    return rows

if __name__=="__main__":
    rows=[]
    fails=[]
    for args in bench():
        try:
            rows.append(run(*args))
            print(args[0],flush=True)
        except Exception as e:
            fails.append(dict(cas=args[0],erreur=str(e)))
            print(args[0],str(e),flush=True)
    rows.extend(delay())
    lab.write_rows("effets-440-mesures.csv",rows)
    lab.write_rows("effets-440-echecs.csv",fails)
