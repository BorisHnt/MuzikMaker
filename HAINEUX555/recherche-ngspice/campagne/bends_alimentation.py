from pathlib import Path
import sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
import couplages as c
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

cases=[("temoin",.001,100,.001,0),("rail-2R",2,100,.001,0),("rail-10R",10,100,.001,0),
       ("rail-10R-decap",10,1000,.001,0),("masse-0p5R",.001,100,.5,0),
       ("masse-2R",.001,100,2,0),("limite-80mA",2,100,.001,.08),
       ("limite-35mA",2,100,.001,.035)]
root=l.OUT/"bends-alimentation"
def bench(spec):
 name,r,cap,g,lim=spec
 src=f"RS feed vdd {r}" if not lim else f"Bfeed feed vdd I={{{lim}*tanh(V(feed,vdd)/({r}*{lim}))}}"
 net=f""".include "../../../.././modeles-locaux/ne555-tiers.lib"
.include "../../../.././modeles-locaux/LM386.sub"
VDD feed 0 PWL(0 0 1m 9)
{src}
CDEC vdd gret {cap}u
RG gret 0 {g}
Venv env 0 PWL(0 0 40m 0 42m 1 90m 1 92m 0)
Vsine s gret SIN(0 .15 137)
Binput inp gret V=V(s,gret)*V(env)
XB386 g1 gret inp gret amp vdd byp g8 LM386
R1 g1 gret 1G
R8 g8 gret 1G
CB byp gret 10u
CO amp spk 250u
RSP spk gret 8
"""
 for label,f in (("a",440),("b",1760)):
  sub=c.oscillator(label,f).replace(" 0 "," gret ").replace(" vdd NE555"," vdd NE555")
  net+=sub
 net+="Eoa ya 0 oa gret 1\nEob yb 0 ob gret 1\nEsp spout 0 spk gret 1\nEra rail 0 vdd gret 1\n"
 p,d=l.run("bends-alimentation/cas",name,net,"tran 3u .131 0 3u","v(ya) v(yb) v(rail) v(gret) v(spout) i(VDD)",".options method=gear reltol=3e-4")
 t,a,b,v,gnd,sp,i=d.T
 if t[-1]<.1309:raise ValueError("truncated")
 l.csv_array(p/"trace.csv",d,"temps_s,out_A_v,out_B_v,rail_local_v,masse_v,haut_parleur_v,courant_source_a")
 def freq(y,start,end):
  q=l.edges(t,y,3.8,True); q=q[(q>=start)&(q<=end)]
  return 1/np.mean(np.diff(q)) if len(q)>1 else float("nan")
 active=(t>.05)&(t<.085)
 row=dict(cas=name,rail_min_v=min(v[active]),rail_max_v=max(v[active]),masse_pp_v=np.ptp(gnd[active]),
          A_repos_hz=freq(a,.02,.038),A_charge_hz=freq(a,.05,.085),
          B_repos_hz=freq(b,.02,.038),B_charge_hz=freq(b,.05,.085),source_pic_ma=-1000*min(i[active]))
 q=np.arange(0,.13,1/192000)
 y=np.interp(q,t,.5*(a+b)); y=resample_poly(y-y.mean(),1,4)
 assert max(abs(y))<8
 wavfile.write(p/"timers-48k.wav",48000,np.rint(y*32767/8).astype(np.int16))
 return row,(t,v,gnd)
if __name__=="__main__":
 def safe(x):
  try:return bench(x)
  except Exception as e:return (dict(cas=x[0],erreur=str(e)),None)
 with ThreadPoolExecutor(max_workers=4) as pool:r=list(pool.map(safe,cases))
 l.write_rows("bends-alimentation.csv",[x[0] for x in r])
 fig,ax=plt.subplots(2,1,figsize=(10,6),sharex=True)
 for m,d in r:
  if d:
   t,v,g=d; ax[0].plot(t*1000,v,label=m["cas"]); ax[1].plot(t*1000,g)
 ax[0].set_ylabel("Rail local [V]");ax[1].set_ylabel("Masse locale [V]");ax[1].set_xlabel("Temps [ms]")
 ax[0].legend(ncol=2);fig.tight_layout();fig.savefig(root/"bends-alimentation.png",dpi=140)


