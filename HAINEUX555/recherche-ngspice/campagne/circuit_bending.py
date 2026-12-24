from pathlib import Path
import math
import sys
import json
import wave
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
from kr1006vi1 import MODEL as TIMER
import numpy as np
from scipy import signal
from scipy.io import wavfile
import matplotlib.pyplot as plt

ROOT=lab.OUT/"circuit-bending"
FS=384000
SCALE=8
ANALYSIS=0.16
DURATION=.40

def spice(family,case,core,cols,names,extra=""):
    path,d=lab.run(f"circuit-bending/{family}",case,core,"tran 1u .401 0 1u",
                   cols,".options method=gear reltol=3e-4\n"+extra)
    if d[-1,0]<.4009 or not np.isfinite(d).all():
        raise ValueError(f"{family}/{case}: invalid transient")
    lab.csv_array(path/"trace.csv",d,names)
    return path,d

def render(path,t,x,y,extra=None,duration=DURATION):
    q=np.arange(round(FS*duration))/FS+(t[-1]-duration)
    xv=np.interp(q,t,x)
    v=np.interp(q,t,y)
    centered=v-np.mean(v)
    take=min(len(q),round(ANALYSIS*FS))
    win=signal.windows.hann(take,sym=False)
    ft=2*np.abs(np.fft.rfft(centered[-take:]*win))/win.sum()
    fq=np.fft.rfftfreq(len(win),1/FS)
    lab.csv_array(path/"spectre.csv",np.column_stack((fq,ft)),"freq_hz,amplitude_vcrete")
    peaks=signal.find_peaks(ft)[0]
    strongest=peaks[np.argsort(ft[peaks])[-6:]][::-1]
    result=dict(rms_ac_v=float(np.sqrt(np.mean(centered**2))),
                peak_ac_v=float(np.max(np.abs(centered))),
                mean_v=float(np.mean(v)),
                dominant_hz="; ".join(f"{fq[i]:.2f}" for i in strongest if ft[i]>.0001))
    boosts=[]
    for rate in (48000,96000):
        a=signal.resample_poly(centered,1,FS//rate,window=("kaiser",10))
        if np.max(np.abs(a))>=SCALE:
            raise ValueError(f"Clipping at {SCALE} V full scale: {path}")
        wavfile.write(path/f"ecoute-{rate}.wav",rate,np.rint(a*(32767/SCALE)).astype(np.int16))
        if rate==48000:
            rms=float(np.sqrt(np.mean(a*a)))
            multiplier=min(.125/max(rms,1e-12),.89/max(np.max(np.abs(a)),1e-12))
            boosts.append(multiplier*SCALE)
            wavfile.write(path/"ecoute-appariee-48k.wav",rate,np.rint(a*multiplier*32767).astype(np.int16))
    result["gain_ecoute_appariee_db"]=float(20*np.log10(boosts[0]))
    fig,(a,b)=plt.subplots(2,1,figsize=(8,5.7))
    span=.035 if duration<1 else duration
    mask=(q>=q[0]+(.08 if duration<1 else 0))&(q<=q[0]+(.08 if duration<1 else 0)+span)
    a.plot(q[mask]*1000,xv[mask],label="Entrée",alpha=.72)
    a.plot(q[mask]*1000,v[mask],label="Sortie")
    a.set(xlabel="Temps [ms]",ylabel="Tension [V]")
    a.legend()
    idx=(fq>=15)&(fq<=20000)
    b.semilogx(fq[idx],20*np.log10(np.maximum(ft[idx],1e-7)))
    b.set(xlabel="Fréquence [Hz]",ylabel="Niveau [dBV crête]",ylim=(-100,20))
    for ax in (a,b):
        ax.grid(alpha=.22)
    fig.suptitle(path.name)
    fig.tight_layout()
    (ROOT/"images").mkdir(exist_ok=True,parents=True)
    fig.savefig(ROOT/"images"/f"{path.name}.png",dpi=115)
    plt.close(fig)
    if extra:
        result.update(extra)
    (path/"meta.json").write_text(json.dumps(result,indent=2),encoding="utf-8")
    return result

def dual_timer():
    rows=[]
    for prior,tc,mod,bias in ((1,18,.0,50),(0,18,0,50),(1,18,.8,50),(1,18,.8,500),(1,33,.8,500)):
        name=f"KR1006x2-P{prior}-C{tc}n-M{mod:g}-I{bias}u"
        circuit=f"""* Two behavioral KR1006VI1 timers, TI/National LM13700.
.include "../../../../extension-sources/ota/LM13700.MOD"
VDD vdd 0 9
VP vp 0 12
VN vn 0 -12
RA vdd da 4.7k
RB da ca 47k
CA ca 0 {1/(math.log(2)*98700*440):.11g} ic=0
CCVA cva 0 10n
XA 0 ca oa vdd cva ca da vdd KR1006VI1
BTR tr 0 V=9-V(oa)
RC vdd cb 56k
CB cb 0 {tc}n ic=0
VM m 0 SIN(0 {mod} 37)
BT th 0 V=max(0,min(9,V(cb)+V(m)))
CCVB cvb 0 10n
XB 0 tr ob vdd cvb th cb vdd KR1006VI1 PRIOR={prior}
IB vp bias {bias}u
RDB diode 0 1G
CC ob hp 100n
RHP hp 0 100k
EIP inp 0 hp 0 0.02
EIN inm 0 hp 0 -0.02
RIP inp ip 1k
RIM inm im 1k
XOTA bias diode ip im out vn bufi bufo vp LM13700/NS
RBUF bufi 0 10k
RBUFO bufo 0 10k
RL out 0 10k
{TIMER}"""
        p,d=spice("double-timer",name,circuit,"v(oa) v(ob) v(out) v(cb) v(th)",
                  "temps_s,maitre_v,second_v,sortie_ota_v,condensateur_v,seuil_entree_v",
                  ".ic V(ca)=0 V(cb)=0")
        t,master,sec,y,_,_=d.T
        stable=t>.02
        edges_a=lab.edges(t[stable],master[stable],4.3,True)
        edges_b=lab.edges(t[stable],sec[stable],4.3,True)
        rows.append(dict(case=name,family="double-timer",**render(p,t,sec,y,
            dict(priorite_thres=bool(prior),c_nf=tc,seuil_mod_v=mod,ota_bias_ua=bias,
                 impulsions_maitre=len(edges_a),impulsions_second=len(edges_b)))))
    return rows

def cmos():
    rows=[]
    for asym,r,a in ((0,100,.12),(0,470,.12),(1,470,.12),(1,470,.30)):
        name=f"CMOS-inverseur-A{asym}-Rf{r}k-V{a:g}"
        circuit=f"""* Generic CMOS transistor pair, analog use inspired by CD4069UB.
VD d 0 5
VI in 0 SIN(0 {a} 440)
CI in src 1u
RI src g 100k
RF out g {r}k
MN out g 0 0 NM
MP out g d d PM
.model NM NMOS(level=1 VTO=0.9 KP=100u LAMBDA=.025)
.model PM PMOS(level=1 VTO=-{1.15 if asym else .9} KP={65 if asym else 100}u LAMBDA=.025)
RL out 0 100k
CL out 0 47p
"""
        p,d=spice("inverseur",name,circuit,"v(in) v(out) v(g)",
                  "temps_s,entree_v,sortie_v,grille_v")
        t,x,y,g=d.T
        m=lab.sine_metrics(t,y,440,.30,.05)
        rows.append(dict(case=name,family="inverseur",**render(p,t,x,y,
                    dict(asymetrie=int(asym),feedback_kohm=r,entree_vpk=a,thd_pct=m["thd_pct"]))))
    return rows

def comparator():
    rows=[]
    for threshold,feedback,c in ((2.5,4700,100),(3.1,4700,100),(2.5,1000,100),(2.5,4700,4700)):
        name=f"LM2901-seuil{threshold:g}-Rh{feedback}k-C{c}p"
        circuit=f"""* TI LM2901/LM339 family model with explicit output pullup.
.include "../../../../extension-sources/SLCJ010C/lm2901.lib"
VD d 0 9
VI in 0 SIN(2.5 0.9 440)
VTH ref 0 {threshold}
RI in ip 100k
RH out ip {feedback}k
XU ip ref d 0 out LM2901
RPU out d 10k
CL out 0 {c}p
"""
        p,d=spice("comparateur",name,circuit,"v(in) v(out) v(ip)",
                  "temps_s,entree_v,sortie_v,entree_plus_v",".options ngbehavior=ps")
        t,x,y,_=d.T
        duty=np.trapezoid((y>4.5).astype(float),t)/(t[-1]-t[0])
        rows.append(dict(case=name,family="comparateur",**render(p,t,x,y,
                         dict(seuil_v=threshold,feedback_kohm=feedback,charge_pf=c,duty_pct=100*duty))))
    return rows

def switch():
    rows=[]
    for f,duty,blend in ((37,.5,1),(137,.5,1),(137,.2,1),(137,.2,.6),(1220,.5,1)):
        name=f"Commutateur-{f}Hz-D{round(duty*100)}-Mix{blend:g}"
        period=1/f
        circuit=f"""* Bilateral switch envelope inspired by CD4066B, fixed RON.
Vref ref 0 2.5
VI in ref SIN(0 1 440)
Vgate ctl 0 PULSE(0 5 0 0.2u 0.2u {period*duty} {period})
Sgate in wet ctl 0 SW1
.model SW1 SW(Ron=125 Roff=1G Vt=2.5 Vh=0.08)
RW wet ref 10k
CW wet ref 22p
Bmix out 0 V={(1-blend):.12g}*V(in,ref)+{blend:.12g}*V(wet,ref)
"""
        p,d=spice("commutateur",name,circuit,"v(in,ref) v(out) v(ctl)",
                  "temps_s,entree_v,sortie_v,commande_v")
        t,x,y,_=d.T
        rows.append(dict(case=name,family="commutateur",**render(p,t,x,y,dict(
                         commande_hz=f,duty_pct=duty*100,mix=blend))))
    return rows

def delay():
    rows=[]
    t=np.arange(FS*2)/FS
    x=np.zeros(len(t))
    for k,start in enumerate((.05,.31,.57,.83)):
        dt=t-start
        active=(dt>=0)&(dt<.09)
        x[active]=np.sin(2*np.pi*(440 if k%2==0 else 659.25)*dt[active])*np.sin(np.pi*dt[active]/.09)**2
    for base,sweep,feedback,cutoff in ((.11,0,.4,4000),(.11,.012,.4,4000),(.21,.036,.64,2500),(.21,.036,.80,1200)):
        name=f"Retard-{base*1000:g}ms-M{sweep*1000:g}-FB{feedback:g}-LP{cutoff}"
        path=ROOT/"retard"/name
        path.mkdir(parents=True,exist_ok=True)
        delay_s=base+sweep*np.sin(2*np.pi*1.1*t)
        read=np.arange(len(t))-delay_s*FS
        idx=np.floor(read).astype(int)
        frac=read-idx
        memory=np.zeros(len(t))
        wet=np.zeros(len(t))
        alpha=1-math.exp(-2*np.pi*cutoff/FS)
        for i,j in enumerate(idx):
            if j>=0:
                delayed=(1-frac[i])*memory[j]+frac[i]*memory[j+1]
                wet[i]=wet[i-1]+alpha*(delayed-wet[i-1])
            memory[i]=x[i]+feedback*wet[i]
        y=.35*x+.8*wet
        lab.csv_array(path/"trace-96k.csv",np.column_stack((t[::4],x[::4],y[::4],delay_s[::4])),
                      "temps_s,entree_v,sortie_v,retard_s")
        assert np.isfinite(y).all() and np.max(np.abs(y))<4
        rows.append(dict(case=name,family="retard DSP",**render(path,t,x,y,dict(
                         retard_ms=1000*base,excursion_ms=1000*sweep,feedback=feedback,lowpass_hz=cutoff),
                         duration=2)))
    return rows

def main():
    rows=[]
    fails=[]
    for experiment in (dual_timer,cmos,comparator,switch,delay):
        try:
            rows.extend(experiment())
        except Exception as exc:
            fails.append(dict(case=experiment.__name__,error=str(exc)))
        print(experiment.__name__,len(rows),flush=True)
    lab.write_rows("circuit-bending.csv",rows)
    lab.write_rows("circuit-bending-echecs.csv",fails)
    print(fails,flush=True)

if __name__=="__main__":
    main()
