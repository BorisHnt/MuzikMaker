import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import numpy as np
lab.AMP["NJM4558"]=("NJM4558.lib","Xamp inp inv vp vn amp NJM4558_SUB")
trace=np.loadtxt(lab.OUT/"timers"/"fonctionnel-440"/"temporel.csv",delimiter=",",skiprows=1)
t,y,_,_=trace.T
i=t>.02
up=lab.edges(t[i],y[i],4.5,True)
down=lab.edges(t[i],y[i],4.5,False)
p=up[2]-up[1]
high=down[down>up[1]][0]-up[1]
for name in ("LM741","NJM4558"):
    core=lab.amp_stage(name)
    core+=f"Vreplay out 0 PULSE(0 9 2m 2u 2u {high-2e-6} {p})\nEscale pre 0 out 0 0.01\nCin pre inp 1u\nRin inp 0 100k\n"
    path,data=lab.run("associations",name+"-front-rejoue",core,"tran 1u 130m 0 1u",
                      "v(out) v(inp) v(amp)",".options method=gear reltol=3e-4")
    lab.csv_array(path/"temporel.csv",data,"temps_s,sortie_555_v,entree_ampli_v,sortie_ampli_v")
    for rate in (48000,96000):
        grid=.04+np.arange(lab.FS//12)/lab.FS
        v=np.interp(grid,data[:,0],data[:,3])
        audio=lab.signal.resample_poly(v-v.mean(),1,lab.FS//rate,window=("kaiser",10))
        if np.max(np.abs(audio))>=lab.VOLTS_PER_FS:
            raise ValueError("Clipping at common conversion gain")
        lab.wavfile.write(path/f"ecoute-{rate}.wav",rate,np.rint(audio*(32767/lab.VOLTS_PER_FS)).astype(np.int16))
    print(name,flush=True)

