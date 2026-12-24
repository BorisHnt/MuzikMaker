import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import numpy as np
import json

rows=[]
for path in sorted((lab.OUT/"timers").glob("*/meta.json")):
    meta=json.loads(path.read_text())
    t,y,c,i=np.loadtxt(path.parent/"temporel.csv",delimiter=",",skiprows=1).T
    t,y=t[t>=t[-1]/2],y[t>=t[-1]/2]
    lo,hi=np.quantile(y,[.02,.98])
    edges=[]
    for rising in (True,False):
        a,b=[lo+p*(hi-lo) for p in ([.1,.9] if rising else [.9,.1])]
        start=lab.edges(t,y,a,rising)
        end=lab.edges(t,y,b,rising)
        widths=[]
        for x in start:
            j=np.searchsorted(end,x)
            if j<len(end) and 0<end[j]-x<.1/meta["freq_hz"]:
                widths.append(end[j]-x)
        edges.append(float(1e9*np.median(widths)) if widths else None)
    a=meta["ra_ohm"]
    b=meta["rb_ohm"]
    cap=meta["capacitance_f"]
    ron=10
    frac=ron/(a+ron)
    tup=(a+b)*cap*np.log(2)
    tdown=(b+a*frac)*cap*np.log((2/3-frac)/(1/3-frac))
    pred=1/(tup+tdown)
    rows.append(dict(model=meta["model"],target_hz=meta["target_hz"],spice_hz=meta["freq_hz"],
                     dsp_thevenin_hz=pred,spice_minus_dsp_cents=1200*np.log2(meta["freq_hz"]/pred),
                     rise_ns=edges[0],fall_ns=edges[1],out_low_plateau_v=lo,out_high_plateau_v=hi,
                     excursion_high_v=float(y.max()-hi),excursion_low_v=float(lo-y.min())))
lab.write_rows("confrontation-dsp.csv",rows)

