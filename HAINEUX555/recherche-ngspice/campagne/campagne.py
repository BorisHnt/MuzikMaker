from pathlib import Path
import csv
import json
import math
import os
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "modeles-locaux"
OUT = ROOT / "resultats"
EXE = Path(os.environ["LOCALAPPDATA"]) / "Programs/ngspice-47/Spice64/bin/ngspice_con.exe"
FREQS = [27.5, 55, 110, 220, 440, 880, 1760, 3520, 7040, 14080]
SEED = 555
FS = 768000
VOLTS_PER_FS = 6
BASE = """VDD vdd 0 9
RA vdd dis {ra}
RB dis cap {rb}
CT cap 0 {cap} ic=0
RL out 0 100k
CL out 0 15p
"""
SW = """BCTRL ctrl 0 V=6*V(cap)/max(V(vdd),0.1)-3
Sdis dis 0 ctrl 0 S555
Slo out 0 ctrl 0 S555
Shi vdd out 0 ctrl S555
.model S555 SW(Ron=10 Roff=1e10 Vt=0 Vh=1)
"""
BJT = """.include "../../modeles-locaux/ne555-tiers.lib"
X555 0 cap out vdd cv cap dis vdd NE555
CCV cv 0 10n
"""
AMP = {
    "LM741": ("lm741/lm741.lib", "Xamp inp inv vp vn amp LM741"),
    "TL072": ("TL072.301", "Xamp inp inv vp vn amp TL072"),
    "LM386": ("LM386.sub", "Xamp g1 0 inp 0 pin6out vp byp g8 LM386"),
}

def run(group, case, circuit, command, vectors, extra=""):
    path = OUT / group / case
    path.mkdir(parents=True, exist_ok=True)
    deck = f"""{case}
{circuit}
{extra}
.control
set wr_vecnames
set wr_singlescale
set numdgt=13
{command}
wrdata trace.dat {vectors}
quit
.endc
.end
"""
    # Decks live three levels below the campaign root.
    deck = deck.replace("../../modeles-locaux/", "../../../modeles-locaux/")
    (path / "banc.cir").write_text(deck, encoding="ascii")
    log = subprocess.run([EXE, "-b", "banc.cir"], cwd=path, text=True,
                         capture_output=True, timeout=60, errors="replace")
    if log.returncode or not (path / "trace.dat").is_file() or "aborted" in log.stdout+log.stderr:
        (path / "erreur.log").write_text(log.stdout+log.stderr, encoding="utf-8")
        raise RuntimeError(f"{group}/{case}: {log.stderr[-900:]}")
    data = np.loadtxt(path / "trace.dat", skiprows=1)
    if len(data) < 10:
        raise RuntimeError(f"{group}/{case}: too few samples")
    (path / "trace.dat").unlink()
    return path, data

def edges(t, y, threshold, rising):
    shifted = y-threshold
    mask = ((shifted[:-1] < 0) & (shifted[1:] >=0) if rising
            else (shifted[:-1] > 0) & (shifted[1:] <=0))
    i = np.flatnonzero(mask)
    return t[i] - shifted[i]*(t[i+1]-t[i])/(shifted[i+1]-shifted[i])

def features(data, t0):
    t, y, cap, current = data.T
    i = np.searchsorted(t, t0)
    hi, lo = np.quantile(y[i:], [0.98, 0.02])
    threshold = (hi+lo)/2
    up, down = edges(t[i:], y[i:], threshold, True), edges(t[i:], y[i:], threshold, False)
    periods = np.diff(up)
    high = []
    for a,b in zip(up[:-1], up[1:]):
        falling = down[(down>a)&(down<b)]
        if len(falling)==1:
            high.append((falling[0]-a)/(b-a))
    if len(periods)<2 or not high:
        raise ValueError("Oscillation not detected")
    return dict(freq_hz=float(1/np.mean(periods)), duty_pct=float(100*np.mean(high)),
                period_std_s=float(np.std(periods)), out_min_v=float(y[i:].min()),
                out_max_v=float(y[i:].max()), cap_min_v=float(cap[i:].min()),
                cap_max_v=float(cap[i:].max()),
                supply_mean_a=float(np.trapezoid(-current[i:],t[i:])/(t[-1]-t[i])),
                first_rising_s=(float(q[0]) if len(q:=edges(t,y,threshold,True)) else None))

def csv_array(path, data, header):
    np.savetxt(path, data, delimiter=",", header=header, comments="", fmt="%.9g")

def renders(path, data, frequency, model):
    t, y, cap, current = data.T
    csv_array(path/"temporel.csv", np.column_stack((t,y,cap,-current)),
              "temps_s,sortie_v,condensateur_v,courant_source_a")
    stable = np.searchsorted(t, t[-1]/2)
    grid = np.arange(math.ceil(t[stable]*FS),math.floor(t[-1]*FS))/FS
    voltage = np.interp(grid,t,y)
    centered = voltage - np.mean(voltage)
    w = signal.windows.hann(len(centered),sym=False)
    spectrum = 2*np.abs(np.fft.rfft(w*centered))/w.sum()
    csv_array(path/"spectre.csv",np.column_stack((np.fft.rfftfreq(len(w),1/FS),spectrum)),
              "freq_hz,amplitude_vcrete")
    for rate in (48000,96000):
        grid = np.arange(FS)/FS
        # Repeat one steady cycle with fractional position, then anti-alias and decimate.
        crossing = edges(t[stable:], y[stable:], (np.quantile(y[stable:],.02)+np.quantile(y[stable:],.98))/2, True)
        period = crossing[-1]-crossing[-2]
        phase = np.remainder(grid,period)+crossing[-2]
        channels = np.column_stack((np.interp(phase,t,y),np.interp(phase,t,cap)))
        channels -= channels.mean(axis=0)
        audio = signal.resample_poly(channels,1,FS//rate,axis=0,window=("kaiser",10))
        if np.max(np.abs(audio)) >= VOLTS_PER_FS:
            raise ValueError(f"WAV clipping: {path}")
        wavfile.write(path/f"ecoute-{rate}.wav",rate,np.rint(audio*(32767/VOLTS_PER_FS)).astype(np.int16))
    fig,axes = plt.subplots(3,1,figsize=(9,7),sharex=True)
    sel=(t>=t[-1]*.70)&(t<=t[-1]*.70+2/frequency)
    for ax,values,label in zip(axes,(y,cap,-current*1000),("Sortie [V]","Condensateur [V]","Courant [mA]")):
        ax.plot(t[sel]*1000,values[sel],linewidth=1)
        ax.set_ylabel(label)
        ax.grid(alpha=.22)
    axes[-1].set_xlabel("Temps [ms]")
    fig.suptitle(f"{model} · {frequency:g} Hz")
    fig.tight_layout()
    fig.savefig(path/"oscillogramme.png",dpi=125)
    plt.close(fig)

def timer(model,f,case,group="timers",vcc=9,temp=25,ra=4700,rb=47000,cf=1):
    cap = cf/(math.log(2)*98700*f)
    core = SW if model=="fonctionnel" else BJT
    # Switch states require a known start. BJT model gets a short physical supply ramp.
    supply = str(vcc) if model=="fonctionnel" else f"PWL(0 0 5u {vcc})"
    circuit = BASE.format(ra=ra,rb=rb,cap=cap).replace("VDD vdd 0 9",f"VDD vdd 0 {supply}")+core
    step=1/f/(4000 if group=="timers" else 600)
    stop=(20 if group=="timers" else 18)/f
    path,data=run(group,case,circuit,f"tran {step} {stop} 0 {step} uic",
                  "v(out) v(cap) i(VDD)",f".temp {temp}\n.options method=gear reltol=1e-4")
    if data[-1,0] < .99*stop:
        raise ValueError(f"Trace interrupted: {case}")
    meta=dict(model=model,target_hz=f,vcc_v=vcc,temp_c=temp,ra_ohm=ra,rb_ohm=rb,
              capacitance_f=cap,tmax_s=step,**features(data,stop/2))
    if group=="timers":
        renders(path,data,f,model)
        meta.update(audio=dict(rates_hz=[48000,96000],volts_per_fs=VOLTS_PER_FS,
                               channels=["out","cap"],repeat="steady cycle; DC removed"),
                    spectrum=dict(grid_hz=FS,window="Hann",start_s=stop/2))
    (path/"meta.json").write_text(json.dumps(meta,indent=2),encoding="utf-8")
    return meta

def amp_stage(name):
    lib,pinout=AMP[name]
    if name=="LM386":
        return f""".include "../../modeles-locaux/{lib}"
VP vp 0 9
{pinout}
Cout pin6out amp 250u
Rload amp 0 8
Rref1 g1 0 1G
Rref8 g8 0 1G
Cbyp byp 0 10u
"""
    return f""".include "../../modeles-locaux/{lib}"
VP vp 0 15
VN vn 0 -15
{pinout}
RF amp inv 19k
RG inv 0 1k
Rload amp 0 10k
"""

def sine_metrics(t,y,frequency,start,duration):
    grid=start+np.arange(round(FS*duration))/FS
    wave=np.interp(grid,t,y)
    ph=2*np.pi*frequency*(grid-start)
    harmonics=np.array([2*abs(np.mean(wave*np.exp(-1j*k*ph))) for k in range(1,11)])
    return dict(vpk_fund=float(harmonics[0]),thd_pct=float(100*np.linalg.norm(harmonics[1:])/harmonics[0]),
                dc_v=float(wave.mean()),min_v=float(wave.min()),max_v=float(wave.max()))

def amplifier(name):
    core=amp_stage(name)
    path,ac=run("amplis",name+"-ac","Vin inp 0 dc 0 ac 1\n"+core,
                "ac dec 100 10 1Meg","db(v(amp)) ph(v(amp))")
    csv_array(path/"reponse.csv",ac,"freq_hz,gain_db,phase_rad")
    gain=lambda f:float(np.interp(np.log(f),np.log(ac[:,0]),ac[:,1]))
    summaries=[]
    for level in (.05,.25,1.0):
        case=f"{name}-{level:g}V"
        path,data=run("amplis",case,f"Vin inp 0 sin(0 {level} 1000)\n"+core,
                      "tran 0.5u 120m 0 0.5u","v(inp) v(amp)")
        csv_array(path/"temporel.csv",data,"temps_s,entree_v,sortie_v")
        summaries.append(dict(model=name,input_vpk=level,gain_100hz_db=gain(100),
                              gain_1khz_db=gain(1000),gain_20khz_db=gain(20000),
                              **sine_metrics(data[:,0],data[:,2],1000,.1,.02)))
    circuit=BASE.format(ra=4700,rb=47000,cap=1/(math.log(2)*98700*440))+SW+core
    circuit+="Escale pre 0 out 0 0.01\nCin pre inp 1u\nRin inp 0 100k\n"
    path,data=run("associations",name,circuit,"tran 1u 130m 0 1u uic",
                  "v(out) v(inp) v(amp)",".options method=gear")
    csv_array(path/"temporel.csv",data,"temps_s,sortie_555_v,entree_ampli_v,sortie_ampli_v")
    t,_,_,y=data.T
    for rate in (48000,96000):
        grid=.04+np.arange(FS//12)/FS
        v=np.interp(grid,t,y)
        audio=signal.resample_poly(v-v.mean(),1,FS//rate,window=("kaiser",10))
        wavfile.write(path/f"ecoute-{rate}.wav",rate,np.rint(audio*(32767/VOLTS_PER_FS)).astype(np.int16))
    return summaries

def write_rows(name,rows):
    if rows:
        keys=list(dict.fromkeys(k for row in rows for k in row))
        with (OUT/name).open("w",newline="",encoding="utf-8") as file:
            writer=csv.DictWriter(file,fieldnames=keys)
            writer.writeheader()
            writer.writerows(rows)

def main():
    OUT.mkdir(exist_ok=True)
    failures=[]
    rows=[]
    for model in ("fonctionnel","bjt-tiers"):
        for f in FREQS:
            case=f"{model}-{f:g}"
            try:
                rows.append(timer(model,f,case))
            except Exception as exc:
                failures.append(dict(case=case,error=str(exc)))
            print(case,flush=True)
    write_rows("timers.csv",rows)
    rows=[]
    rng=np.random.default_rng(SEED)
    jobs=[]
    for model in ("fonctionnel","bjt-tiers"):
        for temp in (-40,-20,0,25,40,60,85,100,125):
            jobs.append((model,440,f"{model}-temp-{temp}","variations",9,temp))
        for supply in (5,6,9,12,15):
            jobs.append((model,440,f"{model}-vcc-{supply}","variations",supply))
    for tol in (1,5,10,20):
        for index, values in enumerate(rng.uniform(1-tol/100,1+tol/100,(32,3))):
            a,b,c=values
            jobs.append(("fonctionnel",440,f"mc-{tol}-{index:02}","variations",9,25,4700*a,47000*b,c))
    def variation(job):
        try:
            return dict(case=job[2],seed=SEED,**timer(*job))
        except Exception as exc:
            return dict(case=job[2],error=str(exc))
    with ThreadPoolExecutor(max_workers=4) as pool:
        for row in pool.map(variation,jobs):
            (failures if "error" in row else rows).append(row)
    write_rows("variations.csv",rows)
    rows=[]
    for name in AMP:
        try:
            rows.extend(amplifier(name))
        except Exception as exc:
            failures.append(dict(case=name,error=str(exc)))
        print(name,flush=True)
    write_rows("amplis.csv",rows)
    write_rows("echecs.csv",failures)
    print(f"{len(failures)} failures",flush=True)

if __name__=="__main__":
    main()
