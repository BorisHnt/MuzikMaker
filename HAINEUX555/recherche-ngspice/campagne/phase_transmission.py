from pathlib import Path
import sys,math,json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
import couplages as c
import numpy as np
from scipy import signal
from scipy.io import wavfile
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
root=l.OUT/"phase-transmission"
def noise(kind,seed):
 rng=np.random.default_rng(seed)
 t=np.arange(501)*.0002
 x=rng.normal(size=len(t))
 if kind=="flicker":
  z=np.fft.rfft(x); z[0]=0; z[1:]/=np.sqrt(np.arange(1,len(z))); x=np.fft.irfft(z,n=len(x))
 if kind=="popcorn":
  x=np.cumprod(np.where(rng.random(len(t))<.035,-1,1))
 x=(x-x.mean())/x.std()
 vals=[f"{a:.8g} {b:.8g}" for a,b in zip(t,.02*x)]
 return "VN inj 0 PWL("+"\n+ ".join(" ".join(vals[i:i+10]) for i in range(0,len(vals),10))+")\n"
stim=[
 ("temoin",""),("absorption","RDA ca da_mem 2Meg\nCDA da_mem 0 1n"),
 ("flottant","Rweak xa 0 1G\nCpick xa arr 10p\nVpickup arr 0 SIN(0 1 50)\nRin xa va 10Meg"),
 ("contact-corps","Vbody body 0 SIN(0 1 50)\nRbody body vb 1Meg\nCbody vb va 100p"),
 ("contact-glitch","VG g 0 PULSE(0 1 10m 1u 1u 150u 11m)\nSG ca 0 g 0 CG\n.model CG SW(Ron=1k Roff=1G Vt=.5)"),
 ("RF","VRF rf 0 SIN(0 .4 100k)\nCRF rf rf2 22p\nDRF rf2 va Dgeneric\nRR rf2 0 1Meg\n.model Dgeneric D(Is=3n N=1.7)"),
 ("seuil-decale","IOFF 0 va 80u"),("decharge-injection","Vimp imp 0 PULSE(0 2 10m 1u 1u 50u 7m)\nCimp imp da 100p"),
 ("hum-50","VN inj 0 SIN(0 .1 50)\nCX inj va 10n"),("hum-60","VN inj 0 SIN(0 .1 60)\nCX inj va 10n"),
]
for kind in ("white","flicker","popcorn"):
 stim.append((kind,noise(kind,555)+"CX inj va 10n\n"))
stim.append(("combine",stim[1][1]+"\n"+stim[4][1]+"\n"+stim[8][1]))
jobs=[(n,net,25,None,None) for n,net in stim]
jobs += [(f"T{t}-A{a}-Q{q}","",t,a,q) for t in (-40,25,125) for a in (0,50,100) for q in (0,50,100)]
def job(j):
 n,extra,temp,aging,quality=j
 osc=c.oscillator("a",440)
 rail="VDD vdd 0 PWL(0 0 10u 9)\n"
 if aging is not None:
    a=aging/100
    q=1-quality/100
    delta=np.random.default_rng(555).uniform(-1,1,3)
    osc=osc.replace("4.7k",str(4700*(1+.08*a+.18*q*delta[0]))).replace("47k",str(47000*(1+.06*a+.18*q*delta[1])))
    ct=1/(math.log(2)*98700*440)*(1-.20*a+.18*q*delta[2])
    osc=osc.replace(next(s for s in osc.splitlines() if s.startswith("CTa")),f"CTa cstore 0 {ct}\nRESR ca cstore {.1+20000*a}\nRLEAK ca 0 {1e9/(1+1000*a)}")
    if q:rail=f"VFEED feed 0 SIN(9 {.2*q} 50)\nRS feed vdd {max(.001,25*q)}\nCD vdd 0 {100-98*q}u\n"
 core='.include "../../.././modeles-locaux/ne555-tiers.lib"\n'+rail+osc+extra+"\n"
 cur="i(VFEED)" if "VFEED" in rail else "i(VDD)"
 p,d=l.run("phase-transmission",n,core,"tran 2u .101 0 2u",f"v(oa) v(ca) v(va) v(vdd) {cur}",
           f".options method=gear reltol=3e-4\n.temp {temp}")
 t,y,cap,cv,vdd,i=d.T
 if t[-1]<.1009:raise ValueError("transitoire tronque")
 l.csv_array(p/"trace.csv",d,"temps_s,out_v,cap_v,cont_v,rail_v,courant_a")
 mask=t>.025
 u=l.edges(t[mask],y[mask],4,True)
 down=l.edges(t[mask],y[mask],4,False)
 dt=np.diff(u)
 widths=[(q[0]-x)/(z-x) for x,z in zip(u[:-1],u[1:]) if len(q:=down[(down>x)&(down<z)])==1]
 q=np.arange(.001,.101,1/192000)
 yy=np.interp(q,t,y)
 w=signal.windows.hann(len(q),sym=False)
 ft=2*np.abs(np.fft.rfft(w*(yy-yy.mean())))/w.sum()
 l.csv_array(p/"spectre.csv",np.column_stack((np.fft.rfftfreq(len(q),1/192000),ft)),"hz,vcrete")
 snd=signal.resample_poly(yy-yy.mean(),1,4)
 assert max(abs(snd))<12
 wavfile.write(p/"ecoute-48k.wav",48000,np.rint(snd*32767/12).astype(np.int16))
 row=dict(cas=n,temp_c=temp,aging=aging,quality=quality,seed=555,fronts=len(u),
      hz=1/dt.mean() if len(dt) else None,dispersion_periode_us=1e6*dt.std() if len(dt) else None,
      duty_pct=100*np.mean(widths) if widths else None,rms_ac=np.std(yy),dc=np.mean(yy),
      vpp=np.ptp(y[mask]),rail_min=min(vdd[mask]),cont_min=min(cv[mask]),cont_max=max(cv[mask]))
 (p/"meta.json").write_text(json.dumps(row,indent=2),encoding="utf-8")
 return row
def safe(x):
 try:return job(x)
 except Exception as e:return dict(cas=x[0],erreur=str(e))
with ThreadPoolExecutor(max_workers=5) as pool:
 rows=list(pool.map(safe,jobs))
l.write_rows("phase-transmission.csv",rows)
ok=[x for x in rows if "hz" in x]
fig,ax=plt.subplots(figsize=(11,6))
names=[x["cas"] for x in ok[:len(stim)]]
ax.barh(names,[x["hz"] or 0 for x in ok[:len(stim)]])
ax.set_xlabel("Frequence apparente sur la fenetre [Hz]")
fig.tight_layout()
fig.savefig(root/"phase-comparatif.png",dpi=145)
print(len(ok),len(rows),flush=True)

