import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import numpy as np

def main():
    rows=[]
    for name in lab.AMP:
        try:
            circuit="Vin inp 0 dc 0 ac 1\n"+lab.amp_stage(name)
            path,data=lab.run("amplis-complements",f"{name}-bruit",circuit,
                "noise v(amp) Vin dec 100 20 20000\nsetplot noise1",
                "onoise_spectrum inoise_spectrum")
            lab.csv_array(path/"bruit.csv",data,
                          "freq_hz,bruit_sortie_v_racine_hz,bruit_ramen_entree_v_racine_hz")
            f,out,inp=data.T
            rows.append(dict(model=name,output_noise_v_rms=float(np.sqrt(np.trapezoid(out*out,f))),
                             input_asd_1khz_v_sqrt_hz=float(np.interp(1000,f,inp))))
        except Exception as exc:
            rows.append(dict(model=name,error=str(exc)))
    lab.write_rows("bruit-amplis.csv",rows)
if __name__=="__main__":
    main()
