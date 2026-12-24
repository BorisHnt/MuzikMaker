import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import amplis_complements as extra
import bruit_amplis as noise
lab.AMP.clear()
lab.AMP["NJM4558"]=("NJM4558.lib","Xamp inp inv vp vn amp NJM4558_SUB")
jobs=[("njm4558-ampli.csv",lab.amplifier),("njm4558-paliers.csv",extra.steps),("njm4558-association",extra.cascade)]
errors=[]
for label,job in jobs:
    try:
        result=job("NJM4558")
        if result:
            lab.write_rows(label,result)
    except Exception as exc:
        errors.append(dict(case=label,error=str(exc)))
    print(label,flush=True)
lab.write_rows("njm4558-echecs.csv",errors)
