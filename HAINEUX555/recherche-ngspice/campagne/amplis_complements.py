import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import numpy as np

def steps(name):
    rows=[]
    for temp in (0,25,70):
        core=lab.amp_stage(name)
        stim="Vin inp 0 PWL(0 0 20m 0 20.01m .05 22m .05 22.01m -.05 24m -.05 24.01m 1.5 31m 1.5 31.01m 0) DC 0 AC 1\n"
        path,data=lab.run("amplis-complements",f"{name}-{temp}C",stim+core,
                          "tran 0.25u 36m 0 0.25u","v(inp) v(amp)",f".temp {temp}\n.options method=gear")
        lab.csv_array(path/"palier.csv",data,"temps_s,entree_v,sortie_v")
        t,u,y=data.T
        s=np.diff(y)/np.diff(t)/1e6
        midpoint=(t[:-1]+t[1:])/2
        rise=s[(midpoint>.020)&(midpoint<.0201)]
        fall=s[(midpoint>.022)&(midpoint<.0221)]
        overload=(t>=.024)&(t<=.031)
        # AC-coupled LM386 is assessed against its local extrapolated output, not DC recovery.
        ix=np.flatnonzero(t>=.03101)
        settle=None
        if name!="LM386":
            ref=np.median(y[(t>.0355)&(t<.036)])
            bad=ix[np.abs(y[ix]-ref)>.02]
            if len(bad)==0:
                settle=0
            elif bad[-1]<len(t)-1:
                settle=float((t[bad[-1]+1]-.03101)*1e6)
        rows.append(dict(model=name,temp_c=temp,peak_rise_v_per_us=float(np.max(rise)),
                         peak_fall_v_per_us=float(np.min(fall)),overload_min_v=float(y[overload].min()),
                         overload_max_v=float(y[overload].max()),settle_20mv_us=settle))
    return rows

def cascade(name):
    f=440
    core=lab.BASE.format(ra=4700,rb=47000,cap=1/(lab.math.log(2)*98700*f))
    core=core.replace("VDD vdd 0 9","VDD vdd 0 PWL(0 0 5u 9)")
    core+=lab.BJT+lab.amp_stage(name)
    core+="Escale pre 0 out 0 0.01\nCin pre inp 1u\nRin inp 0 100k\n"
    path,data=lab.run("associations",name+"-bjt-tiers",core,"tran 1u 130m 0 1u uic",
                      "v(out) v(inp) v(amp)",".options method=gear")
    lab.csv_array(path/"temporel.csv",data,"temps_s,sortie_555_v,entree_ampli_v,sortie_ampli_v")
    t,_,_,y=data.T
    for rate in (48000,96000):
        grid=.04+np.arange(lab.FS//12)/lab.FS
        v=np.interp(grid,t,y)
        audio=lab.signal.resample_poly(v-v.mean(),1,lab.FS//rate,window=("kaiser",10))
        if np.max(np.abs(audio))>=lab.VOLTS_PER_FS:
            raise ValueError("Clipping at common conversion gain")
        lab.wavfile.write(path/f"ecoute-{rate}.wav",rate,np.rint(audio*(32767/lab.VOLTS_PER_FS)).astype(np.int16))

if __name__=="__main__":
    rows=[]
    failures=[]
    for name in lab.AMP:
        for function in (steps,cascade):
            try:
                result=function(name)
                if result:
                    rows.extend(result)
            except Exception as exc:
                failures.append(dict(case=f"{name}-{function.__name__}",error=str(exc)))
            print(name,function.__name__,flush=True)
    lab.write_rows("amplis-complements.csv",rows)
    lab.write_rows("amplis-complements-echecs.csv",failures)
