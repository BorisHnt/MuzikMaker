from pathlib import Path
import sys
import json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
import patchbay_monolithique as patch
import numpy as np

def measure(name):
    case=dict(patch.CASES)[name]
    root=l.OUT/"patchbay-monolithique"/name
    first=np.loadtxt(root/"trace.csv",delimiter=",",skiprows=1,usecols=(0,1,2,3))
    p,d=l.run("patchbay-monolithique-verification",name,patch.netlist(name,case),
         "tran 0.5u .181 0 0.5u","v(oa) v(ob) v(oc) v(vdd)",".options method=gear reltol=1e-4")
    assert d[-1,0]>.1809
    l.csv_array(p/"trace.csv",d,"temps_s,A_v,B_v,C_v,rail_v")
    result=[]
    for src,step in ((first,2),(d,.5)):
        t=src[:,0]
        mask=t>.07
        for threshold in (3,4,5):
            row=dict(cas=name,pas_max_us=step,seuil_v=threshold)
            for i,channel in enumerate("ABC",1):
                e=l.edges(t[mask],src[mask,i],threshold,True)
                row[channel+"_fronts"]=len(e)
                row[channel+"_hz"]=float(1/np.mean(np.diff(e))) if len(e)>1 else None
            result.append(row)
    return result
if __name__=="__main__":
    with ThreadPoolExecutor(max_workers=3) as pool:
        rows=[r for group in pool.map(measure,("temoin","AOP-2-vers-C-CONT","boucle-A-B-C-amplis")) for r in group]
    l.write_rows("patchbay-monolithique-verification.csv",rows)
    print(len(rows))
