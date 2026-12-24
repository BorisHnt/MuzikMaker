from pathlib import Path
import sys
import json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
import numpy as np
from scipy import signal
from scipy.io import wavfile

OUT=l.OUT/"crossover-pushpull"
def job(case):
    bias,amp,load=case
    name=f"bias{bias:g}-in{amp:g}-load{load}"
    cir=f"""* Generic complementary emitter followers. Stress test, not a device signature.
VP vp 0 9
VN vn 0 -9
VIN in 0 SIN(0 {amp} 440 5m)
BN bn 0 V=V(in)+{bias}
BP bp 0 V=V(in)-{bias}
QN1 vp bn en QN
QP1 vn bp ep QP
REN en out .33
REP ep out .33
RL out 0 {load}
.model QN NPN(IS=1e-14 BF=100 VAF=70 CJE=20p CJC=10p TF=500p)
.model QP PNP(IS=1e-14 BF=100 VAF=70 CJE=20p CJC=10p TF=500p)
"""
    p,d=l.run("crossover-pushpull",name,cir,"tran 1u .051 0 1u",
              "v(in) v(out) i(VP) i(VN)",".options method=gear reltol=1e-5")
    t,x,y,ip,im=d.T
    assert t[-1]>.0509
    l.csv_array(p/"trace.csv",d,"temps_s,entree_v,sortie_v,courant_pos_a,courant_neg_a")
    q=.025+np.arange(8192)*(8/440/8192)
    v=np.interp(q,t,y)
    mag=2*abs(np.fft.rfft(v)/len(v))
    a=mag[8]
    thd=100*np.linalg.norm(mag[16:81:8])/a if a>.001 else None
    samples=np.interp(.001+np.arange(192000//20)/192000,t,y)
    audio=signal.resample_poly(samples-samples.mean(),1,4,window=("kaiser",10))
    wavfile.write(p/"ecoute-48k.wav",48000,np.rint(audio*32767/8).astype(np.int16))
    idle=-np.interp(.002,t,ip)
    row=dict(cas=name,bias_v=bias,entree_vcrete=amp,charge_ohm=load,
             fondamentale_vcrete=float(a),thd_pct=float(thd) if thd is not None else None,
             courant_repos_positif_ma=float(1000*idle))
    (p/"meta.json").write_text(json.dumps(row,indent=2),encoding="utf-8")
    return row
if __name__=="__main__":
    jobs=[(b,a,l) for b in (0,.42,.55,.63) for a in (.1,.4,1,4) for l in (100,2000)]
    def safe(x):
        try:return job(x)
        except Exception as e:return dict(cas=str(x),erreur=str(e) or type(e).__name__)
    with ThreadPoolExecutor(max_workers=4) as pool:
        rows=list(pool.map(safe,jobs))
    l.write_rows("crossover-pushpull.csv",rows)
    print(sum("erreur" not in r for r in rows),len(rows))
