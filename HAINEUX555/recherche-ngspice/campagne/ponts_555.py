from pathlib import Path
import sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
import couplages as c
from kr1006vi1 import MODEL
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
root=l.OUT/"ponts-555"
pairs=[("CONT-GND","cv","0"),("CAP-GND","ca","0"),("CAP-DISCH","ca","da"),
       ("OUT-CONT","oa","cv"),("OUT-RESET","oa","rst"),("DISCH-VCC","da","vdd")]
def bench(pair,r):
 name,a,b=pair
 tag=f"{name}-{r}R"
 osc=c.oscillator("a",440).replace("oa vdd va","oa rst va").replace(" va "," cv ").replace(" NE555"," KR1006VI1")
 net=f"""VDD vdd 0 9
RR vdd rst 10k
VP gate 0 PWL(0 0 20m 0 20.01m 1 36m 1 36.01m 0)
Vsense {a} sense 0
SB sense {b} gate 0 BEND
.model BEND SW(Ron={r} Roff=1G Vt=.5 Vh=.1)
.ic V(ca)=0
{osc}
{MODEL}
"""
 p,d=l.run("ponts-555",tag,net,"tran 1u .061 0 1u","v(oa) v(ca) v(cv) i(Vsense)",".options method=gear reltol=3e-4")
 t,y,cap,cv,i=d.T
 if t[-1]<.0609:raise ValueError("transient truncated")
 l.csv_array(p/"trace.csv",d,"temps_s,out_v,cap_v,cont_v,courant_pont_a")
 up=l.edges(t,y,4.3,True)
 def m(start,end):
    e=up[(up>start)&(up<end)]
    return (len(e),1/np.mean(np.diff(e)) if len(e)>1 else None)
 pre,fp=m(.006,.019); act,fa=m(.021,.035); post,fr=m(.04,.058)
 e=up[up>=.03601]
 q=np.arange(0,.06,1/192000)
 yy=np.interp(q,t,y); yy=resample_poly(yy-yy.mean(),1,4)
 wavfile.write(p/"ecoute-48k.wav",48000,np.rint(np.clip(yy/12,-1,1)*32767).astype(np.int16))
 return dict(cas=tag,pont=name,ohms=r,fronts_avant=pre,fronts_pendant=act,fronts_apres=post,
             hz_avant=fp,hz_pendant=fa,hz_apres=fr,
             premier_front_apres_ms=(e[0]-.03601)*1000 if len(e) else None,
             pointe_pont_ma=1000*np.max(np.abs(i[(t>.02001)&(t<.036)]))), (t,y)
def safe(job):
 try:return bench(*job)
 except Exception as e:return (dict(cas=f"{job[0][0]}-{job[1]}R",erreur=str(e)),None)
with ThreadPoolExecutor(max_workers=4) as pool:
 results=list(pool.map(safe,[(pair,r) for pair in pairs for r in (100,1000,10000)]))
l.write_rows("ponts-555.csv",[m for m,_ in results])
fig,axs=plt.subplots(3,2,figsize=(11,8),sharex=True)
for pane,pair in zip(axs.flat,pairs):
 for m,d in results:
    if d and m["pont"]==pair[0]:pane.plot(d[0]*1000,d[1],label=f'{m["ohms"]} ohms',lw=.8)
 pane.axvspan(20,36,color="orange",alpha=.12);pane.set_title(pair[0]);pane.set_ylabel("OUT [V]")
 if pane.lines:pane.legend(fontsize=7)
for ax in axs[-1]:ax.set_xlabel("Temps [ms]")
fig.tight_layout()
fig.savefig(root/"ponts-555.png",dpi=145)

