import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from campagne import *

def supply_case(name, drive, control="", cap_extra="", end=.15, source_res="1m"):
    f=440
    core=BASE.format(ra=4700,rb=47000,cap=1/(math.log(2)*98700*f))+BJT
    core=core.replace("VDD vdd 0 9",f"VDD rail 0 {drive}\nRS rail vdd {source_res}")
    if cap_extra:
        core=core.replace("CT cap 0", "CT cp 0")+cap_extra
    path,data=run("perturbations",name,core+control,f"tran 0.8u {end} 0 0.8u uic",
                  "v(out) v(cap) i(VDD) v(vdd)",".options method=gear reltol=1e-4")
    t,y,c,i,v=data.T
    if t[-1]<end*.999:
        raise ValueError("Incomplete transient")
    csv_array(path/"temporel.csv",np.column_stack((t,y,c,-i,v)),
              "temps_s,sortie_v,condensateur_v,courant_a,rail_v")
    up=edges(t,y,3.8,True)
    down=edges(t,y,3.8,False)
    rows=[]
    for a,b in zip(up[:-1],up[1:]):
        if a<.01:
            continue
        falling=down[(down>a)&(down<b)]
        if len(falling)==1:
            rows.append((a,1/(b-a),100*(falling[0]-a)/(b-a)))
    if not rows:
        raise ValueError("No complete cycles")
    cycles=np.array(rows)
    csv_array(path/"cycles.csv",cycles,"temps_s,freq_hz,duty_pct")
    steady=cycles[(cycles[:,0]>.025)&(cycles[:,0]<.07)]
    if not len(steady):
        steady=cycles
    return dict(case=name,frequency_min_hz=float(steady[:,1].min()),
                frequency_max_hz=float(steady[:,1].max()),duty_min_pct=float(steady[:,2].min()),
                duty_max_pct=float(steady[:,2].max()),vcc_min_v=float(v.min()),vcc_max_v=float(v.max()),
                cycle_count=len(cycles),longest_cycle_ms=float(1000/cycles[:,1].min()))

def main():
    stable="PWL(0 0 5u 9)"
    rows=[]
    failures=[]
    cases=[
        ("reference",stable),
        ("chute-9-5v","PWL(0 0 5u 9 70m 9 70.1m 5 80m 5 80.1m 9)"),
        ("extinction","PWL(0 0 5u 9 70m 9 74m 0)"),
        ("cv-fm-pwm",stable,"VMOD modulation 0 sin(6 .45 5)\nRMOD modulation cv 330\n"),
        ("esr-et-fuite",stable,"","RESR cap cp 22\nRLEAK cap 0 470k\n"),
        ("impedance-47R",stable,"","",.15,"47"),
        ("impedance-47R-decap",stable,"Cdec vdd 0 100u\n","",.15,"47"),
        ("impulsion-couplee",stable,
         "VI inj 0 pulse(0 5 42m 1u 1u 6u 20m)\nCcouple inj cap 220p\n"),
    ]
    cases += [(f"ripple-{f}Hz",f"SIN(9 0.4 {f})") for f in (50,60,100,120)]
    rng=np.random.default_rng(SEED)
    values=np.clip(rng.normal(0,.1,1501),-.4,.4)+9
    pairs=" ".join(f"{n/10000:g} {v:.6f}" for n,v in enumerate(values))
    cases.append(("bruit-alim-pwl",f"PWL({pairs})"))
    for args in cases:
        try:
            rows.append(supply_case(*args))
        except Exception as exc:
            failures.append(dict(case=args[0],error=str(exc)))
        print(args[0],flush=True)
    write_rows("perturbations.csv",rows)
    write_rows("perturbations-echecs.csv",failures)

if __name__=="__main__":
    main()
