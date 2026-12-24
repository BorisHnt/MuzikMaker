from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import circuit_bending as cb
import campagne as lab

def main():
    rows=[]
    for forward,reverse,bias in ((1,1,0),(1,3,0),(3,1,0),(1,1,.35)):
        name=f"Diodes-{forward}p-{reverse}n-B{bias:g}"
        plus="".join(f"DP{i} {'out' if i==0 else f'p{i}'} {'ref' if i+1==forward else f'p{i+1}'} Dclip\n"
                     for i in range(forward))
        minus="".join(f"DM{i} {'ref' if i==0 else f'm{i}'} {'out' if i+1==reverse else f'm{i+1}'} Dclip\n"
                      for i in range(reverse))
        core=f"""* Passive clipping with generic silicon diodes.
VI in 0 SIN(0 2 440)
VB ref 0 {bias}
RS in out 4.7k
RL out 0 100k
.model Dclip D(Is=3n N=1.7 Rs=.6 Cjo=3p)
"""+plus+minus
        p,d=cb.spice("diodes",name,core,"v(in) v(out)","temps_s,entree_v,sortie_v")
        t,x,y=d.T
        m=lab.sine_metrics(t,y,440,.30,.05)
        rows.append(dict(case=name,family="diodes",**cb.render(p,t,x,y,dict(
            diodes_plus=forward,diodes_moins=reverse,bias_v=bias,vmin=m["min_v"],vmax=m["max_v"],
            thd_pct=m["thd_pct"]))))
    lab.write_rows("circuit-bending-diodes.csv",rows)
    for row in rows:
        print(row["case"],row["thd_pct"],flush=True)
if __name__=="__main__":
    main()

