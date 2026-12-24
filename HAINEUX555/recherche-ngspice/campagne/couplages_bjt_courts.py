from pathlib import Path
import sys
import json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import couplages as c
import campagne as lab
import circuit_bending as cb
import numpy as np

def shorter(group,name,net,nodes,header,stop=.401):
    path,d=lab.run(f"couplages/{group}",name,net,"tran 2u .181 0 2u",nodes,
                   ".options method=gear reltol=5e-4")
    if d[-1,0]<.1809 or not np.isfinite(d).all():
        raise ValueError(f"{name}: transient incomplete")
    lab.csv_array(path/"trace.csv",d,header)
    return path,d

render0=cb.render
def render(path,t,x,y,extra=None,duration=.4):
    return render0(path,t,x,y,dict(**(extra or {}),duree_ecoute_s=.18),duration=.18)

def run_case(name):
    try:
        return c.oscillators({name})
    except Exception as exc:
        print(name,str(exc),flush=True)
        return []

if __name__=="__main__":
    c.run=shorter
    cb.render=render
    with ThreadPoolExecutor(max_workers=1) as pool:
        result=list(pool.map(run_case,("555x3-C-vers-B","555x3-boucle-ABC","555x3-modulation-croisee")))
    lab.write_rows("couplages-555-BJT-courts.csv",[r for group in result for r in group])
