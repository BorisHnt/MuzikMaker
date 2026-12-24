from pathlib import Path
import math
import sys
import csv
import json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
from couplages_fonctionnels import FUNC
import numpy as np
from scipy import signal
from scipy.io import wavfile

OUT=l.OUT/"dsp-cont-dynamique"
A,B,VC=4700,47000,9
RON=10

def solve(f,depth,fm,stop,fs,fractional):
    size=int(stop*fs)
    t=np.arange(size)/fs
    cv=6+depth*np.sin(2*np.pi*fm*t)
    cap=1/(math.log(2)*(A+2*B)*f)
    frac=RON/(A+RON)
    vinf=(VC*frac,VC)
    tau=(cap*(B+A*frac),cap*(A+B))
    dt=1/fs
    k=[1-math.exp(-dt/t) for t in tau]
    y=np.empty(size)
    vv=np.empty(size)
    v=0
    state=1
    for j in range(size):
        y[j]=VC*state
        vv[j]=v
        if j==size-1:
            break
        end=v+(vinf[state]-v)*k[state]
        threshold=.5+.5*state
        before=v-threshold*cv[j]
        after=end-threshold*cv[j+1]
        change=(after>=0 if state else after<=0)
        if change:
            state^=1
            if fractional:
                x=max(0,min(1,-before/(after-before))) if after!=before else 0
                switch_cv=(1-x)*cv[j]+x*cv[j+1]
                switch_v=threshold*switch_cv
                end=vinf[state]+(switch_v-vinf[state])*math.exp(-(1-x)*dt/tau[state])
        v=end
    return t,y,vv

def metrics(t,y):
    mask=t>.02
    up=l.edges(t[mask],y[mask],4.5,True)
    p=np.diff(up)
    return up,float(1/p.mean()) if len(p) else None

def job(case):
    f,depth,ratio=case
    fm=f*ratio
    stop=max(.10,18/f)
    name=f"{f}Hz-mod{depth:g}V-ratio{ratio:g}"
    cap=1/(math.log(2)*(A+2*B)*f)
    cir=f"""VDD vdd 0 9
VCONT cv 0 SIN(6 {depth} {fm})
RA vdd dis {A}
RB dis cap {B}
CT cap 0 {cap:.13g} ic=0
RL out 0 100k
CL out 0 15p
X555 0 cap out vdd cv cap dis vdd NE555
{FUNC}
"""
    dt=min(3e-6,1/(400*f))
    p,d=l.run("dsp-cont-dynamique",name,cir,f"tran {dt:.11g} {stop:.11g} 0 {dt:.11g} uic",
              "v(out) v(cap) v(cv)",".options method=gear reltol=1e-5")
    t,ref,rc,cv=d.T
    assert t[-1]>stop*.999
    l.csv_array(p/"reference-ngspice.csv",d,"temps_s,out_v,cap_v,cont_v")
    up,fref=metrics(t,ref)
    rows=[]
    for fs,fractional in ((192000,False),(192000,True),(768000,True)):
        td,yd,cd=solve(f,depth,fm,stop,fs,fractional)
        usp,fd=metrics(td,yd)
        # Compare from startup by edge ordinal on the entire record. A count mismatch is explicit.
        ra=l.edges(t,ref,4.5,True)
        da=l.edges(td,yd,4.5,True)
        n=min(len(ra),len(da))
        edge=1e6*abs(ra[:n]-da[:n])
        seek=td>.02
        caperr=np.interp(td[seek],t,rc)-cd[seek]
        unit=math.sqrt(np.mean(caperr*caperr))
        row=dict(cas=name,freq_cible=f,mod_v=depth,mod_hz=fm,fs=fs,
                 fractionnaire=fractional,spice_hz=fref,dsp_hz=fd,
                 erreur_hz=(fd-fref) if fd and fref else None,
                 fronts_spice=len(ra),fronts_dsp=len(da),
                 p95_front_us=float(np.quantile(edge,.95)) if n else None,
                 rmse_cap_v=unit)
        rows.append(row)
        if fs==768000 and fractional:
            grid=np.arange(.001,stop,1/192000)
            l.csv_array(p/"comparaison-192k.csv",np.column_stack((grid,
                        np.interp(grid,t,ref),np.interp(grid,td,yd),
                        np.interp(grid,t,rc),np.interp(grid,td,cd))),
                        "temps_s,out_spice_v,out_dsp_v,cap_spice_v,cap_dsp_v")
            audio=np.stack((np.interp(grid,t,ref),np.interp(grid,td,yd)),axis=1)
            audio=signal.resample_poly(audio-audio.mean(axis=0),1,4,axis=0,window=("kaiser",10))
            assert np.max(np.abs(audio))<12
            wavfile.write(p/"spice-gauche-dsp-droite.wav",48000,np.rint(audio*32767/12).astype(np.int16))
    return rows

def holdout():
    src=l.OUT/"timers.csv"
    data=[r for r in csv.DictReader(src.open(encoding="utf-8")) if r["model"]=="bjt-tiers"]
    gain=next(float(r["freq_hz"])/440 for r in data if float(r["target_hz"])==440)
    out=[]
    for r in data:
        f=float(r["target_hz"])
        if f==440:continue
        obs=float(r["freq_hz"])
        pred=f*gain
        out.append(dict(hz_cible=f,spice_hz=obs,prediction_hz=pred,
                        erreur_cents=1200*math.log2(pred/obs),calage_hz=440))
    l.write_rows("dsp-holdout-bjt.csv",out)
if __name__=="__main__":
    jobs=[(f,d,r) for f in (55,440,7040) for d,r in ((0,0),(.35,.25),(1.2,.25),(1.2,.71))]
    def safe(x):
        try:return job(x)
        except Exception as e:return [dict(cas=str(x),erreur=str(e) or type(e).__name__)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        rows=[r for group in pool.map(safe,jobs) for r in group]
    l.write_rows("dsp-cont-dynamique.csv",rows)
    holdout()
    print(len([r for r in rows if "erreur" not in r]),len(rows),flush=True)
