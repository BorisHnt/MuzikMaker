import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from concurrent.futures import ThreadPoolExecutor
from validation_realite import lock
import campagne as l
jobs=[(f,s) for f in (220,300,350,380,500,520,560,620,880) for s in (4e-6,2e-6)]
def run(p):
 try:return lock(*p)[0]
 except Exception as e:return dict(B_cible_hz=p[0],pas_us=p[1]*1e6,erreur=str(e))
with ThreadPoolExecutor(max_workers=5) as pool:
 rows=list(pool.map(run,jobs))
for r in rows:
 if "coherence_phase_AB" in r:
  r["verrouillage_sur_fenetre"]=abs(r["frequence_A_hz"]-r["frequence_B_hz"])<.2 and r["coherence_phase_AB"]>.95
 print(r)
l.write_rows("validation-verrouillage-etendu.csv",rows)
