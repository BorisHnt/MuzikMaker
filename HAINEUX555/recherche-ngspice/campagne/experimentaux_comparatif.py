from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import amplis_experimentaux as ex
import campagne as lab
import csv
import numpy as np
import matplotlib.pyplot as plt

root=Path(__file__).resolve().parent
r=ex.process("LM13700-I500-D0-Vin12p2","LM13700 National",
    ex.OTA.format(bias=.0005,diode=0,level=.0122),"v(src) v(out)")
lab.write_rows("amplis-experimentaux-egalisation.csv",[r])
print(r,flush=True)
cases=[
    (["LM13700-I500-D0-Vin120","LM13700-I500-D500-Vin120"],"LM13700 · polarisation des diodes"),
    (["LM3900-principe-2.1","LM3900-principe-3.8"],"Norton · écrêtage asymétrique"),
    (["AD633-equation-offset0","AD633-equation-offset2"],"AD633 · ring mod et modulation AM"),
]
labels=[["Sans courant dans les diodes","500 µA dans les diodes"],
        ["Entrée 2,1 V crête","Entrée 3,8 V crête"],
        ["Modulante centrée","Modulante + 2 V DC"]]
fig,axes=plt.subplots(3,1,figsize=(10,9))
for k,((paths,title),ax) in enumerate(zip(cases,axes)):
    for name,label in zip(paths,labels[k]):
        p=ex.OUT/name
        if k<2:
            t,_,o=np.loadtxt(p/"temporel.csv",delimiter=",",skiprows=1).T
            select=(t>=.02)&(t<=.025)
            ax.plot((t[select]-.02)*1000,o[select],label=label)
        else:
            f,a=np.loadtxt(p/"spectre.csv",delimiter=",",skiprows=1).T
            keep=np.isin(f,[315,440,565])
            ax.stem(f[keep],a[keep],label=label)
    ax.set_title(title,loc="left")
    ax.set_ylabel("Sortie [V]" if k<2 else "Amplitude [V crête]")
    ax.set_xlabel("Temps [ms]" if k<2 else "Fréquence [Hz]")
    ax.legend(loc="upper right")
    ax.grid(alpha=.22)
fig.tight_layout()
fig.savefig(ex.OUT/"comparatif.png",dpi=150)
