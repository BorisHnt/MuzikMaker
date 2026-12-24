from pathlib import Path
import math
import sys
import csv
import json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import amplis_huit as h
import numpy as np
from scipy import signal
from scipy.io import wavfile

OUT=lab.OUT/"matrice-cinq"
FREQS=[55,440,1760,7040,14080]
LEVELS={"clair":.04,"pousse":.55}
SOURCES=["fonctionnel","bjt-tiers","KR1006VI1","deux-555","trois-555"]
# A0 dB, GBP MHz, slew V/us, headroom V, power-load ohms (0 = opamp).
AMP={
 "LM741":(100,1,.5,13.7,0),
 "TL072":(100,3,13,13.5,0),
 "NJM4558":(100,3,1,13.2,0),
 "K140UD7":(89.54,1,.3,10.5,0),
 "BA4558":(100,2,1,14,0),
 "NJM2068":(120,27,6,13.5,0),
 "NJM4580":(110,15,5,13.5,0),
 "FDOA-01":(100,1,.5,12,0),
 "TP2261":(120,3.5,15,14.8,0),
 "SC1403-0":(80,32,70,1.0,0),
 "LM386":(0,.3,.4,3.5,8),
 "K174UN7":(0,.4,1,6,4),
}
FS=384000
SCALE=16
# One cycle is selected from the middle of the steady capture.
def measured(source,f):
 tag=f"{f:g}"
 if source=="KR1006VI1":
    p=lab.OUT/"kr1006vi1"/f"astable-{tag}"
 else:
    p=lab.OUT/"timers"/f"{source}-{tag}"
 d=np.loadtxt(p/"temporel.csv",delimiter=",",skiprows=1,usecols=(0,1))
 t,y=d.T
 steady=t>t[-1]*.45
 lo,hi=np.quantile(y[steady],[.05,.95])
 threshold=(lo+hi)/2
 up=lab.edges(t[steady],y[steady],threshold,True)
 down=lab.edges(t[steady],y[steady],threshold,False)
 i=len(up)//2
 period=up[i+1]-up[i]
 end=down[(down>up[i])&(down<up[i+1])][0]
 return period,(end-up[i])/period

def input_deck(source,f,amplitude,stop):
 if source in SOURCES[:3]:
    p,d=measured(source,f)
    edge=0.25e-6
    high=max(p*d-edge,edge)
    # AC idealization around the midpoint followed by duty correction.
    low=-2*amplitude*d
    top=2*amplitude*(1-d)
    return (f"VIN inp 0 PULSE({low} {top} 0 {edge} {edge} {high} {p})\n",
            dict(signal="créneau reconstruit avec frequence et duty mesures",f_src=1/p,duty=d))
 # Replay event times from the tested couplings at the 440 Hz target.
 ref="F-555x2-A-vers-B-fort" if source=="deux-555" else "F-555x3-C-vers-B"
 path=lab.OUT/"couplages"/"555"/ref/"trace.csv"
 dat=np.loadtxt(path,delimiter=",",skiprows=1,usecols=(0,3))
 t,y=dat.T
 mask=(t>=.08)&(t<=.36)
 t,y=t[mask],y[mask]
 t=(t-t[0])*440/f
 length=t[-1]
 pick=np.unique(np.r_[0,np.flatnonzero(abs(np.diff(y))>.01),
                      np.flatnonzero(abs(np.diff(y))>.01)+1,len(t)-1])
 # Bound the table for ngspice and preserve the switch locations.
 if len(pick)>5000:
    pick=pick[::math.ceil(len(pick)/5000)]
 norm=2*amplitude/(np.quantile(y,.98)-np.quantile(y,.02))
 y=(y-np.mean(y))*norm
 # Repeat a short event segment as necessary for a stable analysis window.
 pairs=[]
 for k in range(math.ceil(stop/(length+1e-8))):
    for i in pick:
        ti=t[i]+k*(length+1e-8)
        if ti<=stop:
            pairs.append(f"{ti:.10g} {y[i]:.8g}")
 table="\n+ ".join(" ".join(pairs[i:i+10]) for i in range(0,len(pairs),10))
 return "VIN inp 0 PWL("+table+")\n",dict(signal="rejeu de couplage 440 Hz transpose dans le temps",f_src=f,duty=None)

def branch(i,name,spec):
 a0,gbp,sr,peak,load=spec
 out=f"o{i}"
 if load:
    cout=250e-6 if load==8 else 1500e-6
    pole=20000 if load==4 else 120000
    return f"""Edrv{i} lin{i} 0 inp 0 20
Rlp{i} lin{i} lp{i} 1000
Clp{i} lp{i} 0 {1/(2*math.pi*pole*1000)}
Bpwr{i} p{i} 0 V={{max(-{peak},min({peak},V(lp{i})))}}
Cout{i} p{i} {out} {cout}
Rl{i} {out} 0 {load}
"""
 # Dominant pole of closed-loop gain 20. Slew applied as a current ceiling.
 omega=2*math.pi*gbp*1e6/20
 ilim=sr*1e-3
 gain=20/(1+20/10**(a0/20))
 return f"""Cst{i} s{i} 0 1n
Rst{i} s{i} 0 1G
Bgm{i} 0 s{i} I={{min(max({omega*1e-9:.9g}*({gain:.9g}*V(inp)-V(s{i})),{-ilim:.8g}),{ilim:.8g})}}
Bclip{i} {out} 0 V={{max(-{peak},min({peak},V(s{i})))}}
Rl{i} {out} 0 10k
"""

def capture(group,case,net,vectors,step,stop):
 # File removal also makes retries safe after a failed transient.
 target=lab.OUT/group/case/"trace.dat"
 target.unlink(missing_ok=True)
 p,d=lab.run(group,case,net,f"tran {step:.10g} {stop:.10g} 0 {step:.10g}",
             vectors,".options method=gear reltol=3e-4")
 if d[-1,0]<stop*.999 or not np.isfinite(d).all():
    raise ValueError(f"{case}: transient incomplete")
 return p,d

def spectrum(t,y,f):
 # Analyze whole cycles of the measured source for single oscillator tests.
 duration=8/f
 grid=t[-1]-duration+np.arange(round(FS*duration))/FS
 wave=np.interp(grid,t,y)
 w=signal.windows.hann(len(wave),sym=False)
 amps=2*np.abs(np.fft.rfft(w*(wave-wave.mean())))/w.sum()
 freqs=np.fft.rfftfreq(len(w),1/FS)
 return wave,freqs,amps

def analyze(path,t,x,y,f,save=True):
 wave,ff,aa=spectrum(t,y,f)
 peaks=signal.find_peaks(aa)[0]
 strongest=peaks[np.argsort(aa[peaks])[-5:]][::-1]
 gain_rms=np.std(y)/max(np.std(x),1e-15)
 m=dict(rms_ac_v=float(np.std(wave)),max_v=float(y.max()),min_v=float(y.min()),
        dc_v=float(wave.mean()),gain_rms_db=float(20*np.log10(gain_rms)),
        peaks_hz="; ".join(f"{ff[i]:.1f}" for i in strongest if aa[i]>1e-5))
 for order in (1,2,3,5):
    around=(ff>=(order-.20)*f)&(ff<=(order+.20)*f)
    m[f"H{order}_v"]=float(np.max(aa[around])) if np.any(around) else None
 if save:
    # Compact listenable excerpt, 48 kHz mono. Interpolate before antialiasing.
    length=.12
    grid=t[-1]-length+np.arange(round(length*FS))/FS
    z=np.interp(grid,t,y) if grid[0]>=t[0] else np.interp(
       t[-1]-min(.02,t[-1]/2)+np.remainder(np.arange(round(length*FS))/FS,min(.02,t[-1]/2)),t,y)
    z=signal.resample_poly(z-z.mean(),1,8,window=("kaiser",10))
    if np.max(np.abs(z))>=SCALE:
       raise ValueError(f"{path}: clipping at shared export scale")
    wavfile.write(path,48000,np.rint(32767*z/SCALE).astype(np.int16))
 return m

def job(args):
 f,source,level=args
 stop=max(.13,14/f)
 name=f"{f}Hz-{source}-{level}"
 net,detail=input_deck(source,f,LEVELS[level],stop)
 net+="".join(branch(i,name,spec) for i,(name,spec) in enumerate(AMP.items()))
 cols="v(inp) "+" ".join(f"v(o{i})" for i in range(len(AMP)))
 p,d=capture("matrice-cinq/banque",name,net,cols,min(12e-6,1/(96*f)),stop)
 t,x=d[:,:2].T
 out=[]
 for i,amp in enumerate(AMP):
    meta=analyze(p/f"{amp}.wav",t,x,d[:,i+2],float(detail["f_src"]))
    out.append(dict(frequence_cible_hz=f,source=source,niveau=level,ampli=amp,
                    entree_vcrete=LEVELS[level],**detail,**meta))
 # Keep a regularly sampled trace for every branch; full netlist remains reproducible.
 grid=np.arange(math.ceil(t[-1]*96000))/96000
 if grid[-1]>t[-1]:
    grid=grid[:-1]
 sampled=np.column_stack([grid]+[np.interp(grid,t,col) for col in d.T[1:]])
 lab.csv_array(p/"trace-96k.csv",sampled,"temps_s,entree_v,"+",".join(AMP))
 return out

def main():
 jobs=[(f,s,l) for f in FREQS for s in SOURCES for l in LEVELS]
 rows=[]
 failures=[]
 def guarded(args):
    try: return (args,job(args),None)
    except Exception as e: return (args,[],str(e))
 with ThreadPoolExecutor(max_workers=4) as pool:
    for args,items,error in pool.map(guarded,jobs):
       rows.extend(items)
       if error: failures.append(dict(cas=str(args),erreur=error))
       print(args,len(items),error or "",flush=True)
 lab.write_rows("matrice-cinq-mesures.csv",rows)
 lab.write_rows("matrice-cinq-echecs.csv",failures)

if __name__=="__main__":
 main()
