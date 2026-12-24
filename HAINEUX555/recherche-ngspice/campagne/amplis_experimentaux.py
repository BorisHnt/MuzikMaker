from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import json
import numpy as np
from scipy import signal
from scipy.io import wavfile

OUT=lab.OUT/"amplis-experimentaux"
FS=384000
SCALE=8.0
OTA=""".include "../../../extension-sources/ota/LM13700.MOD"
VP vp 0 12
VN vn 0 -12
IB vp bias {bias}
ID vp diode {diode}
RD diode 0 1G
VIN src 0 SIN(0 {level} 440)
EIP vp_in 0 src 0 0.5
EIN vn_in 0 src 0 -0.5
RP vp_in ip 1k
RN vn_in im 1k
XOTA bias diode ip im out vn buf_in buf_out vp LM13700/NS
RBUF buf_in 0 10k
RBUFO buf_out 0 10k
RL out 0 10k
"""
NORTON="""* Behavior-level Norton reconstruction, not a manufacturer macromodel.
VCC vdd 0 9
VBIAS bias 0 4.5
VIN in 0 SIN({offset} {amplitude} 440)
RP bias p 100k
RI in m 100k
RF out m 100k
VPM p pd 0
VMM m md 0
DP pd 0 DIN
DM md 0 DIN
.model DIN D(Is=10f N=1)
Bamp cmd 0 V={max(.15,min(V(vdd)-1.0,1e6*(I(VPM)-I(VMM))))}
Rlag cmd out 100
Clag out 0 1n
RL out 0 10k
"""
MULT="""* Behavioral AD633 transfer function from public datasheet.
VX x 0 SIN(0 2 440)
VY y 0 SIN({offset} 2 125)
VZ z 0 0
Bout out 0 V=V(x)*V(y)/10+V(z)
RL out 0 10k
"""

def process(case,kind,circuit,vectors):
    p,d=lab.run("amplis-experimentaux",case,circuit,"tran 2u 215m 0 2u",vectors,
                ".options method=gear reltol=1e-4")
    t,inp,out=d.T
    if t[-1]<.2149:
        raise ValueError(f"{case}: incomplete trace")
    grid=.01+np.arange(FS//5)/FS
    y=np.interp(grid,t,out)
    ac=y-np.mean(y)
    fft=2*np.abs(np.fft.rfft(ac))/len(ac)
    freq=np.fft.rfftfreq(len(ac),1/FS)
    def tone(f):
        return float(2*abs(np.mean(ac*np.exp(-2j*np.pi*f*grid))))
    harmonics=[tone(440*k) for k in range(1,11)]
    lab.csv_array(p/"temporel.csv",d,"temps_s,entree_v,sortie_v")
    lab.csv_array(p/"spectre.csv",np.column_stack((freq,fft)),"freq_hz,amplitude_vcrete")
    for rate in (48000,96000):
        wav=signal.resample_poly(ac,1,FS//rate,window=("kaiser",10))
        if np.max(np.abs(wav))>=SCALE:
            raise ValueError(f"{case}: audio clipping")
        wavfile.write(p/f"ecoute-{rate}.wav",rate,np.rint(wav*(32767/SCALE)).astype(np.int16))
    meta=dict(case=case,model=kind,dc_v=float(y.mean()),min_v=float(y.min()),max_v=float(y.max()),
              tone_440_v=harmonics[0],tone_315_v=tone(315),tone_565_v=tone(565),
              thd_pct=None if kind=="AD633 equation" else float(100*np.linalg.norm(harmonics[1:])/harmonics[0]))
    (p/"meta.json").write_text(json.dumps(meta,indent=2),encoding="utf-8")
    return meta

def main():
    rows=[]
    for bias,diode,level in [(50e-6,0,.005),(500e-6,0,.005),(500e-6,0,.12),(500e-6,500e-6,.12)]:
        case=f"LM13700-I{bias*1e6:g}-D{diode*1e6:g}-Vin{level*1000:g}"
        rows.append(process(case,"LM13700 National",OTA.format(bias=bias,diode=diode,level=level),"v(src) v(out)"))
    for offset,amp in [(2.5,.4),(2.5,2.1),(2.5,3.8)]:
        circuit=NORTON.replace("{offset}",str(offset)).replace("{amplitude}",str(amp))
        rows.append(process(f"LM3900-principe-{amp:g}","Norton behavioral",circuit,"v(in) v(out)"))
    for offset in (0,2):
        rows.append(process(f"AD633-equation-offset{offset}","AD633 equation",MULT.format(offset=offset),"v(x) v(out)"))
    lab.write_rows("amplis-experimentaux.csv",rows)
    for row in rows:
        print(row,flush=True)

if __name__=="__main__":
    main()

