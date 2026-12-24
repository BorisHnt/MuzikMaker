from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
core=""".include "../../../extension-sources/SLCJ010C/lm2901.lib"
VD d 0 9
VI in 0 SIN(2.5 0.9 440)
VTH ref 0 2.5
RI in ip 100k
RH out ip 4700k
XU ip ref d 0 out LM2901
RPU out d 10k
CL out 0 100p
"""
p,d=lab.run("compatibilite", "LM2901",core,"tran 1u 5m 0 1u","v(in) v(out)")
print(p,len(d),d[:,2].min(),d[:,2].max())

