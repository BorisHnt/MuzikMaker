from dataclasses import dataclass
from pathlib import Path
import math
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import matplotlib.pyplot as plt
import numpy as np

@dataclass(frozen=True)
class Envelope:
    a0_db: float
    gbw_mhz: float
    slew: float
    peak_v: float
    load: float = 10000
    amplitude_v: float = 5
    rail_v: float = 15

PROFILES = {
    "K140UD7": [Envelope(20*math.log10(30000), 1, .3, 10.5, 2000)],
    "TP2261": [Envelope(120, 3.5, 15, 14.8)],
    "BA4558": [Envelope(100, 2, 1, 14)],
    "NJM2068": [Envelope(120, 27, 6, 13.5, 2000)],
    "NJM4580": [Envelope(110, 15, 5, 13.5, 2000)],
    "FDOA-01": [Envelope(100, 1, .5, 12), Envelope(100, 10, 15, 12)],
    "SC1403-0": [Envelope(80, 32, 70, 1.0, 10000, .6, 1.65),
                 Envelope(80, 32, 70, 1.45, 10000, .6, 1.65)],
}
LABELS = {"K140UD7":"К140УД7","K174UN7":"К174УН7"}
EXT=lab.OUT/"amplis-huit"
PNG=EXT/"images"
RAW=EXT/"essais"

def simulate(name, variant, label, core, analysis, vectors, header, stop=None):
    path,d=lab.run("amplis-huit/essais",f"{name}-{variant}-{label}",core,analysis,vectors,
                   ".options method=gear reltol=1e-5")
    if stop and d[-1,0]<.999*stop:
        raise ValueError(f"{name}/{label} incomplete")
    if not np.all(np.isfinite(d)):
        raise ValueError(f"{name}/{label} non-finite result")
    lab.csv_array(path/"mesures.csv",d,header)
    return d

def op_circuit(p,stim):
    gm=2*np.pi*p.gbw_mhz*1e-3
    rdom=10**(p.a0_db/20)/gm
    ilim=p.slew*1e-3
    return f"""* Original envelope: open loop gain, dominant pole, slew and fixed output swing.
VP vp 0 {p.rail_v}
VN vn 0 {-p.rail_v}
VIN inp 0 {stim}
RF out fb 19k
RG fb 0 1k
RL out 0 {p.load}
Cdom st 0 1n
Rdom st 0 {rdom:.12g}
* The overdrive term bleeds the state outside the output range.
Bgm 0 st I={{min(max({gm:.12g}*V(inp,fb),{-ilim:.12g}),{ilim:.12g})-0.1*(max(V(st)-{p.peak_v},0)+min(V(st)+{p.peak_v},0))}}
Bout out 0 V={{max(-{p.peak_v},min({p.peak_v},V(st)))}}
"""

def sine_summary(d,f,t0,cycles=8):
    n=8192
    t=t0+np.arange(n)*cycles/(f*n)
    y=np.interp(t,d[:,0],d[:,2])
    h=np.array([2*abs(np.mean(y*np.exp(-2j*np.pi*k*f*t))) for k in range(1,11)])
    return dict(vpk_1=float(h[0]),thd_pct=float(100*np.linalg.norm(h[1:])/h[0]),
                vrms=float(np.sqrt(np.mean(y*y))),vmin=float(y.min()),vmax=float(y.max()))

def gain_at(ac,f):
    return float(np.interp(np.log(f),np.log(ac[:,0]),ac[:,1]))

def op_run(name):
    p_list=PROFILES[name]
    fig,ax=plt.subplots(3,1,figsize=(9,8))
    rows=[]
    for j,p in enumerate(p_list):
        variant=("estimation" if len(p_list)==1 else f"scenario-{j+1}")
        ac=simulate(name,variant,"ac",op_circuit(p,"DC 0 AC 1"),"ac dec 60 10 5Meg",
                    "db(v(out)) ph(v(out))","freq_hz,gain_db,phase_rad")
        a=p.amplitude_v/20
        for f in (440,14080):
            step=1/f/400
            stop=24/f
            data=simulate(name,variant,f"sin-{f}",op_circuit(p,f"SIN(0 {a} {f})"),
                      f"tran {step} {stop} 0 {step}","v(inp) v(out)","temps_s,entree_v,sortie_v",stop)
            m=sine_summary(data,f,12/f)
            rows.append(dict(reference=name,variant=variant,stimulus=f"sin-{f}",
                             rail_v=p.rail_v,load_ohm=p.load,requested_vpk=p.amplitude_v,
                             gain_1k_db=gain_at(ac,1000),gain_20k_db=gain_at(ac,20000),**m))
            if f==14080:
                mask=(data[:,0]>=12/f)&(data[:,0]<=15/f)
                ax[1].plot(1e6*(data[mask,0]-12/f),data[mask,2],label=variant)
        overload=p.peak_v*1.35/20
        stim=f"PWL(0 0 50u 0 50.03u {overload} 150u {overload} 150.03u 0)"
        pulse=simulate(name,variant,"palier",op_circuit(p,stim),"tran 25n 250u 0 25n",
                       "v(inp) v(out)","temps_s,entree_v,sortie_v",250e-6)
        ax[2].plot(pulse[:,0]*1e6,pulse[:,2],label=variant)
        ax[0].semilogx(ac[:,0],ac[:,1],label=variant)
        if not 25.8<gain_at(ac,1000)<26.1:
            raise ValueError(f"{name} small signal gain sanity check failed")
    ax[0].set(xlabel="Fréquence [Hz]",ylabel="Gain [dB]",title="Petit signal · gain demandé 20")
    ax[1].set(xlabel="Temps [µs]",ylabel="Sortie [V]",title="Grand signal · 14,08 kHz")
    ax[2].set(xlabel="Temps [µs]",ylabel="Sortie [V]",title="Palier de surcharge et retour")
    finish(fig,ax,name)
    return rows

def finish(fig,ax,name):
    for pane in ax:
        pane.legend(loc="best")
        pane.grid(alpha=.22)
    fig.suptitle(f"{LABELS.get(name,name)} · enveloppe comportementale",fontweight="bold")
    fig.tight_layout()
    fig.savefig(PNG/f"{name}.png",dpi=145)
    plt.close(fig)

def power():
    name="K174UN7"
    fig,ax=plt.subplots(3,1,figsize=(9,8))
    rows=[]
    # 6 V peak corresponds to 4.5 W/4 ohm for a sine. The limit is a scenario.
    core="""VDD vdd 0 15
Bmid mid 0 V=V(vdd)/2
VIN inp 0 {stim}
Eamp pre mid inp 0 20
Rlp pre filtered 1k
Clp filtered mid 7.96n
Bdriver pin mid V={{max(-6,min(6,V(filtered,mid)))}}
CO pin out 1500u
RL out 0 4
"""
    ac=simulate(name,"4ohm","ac",core.format(stim="DC 0 AC 1"),"ac dec 60 5 1Meg",
                "db(v(out)) ph(v(out))","freq_hz,gain_db,phase_rad")
    ax[0].semilogx(ac[:,0],ac[:,1],label="4 Ω")
    for amp in (.05,.30,.45):
        f=1000
        data=simulate(name,"4ohm",f"sin-{amp:g}",core.format(stim=f"SIN(0 {amp} {f})"),
                      "tran 1u 130m 0 1u","v(inp) v(out)","temps_s,entree_v,sortie_v",.13)
        m=sine_summary(data,f,.11)
        rows.append(dict(reference=name,variant="4ohm",stimulus=f"sin-1000-entree-{amp:g}",
                         rail_v=15,load_ohm=4,requested_vpk=20*amp,load_power_w=m["vrms"]**2/4,
                         gain_1k_db=gain_at(ac,1000),gain_20k_db=gain_at(ac,20000),**m))
        mask=(data[:,0]>=.11)&(data[:,0]<=.113)
        ax[1].plot((data[mask,0]-.11)*1000,data[mask,2],label=f"{amp:g} V crête entrée")
        ax[2].scatter(m["vrms"]**2/4,m["thd_pct"],label=f"{amp:g} V crête entrée")
    ax[0].set(xlabel="Fréquence [Hz]",ylabel="Gain [dB]",title="Bande de travail · filtre et condensateur de liaison")
    ax[1].set(xlabel="Temps [ms]",ylabel="Sortie [V]",title="Écrêtage à 1 kHz")
    ax[2].set(xlabel="Puissance moyenne dans 4 Ω [W]",ylabel="THD [%]",title="Effet de la limite de 6 V crête choisie")
    finish(fig,ax,name)
    return rows

def main():
    PNG.mkdir(parents=True,exist_ok=True)
    rows=[]
    for name in PROFILES:
        rows.extend(op_run(name))
        print(name,flush=True)
    rows.extend(power())
    print("K174UN7",flush=True)
    lab.write_rows("amplis-huit.csv",rows)
    if len(list(PNG.glob("*.png")))!=8:
        raise ValueError("Expected 8 PNGs")

if __name__=="__main__":
    main()
