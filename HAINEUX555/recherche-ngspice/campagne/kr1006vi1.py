from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import json
import numpy as np

MODEL="""* KR1006VI1 datasheet behavioral reconstruction. Parameters are provisional.
* Pin order: GND TRIG OUT RESET CONT THRES DISCH VCC.
.subckt KR1006VI1 g tr out rst cv th dis vcc params: PRIOR=1
Rdiv1 vcc cv 5k
Rdiv2 cv div 5k
Rdiv3 div g 5k
* PRIOR=1: THRES dominates TRIG. PRIOR=0: comparison latch.
Bmem target g V={V(rst,g)<0.7 ? 0 : (PRIOR>0.5 ? (V(th,g)>V(cv,g) ? 0 : (V(tr,g)<V(div,g) ? 1 : (V(q,g)>0.5 ? 1 : 0))) : (V(tr,g)<V(div,g) ? 1 : (V(th,g)>V(cv,g) ? 0 : (V(q,g)>0.5 ? 1 : 0))))}
Rmem target q 1k
Cmem q g 47p ic=0
Bdis z g V={1-V(q,g)}
Sdis dis g z g DISKR
.model DISKR SW(Ron=10 Roff=1e10 Vt=0.5 Vh=0.03)
Bout drive g V={0.1+V(q,g)*(max(V(vcc,g)-0.5,0.1)-0.1)}
Rout drive out 10
.ends KR1006VI1
"""

def astable(f):
    cap=1/(np.log(2)*98700*f)
    core=f"""VDD vdd 0 9
RA vdd dis 4.7k
RB dis cap 47k
CT cap 0 {cap} ic=0
RL out 0 100k
CL out 0 15p
CCV cv 0 10n
Xkr 0 cap out vdd cv cap dis vdd KR1006VI1
{MODEL}"""
    step=1/f/4000
    stop=20/f
    path,data=lab.run("kr1006vi1",f"astable-{f:g}",core,f"tran {step} {stop} 0 {step} uic",
                      "v(out) v(cap) i(VDD)",".options method=gear reltol=1e-4")
    if data[-1,0]<.99*stop:
        raise ValueError(f"{f}: truncated")
    result=lab.features(data,stop/2)
    result.pop("supply_mean_a")
    result["target_hz"]=f
    if result["out_min_v"] > .2 or result["out_max_v"] < 8.3:
        raise ValueError(f"{f}: output plateau check failed: {result}")
    lab.renders(path,data,f,"KR1006VI1 · reconstruction")
    # The bench helper exports rail current. This model powers its output from a behavioral source.
    waveform=(path/"temporel.csv").read_bytes()
    (path/"temporel.csv").write_bytes(waveform.replace(b"courant_source_a",b"courant_partiel_rail_a",1))
    (path/"meta.json").write_text(json.dumps(dict(**result,vcc_v=9,temp_c=27,
        scope="behavioral reconstruction; output stage current not charged to supply",
        partial_supply_current=True,capacitance_f=cap,tmax_s=step,
        audio_rates_hz=[48000,96000],audio_v_per_fs=6),indent=2),encoding="utf-8")
    return result

def conflict():
    core=f"""VDD vdd 0 9
VT tr 0 PWL(0 9 10u 9 11u 0 90u 0 91u 9)
VH th 0 PWL(0 0 30u 0 31u 9 60u 9 61u 0)
VR rst 0 PWL(0 0 2u 0 3u 9)
Xkr 0 tr out rst cv th dis vdd KR1006VI1
Xcmp 0 tr other rst cv2 th dis2 vdd KR1006VI1 PRIOR=0
Rload out 0 100k
Rother other 0 100k
{MODEL}"""
    path,data=lab.run("kr1006vi1","priorite",core,"tran 10n 110u 0 10n",
                      "v(tr) v(th) v(out) v(other)",".options method=gear")
    lab.csv_array(path/"priorite.csv",data,"temps_s,trig_v,thres_v,thres_prioritaire_v,trig_prioritaire_v")
    point=data[np.argmin(np.abs(data[:,0]-45e-6))]
    if not (point[3]<.2 and point[4]>8):
        raise ValueError(f"Priority test failed: {point}")
    return point

if __name__=="__main__":
    print(conflict(),flush=True)
    rows=[]
    for f in lab.FREQS:
        rows.append(astable(f))
        print(f,rows[-1]["freq_hz"],flush=True)
    lab.write_rows("kr1006vi1.csv",rows)
    (lab.OUT/"kr1006vi1"/"KR1006VI1.lib").write_text(MODEL,encoding="ascii")
