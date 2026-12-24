from pathlib import Path
import sys
import csv
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import matrice_cinq as matrix

capture0=matrix.capture
deck0=matrix.input_deck
def deck(source,f,amplitude,stop):
    return deck0(source,f,amplitude,.028)
def capture(group,case,net,vectors,step,stop):
    return capture0(group,case,net,vectors,step,.028)
if __name__=="__main__":
    matrix.capture=capture
    matrix.input_deck=deck
    jobs=[(14080,"deux-555","clair"),(14080,"deux-555","pousse"),(14080,"trois-555","pousse")]
    def safe(args):
        try:return matrix.job(args)
        except Exception as exc:
            print(args,str(exc),flush=True)
            return []
    with ThreadPoolExecutor(max_workers=3) as pool:
        groups=list(pool.map(safe,jobs))
    results=[row for group in groups for row in group]
    for r in results:
        r["condition_reprise"]="transitoire de 28 ms; segment boucle pour le WAV"
    p=lab.OUT/"matrice-cinq-mesures.csv"
    with p.open(encoding="utf-8",newline="") as file:
        old=list(csv.DictReader(file))
    lab.write_rows("matrice-cinq-mesures.csv",old+results)
    print("recovered",len(results),flush=True)

