from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as l
from kr1006vi1 import MODEL
import numpy as np
rows=[]
for delta in (-10,-2,0,2,10,30):
    start=30+delta
    for priority in (0,1):
        net=f"""VDD vdd 0 9
VT tr 0 PWL(0 9 20u 9 20.1u 0 40u 0 40.1u 9)
VH th 0 PWL(0 0 {start}u 0 {start+.1}u 9 {start+15}u 9 {start+15.1}u 0)
VR rst 0 PWL(0 0 2u 0 2.1u 9)
Xkr 0 tr out rst cv th dis vdd KR1006VI1 PRIOR={priority}
RL out 0 100k
{MODEL}"""
        p,d=l.run("validation/kr1006",f"delta-{delta}-P{priority}",net,
                  "tran 10n 70u 0 10n","v(tr) v(th) v(out)",".options method=gear")
        t,tr,th,y=d.T
        mask=(tr<3)&(th>6)
        overlap=np.trapezoid(mask.astype(float),t)
        high=np.trapezoid((mask&(y>4)).astype(float),t)
        rows.append(dict(decalage_us=delta,priorite_thres=priority,chevauchement_us=overlap*1e6,
                         sortie_haute_pendant_chevauchement_pct=100*high/overlap if overlap else None))
        l.csv_array(p/"trace.csv",d,"temps_s,trig_v,thres_v,sortie_v")
l.write_rows("validation-kr1006.csv",rows)

