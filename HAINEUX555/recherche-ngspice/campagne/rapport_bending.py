from pathlib import Path
import csv
import json
import sys
import zipfile
import wave
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campagne as lab
import numpy as np

root=Path(__file__).resolve().parent
result=root/"resultats"/"circuit-bending"
families=["double-timer","inverseur","comparateur","commutateur","diodes","retard"]
rows=[]
pulse_rows=[]
for family in families:
    for m in sorted((result/family).glob("*/meta.json")):
        row=json.loads(m.read_text())
        row.update(case=m.parent.name,famille=family)
        rows.append(row)
        if family=="double-timer":
            t,a,b=np.loadtxt(m.parent/"trace.csv",delimiter=",",skiprows=1,usecols=(0,1,2)).T
            select=t>.02
            tr=t[select]
            ma=lab.edges(tr,a[select],4.3,True)
            up=lab.edges(tr,b[select],4.3,True)
            down=lab.edges(tr,b[select],4.3,False)
            widths=[]
            for e in up:
                idx=np.searchsorted(down,e)
                if idx<len(down):
                    widths.append((e,1e6*(down[idx]-e)))
            lab.csv_array(m.parent/"impulsions.csv",widths,"instant_s,largeur_us")
            ws=np.asarray(widths)
            pulse_rows.append(dict(case=m.parent.name,cycles_maitre=len(ma),fronts_bruts=len(up),
                                  impulsions_completes=len(ws),lt_10us=int(np.sum(ws[:,1]<10)) if len(ws) else 0,
                                  lt_50us=int(np.sum(ws[:,1]<50)) if len(ws) else 0,
                                  ge_50us=int(np.sum(ws[:,1]>=50)) if len(ws) else 0,
                                  mediane_us=float(np.median(ws[:,1])) if len(ws) else None))
lab.write_rows("circuit-bending-inventaire.csv",rows)
lab.write_rows("circuit-bending-largeurs.csv",pulse_rows)

def report():
    def fmt(x,n=2):
        return f"{x:.{n}f}".replace(".",",") if x is not None else "—"
    def select(data,**criteria):
        return next((r for r in data if all(r.get(k)==v for k,v in criteria.items())),None)
    def report_line(r):
        return f'| {r["case"]} | {fmt(r["rms_ac_v"],3)} | {fmt(r["peak_ac_v"],3)} | {r["dominant_hz"] or "—"} |'
    verified = len(list(result.rglob("*.wav")))
    s=["# HAINEUX555 — Circuit bending et détournements",
       "",
       f"**{len(rows)} variantes rendues, {verified} WAV.** Les cinq familles analogiques utilisent ngspice 47. Le retard à horloge variable est un prototype DSP inspiré du PT2399. Chaque résultat est référencé par le même nom dans les tableaux, les WAV, les traces et les PNG.",
       "",
       "## À écouter en premier",
       "",
       "- **Double КР1006ВИ1 → LM13700** · Comparer P0 et P1, puis M0.8 aux deux courants I50u et I500u. P0 est le contrôle de comparaison à TRIG prioritaire. P1 applique la règle THRES prioritaire de la reconstruction.",
       "- **Commutateur 137 Hz** · Comparer D50, D20 et Mix0.6. Réduire le duty fait changer les bandes latérales. Réinjecter une part de signal direct avec le mélange fait ressortir la porteuse.",
       "- **Diodes 1p/3n** · Comparer au 1p/1n. L’asymétrie du transfert rend le signal non antisymétrique, ce qui laisse apparaître des harmoniques paires. Le cas B0.35 explore le même effet par déplacement du seuil.",
       "- **Retard 210 ms, M36** · Comparer FB0.64 et FB0.8. La modulation du temps de lecture courbe les répétitions. La coupure du filtre change aussi entre ces deux cas, donc l’écart d’écoute combine les deux réglages.",
       "",
       "Les fichiers ecoute-48000.wav et ecoute-96000.wav utilisent 8 V crête par pleine échelle et retirent le continu. Le cas C33n à 500 µA utilise 12 V pleine échelle pour éviter la saturation du fichier WAV. Les données électriques sont conservées en volts. Les fichiers ecoute-appariee-48k.wav visent −18 dBFS RMS avec un plafond de 0,89 FS. Les traces électriques conservent les volts bruts et le continu. Les FFT affichent l’amplitude crête après fenêtre Hann sur les 160 dernières millisecondes. Leur grille est espacée de 6,25 Hz. Pour le retard, la fin de trace décrit la queue d’écho, pas tout le geste.",
       "",
       "## Double timer · impulsions",
       "",
       "| Cas | Cycles maître | Fronts bruts | Complètes <10 µs | Complètes ≥50 µs | Médiane (µs) |",
       "|---|---:|---:|---:|---:|---:|"]
    for r in pulse_rows:
        s.append(f'| {r["case"]} | {r["cycles_maitre"]} | {r["fronts_bruts"]} | {r["lt_10us"]} | {r["ge_50us"]} | {fmt(r["mediane_us"],1)} |')
    s += ["",
          "Les comptages démarrent à 20 ms. Ils utilisent un passage à 4,3 V et les impulsions complètes associent chaque front montant à sa première descente. Les impulsions intermédiaires de 10 à 50 µs sont dans le CSV. Le cas P1 peut réarmer très vite quand le déclenchement reste actif et que la décharge repasse sous THRES. Les impulsions brèves sont sensibles à la constante artificielle de la bascule et au pas du solveur. Les WAV et les fronts filtrés sont utiles pour l’exploration musicale. Le comportement électronique du composant réel reste à vérifier.",
          "",
          "Le maître astable pilote le déclenchement du second timer pendant la phase haute. Une modulation à 37 Hz de l’entrée de seuil du second timer déplace les instants de remise à zéro. L’étage LM13700 reçoit un signal couplé en alternatif. Les paramètres incluent la capacité du second timer, l’amplitude de modulation du seuil et le courant de commande de l’OTA.",
          "",
          "## Registre comparatif",
          "",
          "| Cas | RMS AC (V) | Crête AC (V) | Pics principaux (Hz, grille FFT) |",
          "|---|---:|---:|---|"]
    s.extend(report_line(r) for r in rows)
    s += ["",
          "## Provenance et limites",
          "",
          "- **КР1006ВИ1** · Reconstruction comportementale existante du projet. Les priorités, le compteur de fronts et les délais simulés ne constituent pas une mesure de silicium. Dossier de reconstruction",
          "- **LM13700** · Macromodèle National distribué par TI. Il simplifie la réponse en fréquence. Le courant de polarisation de diode est nul dans ce banc. [Source TI](https://www.ti.com/lit/zip/SNOM267)",
          "- **Inverseur CMOS** · Deux MOS génériques de niveau 1, avec une variante asymétrique. Le fichier PSpice TI du CD4069UB modélise la porte logique. La paire générique a été choisie pour explorer la région analogique. Ses seuils et sa mobilité sont des hypothèses. [CD4069UB](https://www.ti.com/product/CD4069UB) · [Note TI sur les portes non tamponnées](https://www.ti.com/lit/an/scha004/scha004.pdf)",
          "- **Comparateur** · Le sous-circuit TI LM2901/LM339 a fonctionné sur un test court, puis a échoué sur un pas de temps trop petit dans le montage avec contre-réaction. Les rendus comparent un équivalent comportemental à collecteur ouvert, avec transconductance lissée et constante de temps de 1 µs. La résistance de tirage de 10 kΩ et la capacité modifient le front haut. [Paquet TI](https://www.ti.com/lit/zip/SLCJ010C)",
          "- **Commutateur** · Équivalent CD4066B à RON fixe de 125 Ω et sans charge injectée. Les bandes observées proviennent du hachage du 440 Hz, de la largeur de commande et du mélange. [CD4066B](https://www.ti.com/product/CD4066B)",
          "- **Diodes** · Modèle de diode silicium générique. Les deux branches tête-bêche et le décalage de référence sont explicites dans la netlist.",
          "- **Retard** · Ligne DSP à lecture fractionnaire, passe-bas à un pôle et réinjection. Le PT2399 règle le retard par son horloge interne. Le prototype simule le changement de délai et le filtrage, sans prétendre reproduire le convertisseur, le bruit ou les défauts de la puce. [Princeton](https://www.princeton.com.tw/en-us/Products/Multi-Media-Audio/Echo-Processor/EP-PT2399)",
          "",
          "## Format des livrables",
          "",
          "L’archive Écoutes contient les trois WAV par variante, les scripts Python, les métadonnées et les tableaux globaux. Les trois archives de données contiennent les traces, spectres et bancs par famille. Les PNG individuels sont dans le dossier Images PNG.",
          "",
          "Pour rejouer les netlists, lancer ngspice 47 depuis leur répertoire. Les modèles TI restent externes aux archives. Préserver la structure et placer LM13700.MOD dans campagne/extension-sources/ota pour les essais avec OTA. Le comparateur comportemental est autonome. Les scripts utilisent NumPy, SciPy et Matplotlib."
          ]
    failures=[]
    f=root/"resultats"/"circuit-bending-echecs.csv"
    if f.exists():
        with f.open(encoding="utf-8") as file:
            failures=list(csv.DictReader(file))
    missing=[f for f in families if not any(r["famille"]==f for r in rows)]
    if missing:
        s+=["","### Essais incomplets","",", ".join(missing)]
        s.extend(f'- {r["case"]} · {" ".join(r["error"].split())[:230]}' for r in failures)
    (root.parent/"HAINEUX555-circuit-bending.md").write_text("\n".join(s)+"\n",encoding="utf-8")

def archive(suffix,files):
    path=root.parent/f"HAINEUX555-bending-{suffix}.zip"
    with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for p in sorted(set(files)):
            z.write(p,p.relative_to(root.parent))
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        assert not any(n.endswith(".png") for n in z.namelist())
    print(path.name,path.stat().st_size,flush=True)

if __name__=="__main__":
    report()
    wavs=list(result.rglob("*.wav"))
    assert len(wavs)==3*len(rows)
    for p in wavs:
        with wave.open(str(p),"rb") as a:
            assert a.getsampwidth()==2 and a.getframerate() in (48000,96000)
            assert a.getnframes()>0
    archive("ecoutes",wavs+list(result.rglob("meta.json"))
            +list((root/"resultats").glob("circuit-bending*.csv"))
            +[root/f for f in ("campagne.py","kr1006vi1.py","circuit_bending.py","circuit_bending_diodes.py","circuit_bending_reprise.py")])
    for name,group in [("timers",("double-timer",)),("analogique",("inverseur","comparateur","diodes")),
                       ("hachage-et-retard",("commutateur","retard"))]:
        archive(name,[p for f in group for p in (result/f).rglob("*")
                 if p.is_file() and (p.suffix in (".csv",".cir") or p.name==".spiceinit") and (p.parent/"meta.json").exists()])
    print(f"{len(rows)} variants, {len(wavs)} WAV",flush=True)
