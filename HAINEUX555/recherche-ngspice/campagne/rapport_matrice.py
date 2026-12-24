from pathlib import Path
import csv
import math
import sys
import zipfile
import wave
sys.path.insert(0,str(Path(__file__).resolve().parent))
import matrice_cinq as matrix
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

root=Path(__file__).resolve().parent
result=root/"resultats"
bank=result/"matrice-cinq"/"banque"
effect=result/"effets-440"

def read(name):
    p=result/name
    if not p.exists():
        return []
    with p.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))

def write(path,rows):
    keys=list(dict.fromkeys(k for r in rows for k in r))
    if not keys:
        return
    with path.open("w",encoding="utf-8",newline="") as file:
        w=csv.DictWriter(file,fieldnames=keys)
        w.writeheader()
        w.writerows(rows)

def fmt(x,n=2):
    return f"{float(x):.{n}f}".replace(".",",")

rows=read("matrice-cinq-mesures.csv")+read("matrice-sinus-mesures.csv")
controls=read("matrice-controles-mesures.csv")
effects=read("effets-440-mesures.csv")
fail=[]
for name in ("matrice-cinq","matrice-sinus","matrice-controles","effets-440"):
    fail.extend(dict(campagne=name,**r) for r in read(name+"-echecs.csv"))
lookup={(int(r["frequence_cible_hz"]),r["source"],r["niveau"],r["ampli"]):r for r in rows}
assert lookup and effects
for (f,source,level) in {(key[0],key[1],key[2]) for key in lookup}:
    p=bank/f"{f}Hz-{source}-{level}"/"trace-96k.csv"
    traces=np.loadtxt(p,delimiter=",",skiprows=1)
    asr=lookup.get((f,source,level,next(iter(matrix.AMP))))
    end=traces[-1,0]
    start=end-8/float(asr["f_src"])
    window=traces[traces[:,0]>=start]
    for i,amp in enumerate(matrix.AMP):
        r=lookup.get((f,source,level,amp))
        if r:
            r["gain_rms_db"]=20*np.log10(np.std(window[:,i+2])/max(np.std(window[:,1]),1e-15))
plan=[]
for f in matrix.FREQS:
    for s in (*matrix.SOURCES,"sinus-ideal"):
        for l in matrix.LEVELS:
            for a in matrix.AMP:
                key=(f,s,l,a)
                row=lookup.get(key)
                plan.append(dict(frequence_hz=f,source=s,niveau=l,ampli=a,
                                 statut="simule" if row else "sans resultat",
                                 ecoute=f"banque/{f}Hz-{s}-{l}/{a}.wav" if row else ""))
for r in plan:
    if r["statut"]=="simule":
        assert ((result/"matrice-cinq")/r["ecoute"]).exists()
write(result/"matrice-plan.csv",plan)
write(result/"matrice-mesures-completes.csv",rows)
write(result/"matrice-incidents.csv",fail)

fig,ax=plt.subplots(figsize=(11,6))
names=list(matrix.AMP)
grid=[]
for a in names:
    values=[]
    for f in matrix.FREQS:
        low=lookup.get((f,"sinus-ideal","clair",a))
        high=lookup.get((f,"sinus-ideal","pousse",a))
        if not low or not high:
            values.append(np.nan)
            continue
        change=float(high["rms_ac_v"])/float(low["rms_ac_v"])/(matrix.LEVELS["pousse"]/matrix.LEVELS["clair"])
        values.append(20*np.log10(change))
    grid.append(values)
heat=ax.imshow(grid,cmap="magma",vmin=-22,vmax=0,aspect="auto")
ax.set_xticks(range(len(matrix.FREQS)),labels=[f"{f:,}".replace(","," ") for f in matrix.FREQS])
ax.set_yticks(range(len(names)),labels=names)
ax.set_xlabel("Fréquence du sinus de référence [Hz]")
ax.set_title("Variation de gain RMS quand le niveau d’entrée augmente")
for i,row in enumerate(grid):
    for j,value in enumerate(row):
        if np.isfinite(value):
            ax.text(j,i,fmt(value,1),ha="center",va="center",color="white" if value<-8 else "black")
fig.colorbar(heat,ax=ax,label="Variation de gain [dB]")
fig.tight_layout()
pic=result/"matrice-cinq"/"matrice-cinq-compression.png"
fig.savefig(pic,dpi=150)
plt.close(fig)

sources=["fonctionnel","bjt-tiers","KR1006VI1","deux-555","trois-555","sinus-ideal"]
s=[
    "# HAINEUX555 — Matrice aux cinq fréquences",
    "",
    f"**{len(rows)} combinaisons par enveloppes SPICE**, **{len(controls)} contrôles avec macromodèle spécifique** et **{len(effects)} rendus de circuits expérimentaux à 440 Hz**. Le plan CSV liste chaque cellule prévue, son statut et le chemin de son écoute.",
    "",
    "## Liste des bancs",
    "",
    "| Paramètre | Valeurs |",
    "|---|---|",
    "| Fréquences cibles | 55, 440, 1 760, 7 040 et 14 080 Hz |",
    "| Sources | 555 fonctionnel, NE555 BJT tiers, КР1006ВИ1 reconstruit, rejeu deux 555, rejeu trois 555 et sinus exact |",
    "| Niveaux | Clair 40 mV crête de consigne, poussé 550 mV crête. Les créneaux sont centrés en moyenne et leur excursion totale vaut deux fois la consigne. |",
    "| Amplis de la banque | LM741, TL072, NJM4558, К140УД7, BA4558, NJM2068, NJM4580, FDOA-01, TP2261, SC1403-0, LM386, К174УН7 |",
    "| Contrôles | Le créneau fonctionnel et les deux niveaux passent aussi dans les sous-circuits spécifiques LM741, TL072, NJM4558 et LM386. |",
    "",
    "Le point de départ pour les trois timers seuls est leur fréquence réelle et leur rapport cyclique déjà mesurés dans ngspice. Les créneaux reconstruits ont des fronts fixés à 250 ns. Les deux sources couplées rejouent un extrait du mélange simulé à cible 440 Hz, transposé dans le temps. Le redémarrage de cet extrait peut introduire des ruptures. Ces cas mesurent la réaction des amplis à une texture de couplage transposée. Ils laissent ouverte la stabilité d’un circuit de timers recâblé et réaccordé à chacune des cinq fréquences.",
    "",
    "Le sinus exact fournit un contrôle sans harmoniques d’entrée. Pour les sources rectangulaires et couplées, les niveaux autour de H2, H3 et H5 incluent les harmoniques présentes à l’entrée. Ils ne constituent pas une mesure de THD d’ampli. Les prêts à écouter utilisent la même échelle de 16 V crête par pleine échelle, avec retrait du continu. La fenêtre FFT couvre huit périodes nominales de la source et utilise une fenêtre de Hann. Les traces de la banque sont sur grille 96 kHz et les netlists permettent de retrouver les points adaptatifs. Les trois cas de couplage repris à 14 080 Hz utilisent un transitoire de 28 ms après dépassement du délai de calcul sur la trace longue. Leurs WAV répètent un segment pour atteindre 120 ms. Le gain RMS de la banque est recalculé sur la grille temporelle commune de 96 kHz.",
    "",
    "Les douze enveloppes SPICE partagent un gain nominal de 20. Pour les AOP, elles limitent la réponse et la pente avec un pôle dominant et une borne d’excursion. Les étages LM386 et К174УН7 utilisent un modèle simplifié de limitation et un condensateur de liaison, sous 8 Ω et 4 Ω respectivement. Le FDOA-01 utilise un scénario hypothétique lent, et le SC1403-0 une excursion hypothétique de ±1 V. Cette banque sert à cribler des effets possibles. Aucun rang de fabricant ou signature sonore de silicium ne peut en être déduit. Les macromodèles spécifiques du contrôle conservent leurs propres limites et ne ventilent pas les différences liées à tous les lots.",
    "",
    "## Lecture du balayage",
    "",
    "Le graphique indique la variation de gain RMS entre les deux niveaux sur le sinus exact. Un chiffre négatif indique que la sortie augmente moins que ce qui est demandé.",
    "",
    "| Ampli | 55 Hz | 440 Hz | 1 760 Hz | 7 040 Hz | 14 080 Hz |",
    "|---|---:|---:|---:|---:|---:|",
]
for i,a in enumerate(names):
    s.append("| "+a+" | "+" | ".join(fmt(v,1) if np.isfinite(v) else "—" for v in grid[i])+" |")
s += ["","### Couverture par fréquence","","| Cible (Hz) | Banque | Contrôles spécifiques |",
      "|---:|---:|---:|"]
for f in matrix.FREQS:
    r=[a for a in rows if int(a["frequence_cible_hz"])==f]
    c=[a for a in controls if int(a["frequence_cible_hz"])==f]
    s.append(f"| {f} | {len(r)}/144 | {len(c)}/8 |")
s += [
    "",
    "## Effets avec entrée sinusoïdale à 440 Hz",
    "",
    "- **AD633** · Trois offsets de la modulante à 125 Hz. Comparer les bandes à 315 et 565 Hz et la réintroduction de la porteuse.",
    "- **CD4069UB** · Trois résistances de contre-réaction avec paire MOS générique, pour comparer l’évolution du fuzz.",
    "- **CD40106B** · Trois polarisations avec modèle de Schmitt à seuils hypothétiques. Observer les passages de seuil et la disparition des impulsions.",
    "- **LM339** · Trois seuils d’un équivalent à collecteur ouvert.",
    "- **CD4066B** · Trois rapports cycliques de commutation à 137 Hz avec résistance passante fixe.",
    "- **Diodes silicium** · Une diode dans une branche et une, deux ou trois dans l’autre.",
    "- **LM13700** · Trois couples courant de commande et polarisation des diodes du macromodèle National.",
    "- **LM3900** · Trois amplitudes dans la reconstruction Norton.",
    "- **PT2399** · Trois configurations d’un délai DSP inspiré de la puce avec des salves de sinus à 440 Hz. Le convertisseur et le bruit du PT2399 ne sont pas modélisés.",
    "",
    "Chaque essai d’effet exporte un WAV à échelle commune à 48 et 96 kHz et un WAV à niveau apparié. Les cas emploient des amplitudes d’entrée adaptées à leur topologie et conservent les volts bruts dans les traces.",
    "",
    "## Combinaisons encore ouvertes",
    "",
    "- **Oscillateurs physiques** · Identifier des modèles ou relever les puces Signetics NE555/SE555, National LM555 et TI SA555/NA555. Comparer les six références du cahier des charges et les variantes soviétiques supplémentaires sur un même montage.",
    "- **Signaux d’oscillateur** · Refaire les mêmes cellules avec la tension du condensateur, son mélange avec OUT, plusieurs rapports cycliques, RESET et CONT modulés, puis recâbler électriquement les couples et triplets à chaque fréquence.",
    "- **Amplification** · Ajouter des tests en charge adaptée à la fiche, égaliser le niveau de sortie, croiser deux amplis dans les deux ordres, puis comparer les seuils en fonction de la température et de l’alimentation. Refaire le lot avec des modèles validés quand ils existent.",
    "- **Effets** · Ajouter profondeur et fréquence de commande, niveau de mix, feedback et temps de récupération. Les tester avec le sinus témoin puis avec le condensateur du 555, le créneau et un signal réel.",
    "",
    "Les PNG sont disponibles individuellement dans Drive. Les références de modèles existants figurent dans le dossier HAINEUX555.",
]
if fail:
    s.extend(["","## Incidents documentés",""])
    for r in fail:
        err=" ".join(r["erreur"].split())
        s.append(f'- {r["campagne"]} · {r["cas"]} · {err[:240]}')
(root.parent/"HAINEUX555-matrice-cinq.md").write_text("\n".join(s)+"\n",encoding="utf-8")

def archive(label,files):
    path=root.parent/f"HAINEUX555-matrice-{label}.zip"
    with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for p in set(files):
            if p.exists():
                z.write(p,p.relative_to(root.parent))
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        assert not any(n.endswith(".png") for n in z.namelist())
    print(path.name,path.stat().st_size,flush=True)

tables=list(result.glob("matrice-*.csv"))+list(result.glob("effets-440-*.csv"))
bank_wavs=[(result/"matrice-cinq")/r["ecoute"] for r in plan if r["statut"]=="simule"]
control_cases={r["cas"] for r in controls}
control_wavs=[result/"matrice-cinq"/"controle"/name/"controle.wav" for name in control_cases]
effect_cases={r["case"] for r in effects}
effect_wavs=[p for name in effect_cases for p in (effect/name).glob("*.wav")]
for p in bank_wavs+control_wavs+effect_wavs:
    with wave.open(str(p),"rb") as w:
        assert w.getframerate() in (48000,96000) and w.getsampwidth()==2 and w.getnframes()>0
archive("ecoutes",bank_wavs+control_wavs+effect_wavs+tables)
archive("banque",list(bank.rglob("*.cir"))+list(bank.rglob("*.csv"))+tables+
        [root/f for f in ("matrice_cinq.py","matrice_sinus.py","matrice_reprise.py","campagne.py")])
archive("controles", [p for name in control_cases for p in (result/"matrice-cinq"/"controle"/name).glob("*")
                     if p.suffix in (".csv",".cir")]+tables+
        [root/f for f in ("matrice_controles.py","couplages.py","circuit_bending.py","campagne.py")])
archive("effets-440",[p for name in effect_cases for p in (effect/name).glob("*")
                         if p.suffix in (".csv",".cir",".json")]+tables+
        [root/f for f in ("effets_440.py","amplis_experimentaux.py","circuit_bending.py","campagne.py")])
print(f"{len(rows)} matrix {len(controls)} controls {len(effects)} effects {len(bank_wavs+control_wavs+effect_wavs)} WAV",flush=True)
