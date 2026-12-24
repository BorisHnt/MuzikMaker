from pathlib import Path
import math
import sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import matrice_cinq as matrix
import couplages as c
import numpy as np

def circuit(name):
    if name=="LM386":
        return c.MODELS[name]+"""VP vp 0 9
Cin inp inamp 1u
Rin inamp 0 100k
Xamp g1 0 inamp 0 pin vp byp g8 LM386
Rref1 g1 0 1G
Rref8 g8 0 1G
Cbyp byp 0 10u
Cout pin out 250u
Rload out 0 8
"""
    if name=="NJM4558":
        return c.SUPPLY+'.include "../../../.././modeles-locaux/NJM4558.lib"\n'+c.op("NJM4558_SUB","A","inp","out",20)
    return c.SUPPLY+c.MODELS[name]+c.op(name,"A","inp","out",20)

def job(f,name,level):
    stop=max(.13,14/f)
    src,detail=matrix.input_deck("fonctionnel",f,matrix.LEVELS[level],stop)
    tag=f"{f}Hz-{name}-{level}"
    p,d=matrix.capture("matrice-cinq/controle",tag,src+circuit(name),
                       "v(inp) v(out)",min(10e-6,1/(96*f)),stop)
    t,x,y=d.T
    lab.csv_array(p/"trace.csv",d,"temps_s,entree_v,sortie_v")
    m=matrix.analyze(p/"controle.wav",t,x,y,detail["f_src"])
    return dict(cas=tag,frequence_cible_hz=f,ampli=name,niveau=level,modele="macromodele specifique",**m)

if __name__=="__main__":
    jobs=[(f,n,l) for f in matrix.FREQS for n in ("LM741","TL072","NJM4558","LM386") for l in matrix.LEVELS]
    def safe(args):
        try:return (args,job(*args),None)
        except Exception as e:return (args,None,str(e))
    rows=[]
    fails=[]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for args,r,e in pool.map(safe,jobs):
            print(args,"OK" if r else e,flush=True)
            if r: rows.append(r)
            else: fails.append(dict(cas=str(args),erreur=e))
    lab.write_rows("matrice-controles-mesures.csv",rows)
    lab.write_rows("matrice-controles-echecs.csv",fails)
