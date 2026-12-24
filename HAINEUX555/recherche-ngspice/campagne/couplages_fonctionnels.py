from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import couplages as c
import campagne as lab
import circuit_bending as cb

FUNC="""* Functional 555 for this astable only. TRIG and THRES are wired together.
.subckt NE555 G TR OUT RST CV TH DIS VCC
R1 VCC CV 5k
R2 CV mid 5k
R3 mid G 5k
Bctrl ctrl G V=4*V(TH,G)/max(V(CV,G),.1)-3
Sdis DIS G ctrl G SW555
Slo OUT G ctrl G SW555
Shi VCC OUT G ctrl SW555
.model SW555 SW(Ron=10 Roff=1e10 Vt=0 Vh=1)
.ends NE555
"""
run_original=c.run
render_original=cb.render
def run(group,name,net,nodes,header,stop=.401):
    new=net.replace('.include "../../../.././modeles-locaux/ne555-tiers.lib"',FUNC)
    return run_original(group,"F-"+name,new,nodes,header,stop)
def render(path,t,x,y,extra=None,duration=.4):
    return render_original(path,t,x,y,dict(**(extra or {}),modele="555 fonctionnel astable"),duration)
def main():
    c.run=run
    cb.render=render
    lab.write_rows("couplages-555-fonctionnels.csv",c.oscillators())
if __name__=="__main__":
    main()

