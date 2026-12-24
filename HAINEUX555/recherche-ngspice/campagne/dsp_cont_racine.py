from pathlib import Path
import math
import csv
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
from dsp_cont_dynamique import A,B,VC,RON,OUT
from scipy import signal
from scipy.io import wavfile
import numpy as np

def solve(f,depth,fm,stop,fs):
    n=int(stop*fs)
    t=np.arange(n)/fs
    osc=2*math.pi*fm
    control=6+depth*np.sin(osc*t)
    cap=1/(math.log(2)*(A+2*B)*f)
    frac=RON/(A+RON)
    vinf=(VC*frac,VC)
    tau=(cap*(B+A*frac),cap*(A+B))
    dt=1/fs
    k=tuple(1-math.exp(-dt/t) for t in tau)
    v=0
    state=1
    vc=np.empty(n)
    edges=[]
    switches=[]
    for i in range(n):
        vc[i]=v
        if i==n-1:
            break
        end=v+(vinf[state]-v)*k[state]
        threshold=.5+.5*state
        after=end-threshold*control[i+1]
        if (after>=0 if state else after<=0):
            left=0.
            right=dt
            for _ in range(16):
                mid=(left+right)*.5
                capv=vinf[state]+(v-vinf[state])*math.exp(-mid/tau[state])
                bound=threshold*(6+depth*math.sin(osc*(t[i]+mid)))
                crossed=(capv>=bound) if state else (capv<=bound)
                if crossed:
                    right=mid
                else:
                    left=mid
            subt=(left+right)*.5
            v_switch=vinf[state]+(v-vinf[state])*math.exp(-subt/tau[state])
            state^=1
            switches.append(t[i]+subt)
            if state:
                edges.append(t[i]+subt)
            end=vinf[state]+(v_switch-vinf[state])*math.exp(-(dt-subt)/tau[state])
        v=end
    return t,vc,np.asarray(edges),np.asarray(switches)

def case(f,depth,ratio,fs):
    name=f"{f}Hz-mod{depth:g}V-ratio{ratio:g}"
    p=OUT/name
    t,y,c=np.loadtxt(p/"reference-ngspice.csv",delimiter=",",skiprows=1,usecols=(0,1,2)).T
    ra=l.edges(t,y,4.5,True)
    ra=ra[(ra>.002)&(ra<t[-1]-.001)]
    td,cd,da,switches=solve(f,depth,f*ratio,t[-1],fs)
    da=da[(da>.002)&(da<t[-1]-.001)]
    n=min(len(ra),len(da))
    err=1e6*abs(ra[:n]-da[:n])
    fref=1/np.mean(np.diff(ra))
    ftest=1/np.mean(np.diff(da))
    mask=td>.02
    ref=np.interp(td[mask],t,c)
    if fs==192000:
        grid=np.arange(.001,t[-1]-.001,1/768000)
        dsp=VC*(1-(np.searchsorted(switches,grid,side="right")%2))
        stereo=np.column_stack((np.interp(grid,t,y),dsp))
        samples=signal.resample_poly(stereo-stereo.mean(axis=0),1,16,axis=0,window=("kaiser",10))
        assert np.max(np.abs(samples))<12
        wavfile.write(p/"spice-gauche-racine-droite.wav",48000,np.rint(samples*32767/12).astype(np.int16))
    return dict(cas=name,fs=fs,spice_hz=fref,dsp_hz=ftest,erreur_hz=ftest-fref,
                fronts_spice=len(ra),fronts_dsp=len(da),
                p95_us=float(np.quantile(err,.95)),
                rmse_cap_v=float(np.sqrt(np.mean((cd[mask]-ref)**2))))
if __name__=="__main__":
    rows=[case(f,d,r,fs) for f in (55,440,7040) for d,r in ((0,0),(.35,.25),(1.2,.25),(1.2,.71))
          for fs in (192000,768000)]
    l.write_rows("dsp-cont-racine.csv",rows)
    print(len(rows),max(abs(x["erreur_hz"]) for x in rows))
