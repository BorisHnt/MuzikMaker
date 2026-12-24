from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import circuit_bending as cb
import numpy as np

def comparator():
    for threshold,feedback,c in ((2.5,4700,100),(3.1,4700,100),(2.5,1000,100),(2.5,4700,4700)):
        name=f"Comparateur-OC-seuil{threshold:g}-Rh{feedback}k-C{c}p"
        circuit=f"""* Approximate open-collector comparator, not a vendor macromodel.
VD d 0 9
VI in 0 SIN(2.5 0.9 440)
VTH ref 0 {threshold}
RI in ip 100k
RH out ip {feedback}k
Ediff ctrl0 0 ref ip 1
Rlag ctrl0 ctrl 1k
Clag ctrl 0 1n
Bsink out 0 I={{V(out)*(1e-10 + (1/60)*(0.5+0.5*tanh(V(ctrl)/0.018)))}}
RPU out d 10k
CL out 0 {c}p
"""
        p,d=cb.spice("comparateur",name,circuit,"v(in) v(out) v(ip)",
                      "temps_s,entree_v,sortie_v,entree_plus_v")
        t,x,y,_=d.T
        duty=np.trapezoid((y>4.5).astype(float),t)/(t[-1]-t[0])
        cb.render(p,t,x,y,dict(seuil_v=threshold,feedback_kohm=feedback,charge_pf=c,duty_pct=100*duty))
        print(name,duty,flush=True)

def wide_case():
    p=cb.ROOT/"double-timer"/"KR1006x2-P1-C33n-M0.8-I500u"
    t,master,sec,y,_,_=np.loadtxt(p/"trace.csv",delimiter=",",skiprows=1).T
    stable=t>.02
    edges_a=lab.edges(t[stable],master[stable],4.3,True)
    edges_b=lab.edges(t[stable],sec[stable],4.3,True)
    cb.SCALE=12
    cb.render(p,t,sec,y,dict(priorite_thres=True,c_nf=33,seuil_mod_v=.8,ota_bias_ua=500,
                             impulsions_maitre=len(edges_a),impulsions_second=len(edges_b),
                             volts_per_full_scale=12))
    print("wide_case",len(edges_b),flush=True)

if __name__=="__main__":
    wide_case()
    cb.SCALE=8
    comparator()

