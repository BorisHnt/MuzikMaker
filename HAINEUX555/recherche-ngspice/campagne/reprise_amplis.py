import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import bruit_amplis as noise
import numpy as np
lab.AMP["NJM4558"]=("NJM4558.lib","Xamp inp inv vp vn amp NJM4558_SUB")

for name in ("LM741","NJM4558"):
    rows=[]
    ac=np.loadtxt(lab.OUT/"amplis"/(name+"-ac")/"reponse.csv",delimiter=",",skiprows=1)
    gain=lambda f:float(np.interp(np.log(f),np.log(ac[:,0]),ac[:,1]))
    for level in (.05,.25,1.0):
        data=np.loadtxt(lab.OUT/"amplis"/f"{name}-{level:g}V"/"temporel.csv",delimiter=",",skiprows=1)
        rows.append(dict(model=name,input_vpk=level,gain_100hz_db=gain(100),
                         gain_1khz_db=gain(1000),gain_20khz_db=gain(20000),
                         **lab.sine_metrics(data[:,0],data[:,2],1000,.1,.02)))
    lab.write_rows(f"{name.lower()}-ampli.csv",rows)
    core=lab.BASE.format(ra=4700,rb=47000,cap=1/(lab.math.log(2)*98700*440))+lab.SW+lab.amp_stage(name)
    core+="Escale ideal 0 out 0 0.01\nRsmooth ideal pre 1k\nCsmooth pre 0 1n\nCin pre inp 1u\nRin inp 0 100k\n"
    try:
        p,d=lab.run("associations",name+"-front-filtre",core,"tran 1u 130m 0 1u uic",
                    "v(out) v(inp) v(amp)",".options method=gear reltol=3e-4")
        lab.csv_array(p/"temporel.csv",d,"temps_s,sortie_555_v,entree_ampli_v,sortie_ampli_v")
        for rate in (48000,96000):
            grid=.04+np.arange(lab.FS//12)/lab.FS
            v=np.interp(grid,d[:,0],d[:,3])
            audio=lab.signal.resample_poly(v-v.mean(),1,lab.FS//rate,window=("kaiser",10))
            if np.max(np.abs(audio))>=lab.VOLTS_PER_FS:
                raise ValueError("Clipping at common conversion gain")
            lab.wavfile.write(p/f"ecoute-{rate}.wav",rate,np.rint(audio*(32767/lab.VOLTS_PER_FS)).astype(np.int16))
    except Exception as exc:
        print(name,str(exc),flush=True)
lab.AMP.clear()
lab.AMP["NJM4558"]=("NJM4558.lib","Xamp inp inv vp vn amp NJM4558_SUB")
prior=lab.OUT/"bruit-amplis.csv"
previous=prior.read_bytes()
try:
    noise.main()
    (lab.OUT/"bruit-njm4558.csv").write_bytes(prior.read_bytes())
finally:
    prior.write_bytes(previous)

