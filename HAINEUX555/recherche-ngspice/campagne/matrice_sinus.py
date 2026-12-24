from pathlib import Path
import sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import matrice_cinq as matrix

def source(_,f,amplitude,stop):
    return f"VIN inp 0 SIN(0 {amplitude} {f})\n",dict(signal="sinus exact",f_src=f,duty=None)

if __name__=="__main__":
    matrix.SOURCES=["sinus-ideal"]
    matrix.input_deck=source
    rows=[]
    fails=[]
    for f in matrix.FREQS:
        for l in matrix.LEVELS:
            try:
                rows.extend(matrix.job((f,"sinus-ideal",l)))
                print(f,l,len(rows),flush=True)
            except Exception as e:
                fails.append(dict(cas=f"{f}-{l}",erreur=str(e)))
    lab.write_rows("matrice-sinus-mesures.csv",rows)
    lab.write_rows("matrice-sinus-echecs.csv",fails)

