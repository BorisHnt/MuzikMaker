from pathlib import Path
import math
import sys
import json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
from kr1006vi1 import MODEL
import numpy as np
from scipy import signal
from scipy.io import wavfile

OUT=l.OUT/"patchbay-monolithique"
# All pin connections are finite. TIMER output drivers are behavioral.
def timer(tag,f):
    cap=1/(math.log(2)*98700*f)
    return f"""RA{tag} {tag}vdd d{tag} 4.7k
RB{tag} d{tag} c{tag} 47k
CT{tag} c{tag} 0 {cap:.13g} ic=0
CV{tag} v{tag} 0 10n
RTR{tag} c{tag} t{tag} 1k
RTH{tag} c{tag} h{tag} 1k
RR{tag} {tag}vdd r{tag} 10k
X{tag} 0 t{tag} o{tag} r{tag} v{tag} h{tag} d{tag} {tag}vdd KR1006VI1
"""

BASE="""* Complete three-timer and two-amplifier behavioral circuit.
Vfeed feed 0 PWL(0 0 10u 9)
Rrail feed vdd 4.7
Crail vdd 0 100u
Ravdd vdd avdd 0.1
Rbvdd vdd bvdd 0.1
Rcvdd vdd cvdd 0.1
BMID mid 0 V=V(vdd)/2
Bmix mix 0 V=.50*V(oa)+.35*V(ob)+.15*V(oc)
Cmix mix ap 100n
Rbias ap mid 100k
Rfb s1 am 22k
Rg am mid 10k
Blim1 cmd1 mid V={.38*V(vdd)*tanh(45*V(ap,am)/max(.38*V(vdd),0.05))}
Rlag1 cmd1 s1 100
Clag1 s1 mid 22n
Cstage s1 stage2 100n
Rstage stage2 mid 100k
* The output stage is a push-pull dead zone, with adjustable bias.
.param DEAD=.05
Blim2 cmd2 mid V={.38*V(vdd)*tanh(3*(max(V(stage2,mid)-DEAD,0)+min(V(stage2,mid)+DEAD,0))/max(.38*V(vdd),.05))}
Rlag2 cmd2 out 22
Clag2 out mid 22n
Rload out mid 1000
* Explicit proxy for load reflected in power rail. Not an amplifier fitting.
Brail vdd 0 I={.006+.025*abs(V(out,mid))}
Eaudio audio 0 out mid 1
"""
CASES=[
 ("temoin", ""),
 ("A-B-CONT-47k", "Cpatch oa p1 100n\nRpatch p1 vb 47k"),
 ("A-B-CONT-4p7k", "Cpatch oa p1 100n\nRpatch p1 vb 4.7k"),
 ("A-B-TRIG-res", "Rpatch oa tb 4.7k"),
 ("A-B-TRIG-direct", "Rpatch oa tb 10"),
 ("A-B-RESET-res", "Rpatch oa rb 1k"),
 ("A-B-RESET-cap", "Cpatch oa p1 22n\nRpatch p1 rb 3.3k"),
 ("A-B-THRES-res", "Rpatch oa hb 4.7k"),
 ("A-B-THRES-cap", "Cpatch oa p1 22n\nRpatch p1 hb 3.3k"),
 ("A-B-DISCH-cap", "Cpatch oa p1 100p\nRpatch p1 db 2.2k"),
 ("A-B-VCC-cap", "Cpatch oa p1 100n\nRpatch p1 bvdd 2.2k"),
 ("GND-retour-commun", ""), # rewritten below to include return impedance
 ("AOP-1-plus", "Cpatch ob p1 100n\nRpatch p1 ap 22k"),
 ("AOP-1-moins", "Cpatch ob p1 100n\nRpatch p1 am 22k"),
 ("AOP-1-feedback", "Cpatch s1 p1 2.2n\nRpatch p1 am 1k"),
 ("AOP-2-vers-C-CONT", "Cpatch out p1 100n\nRpatch p1 vc 6.8k"),
 ("boucle-A-B-C-amplis", "C1p oa p1 100n\nR1p p1 vb 10k\nC2p ob p2 100n\nR2p p2 vc 10k\nC3p out p3 100n\nR3p p3 va 10k"),
 ("rail-mou", ""),
 ("rail-mou-boucle", "C1p oa p1 100n\nR1p p1 vb 10k\nC2p out p2 100n\nR2p p2 va 6.8k"),
 ("crossover-0", ""),
 ("crossover-150mV", ""),
 ("crossover-350mV", ""),
]
def netlist(name,patch):
    core=BASE+timer("a",440)+timer("b",448)+timer("c",55)+MODEL+"\n"+patch+"\n"
    if name.startswith("rail-mou"):
        core=core.replace("feed vdd 4.7","feed vdd 22").replace("vdd 0 100u","vdd 0 22u")
    if name.startswith("crossover"):
        dead={"crossover-0":0,"crossover-150mV":.15,"crossover-350mV":.35}[name]
        core=core.replace(".param DEAD=.05",f".param DEAD={dead}")
    if name=="GND-retour-commun":
        # Insert a shared impedance for subcircuits and output-stage current.
        a=core.index("RAa")
        b=core.index(".subckt KR1006")
        timers=core[a:b]
        import re
        timers=re.sub(r"(?m)^(CT\w+ \S+|CV\w+ \S+|X\w+) 0 ",r"\1 ret ",timers)
        core=core[:a]+timers+core[b:]
        core=core.replace("Brail vdd 0","Brail vdd ret")+"\nRret ret 0 4.7\n"
    return core

def stats(t,y):
    mask=t>.07
    q=l.edges(t[mask],y[mask],4,True)
    p=np.diff(q)
    return len(q),float(1/np.mean(p)) if len(p) else None

def run(item):
    name,patch=item
    stop=.181
    p,d=l.run("patchbay-monolithique",name,netlist(name,patch),"tran 2u .181 0 2u",
              "v(oa) v(ob) v(oc) v(s1) v(audio) v(vdd) i(Vfeed)",".options method=gear reltol=3e-4")
    t,a,b,c,s1,y,rail,io=d.T
    assert t[-1]>stop*.999 and np.isfinite(d).all()
    l.csv_array(p/"trace.csv",d,"temps_s,A_v,B_v,C_v,ampli_1_v,ampli_2_ac_v,rail_v,courant_source_a")
    q=.02+np.arange(round(.16*192000))/192000
    out=np.interp(q,t,y)
    w=signal.windows.hann(len(q),sym=False)
    ft=2*np.abs(np.fft.rfft(w*(out-out.mean())))/w.sum()
    fq=np.fft.rfftfreq(len(q),1/192000)
    l.csv_array(p/"spectre.csv",np.column_stack((fq,ft)),"hz,amplitude_vcrete")
    peaks=signal.find_peaks(ft)[0]
    best=peaks[np.argsort(ft[peaks])[-5:]][::-1]
    audio=signal.resample_poly(out-out.mean(),1,4,window=("kaiser",10))
    assert np.max(np.abs(audio))<6
    wavfile.write(p/"ecoute-48k.wav",48000,np.rint(audio*32767/6).astype(np.int16))
    rms=np.sqrt(np.mean(audio**2))
    match=min(.125/max(rms,1e-12),.89/max(np.max(np.abs(audio)),1e-12))
    wavfile.write(p/"ecoute-appariee-48k.wav",48000,np.rint(audio*match*32767).astype(np.int16))
    r=dict(cas=name,rail_min_v=float(rail[t>.07].min()),rms_ac_v=float(out.std()),dc_v=float(out.mean()),
           pics_hz="; ".join(f"{fq[i]:.2f}" for i in best if ft[i]>1e-4))
    for label,trace in zip("ABC",(a,b,c)):
        r[label+"_fronts"],r[label+"_hz_apparents"]=stats(t,trace)
    (p/"meta.json").write_text(json.dumps(r,indent=2),encoding="utf-8")
    return r
def safe(case):
    try:return run(case)
    except Exception as e:return dict(cas=case[0],erreur=str(e) or type(e).__name__)
if __name__=="__main__":
    with ThreadPoolExecutor(max_workers=5) as pool:
        rows=list(pool.map(safe,CASES))
    l.write_rows("patchbay-monolithique.csv",rows)
    for x in rows: print(x,flush=True)
