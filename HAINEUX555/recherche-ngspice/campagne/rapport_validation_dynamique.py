from pathlib import Path
import csv
import zipfile
import wave
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

root=Path(__file__).resolve().parent
result=root/"resultats"
dest=root.parent
def read(name):
    with (result/(name+".csv")).open(encoding="utf-8") as f: return list(csv.DictReader(f))

patch=read("patchbay-monolithique")
verify=read("patchbay-monolithique-verification")
dsp=read("dsp-cont-dynamique")
roots=read("dsp-cont-racine")
holdout=read("dsp-holdout-bjt")
push=read("crossover-pushpull")
assert len(patch)==22 and all(not x.get("erreur") for x in patch)
assert len(verify)==18 and len(dsp)==36 and len(roots)==24
assert len(push)==32 and all(not x.get("erreur") for x in push)
pn={r["cas"]:r for r in patch}
details=result/"validation-dynamique-images"
details.mkdir(exist_ok=True)
def fmt(x,n=2):
    return f"{float(x):.{n}f}".replace(".",",") if x not in ("",None) else "—"
def pick(rows,**want):
    return next(x for x in rows if all(x[k]==v for k,v in want.items()))

fig,ax=plt.subplots(3,1,figsize=(10,8),sharex=True)
for pane,n in zip(ax,("temoin","AOP-2-vers-C-CONT","boucle-A-B-C-amplis")):
    p=result/"patchbay-monolithique"/n/"trace.csv"
    t,oc,y=np.loadtxt(p,delimiter=",",skiprows=1,usecols=(0,3,5)).T
    m=(t>=.075)&(t<=.112)
    pane.plot(t[m]*1000,oc[m],label="Timer C",lw=1)
    pane.plot(t[m]*1000,y[m],label="Sortie ampli",lw=.8,alpha=.85)
    pane.set_title(n,loc="left");pane.grid(alpha=.22);pane.set_ylabel("Tension [V]")
ax[0].legend()
ax[-1].set_xlabel("Temps [ms]")
fig.tight_layout()
fig.savefig(details/"patchbay-boucles-555.png",dpi=145)
plt.close(fig)

fig,ax=plt.subplots(figsize=(11,6))
cases=list(dict.fromkeys(r["cas"] for r in dsp))
for label,values in (
  ("Fronts arrondis, 192 kHz",[pick(dsp,cas=k,fs="192000",fractionnaire="False")["erreur_hz"] for k in cases]),
  ("Interpolés, 192 kHz",[pick(dsp,cas=k,fs="192000",fractionnaire="True")["erreur_hz"] for k in cases]),
  ("Racine numérique, 192 kHz",[pick(roots,cas=k,fs="192000")["erreur_hz"] for k in cases])):
    ax.semilogy(range(len(cases)),[max(1e-6,abs(float(v))) for v in values],marker="o",label=label)
ax.set_xticks(range(len(cases)),labels=cases,rotation=35,ha="right")
ax.set_ylabel("Écart absolu de fréquence moyenne [Hz]")
ax.set_title("Comparaison des méthodes DSP au banc ngspice")
ax.legend();ax.grid(alpha=.24)
fig.tight_layout()
fig.savefig(details/"dsp-cont-erreurs.png",dpi=150)
plt.close(fig)

fig,ax=plt.subplots(1,2,figsize=(10,4.5),sharey=True)
for pane,load in zip(ax,("100","2000")):
    for amp in ("0.1","0.4","1","4"):
        rr=[v for v in push if v["charge_ohm"]==load and v["entree_vcrete"]==amp and v["thd_pct"]]
        pane.semilogy([float(v["bias_v"]) for v in rr],[float(v["thd_pct"]) for v in rr],
                      marker="o",label=amp+" V crête entrée")
    pane.set_xlabel("Polarisation par base [V]")
    pane.set_title(f"Charge {load} Ω");pane.grid(alpha=.24);pane.legend(fontsize=8)
ax[0].set_ylabel("THD H2–H10 [%]")
fig.tight_layout()
fig.savefig(details/"crossover-polarisation.png",dpi=145)
plt.close(fig)

worst=max(abs(float(x["erreur_hz"])) for x in roots)
hold=max(holdout,key=lambda x:abs(float(x["erreur_cents"])))
s=[
"# HAINEUX555 — Patch Bay monolithique et validation DSP",
"",
"**22 variantes monolithiques**, **3 reprises au pas fin**, **12 cas astables pour la comparaison DSP**, **9 points BJT hors calage** et **32 essais de crossover**. Ce sont des résultats de modèles sous ngspice 47 et d’approximations DSP comparées au solveur.",
"",
"## 1. Trois timers, deux amplis, une seule simulation",
"",
"Le réseau contient trois reconstructions comportementales dérivées du КР1006ВИ1, deux étages d’amplification paramétriques et un rail avec impédance série et découplage. L’étage 1 offre une entrée non-inversante, une entrée inversante et une contre-réaction. L’étage 2 modélise une zone morte et une limite de sortie. Son appel de courant est un proxy dépendant de l’amplitude. Les étages ne reproduisent pas les limites d’un ampli commercial déterminé. Aucune source individuelle n’est rejouée entre les étages.",
"",
"A vise 440 Hz, B 448 Hz et C 55 Hz. Les patchs utilisent CONT, TRIG, THRES, RESET, DISCH, VCC, le retour de masse, les deux entrées de l’ampli et sa contre-réaction. La variante dite directe utilise une liaison de 10 Ω. Les fréquences du tableau sont des cadences de fronts à 4 V après 70 ms. Elles peuvent représenter des trains irréguliers. La proximité des fréquences ne certifie pas, à elle seule, une relation de phase fixe.",
"",
"| Cas | A (Hz) | B (Hz) | C (Hz) | Rail min (V) | Sortie AC RMS (V) |",
"|---|---:|---:|---:|---:|---:|",
]
for r in patch:
    s.append("| "+" | ".join([r["cas"]]+[fmt(r[k],3) for k in ("A_hz_apparents","B_hz_apparents","C_hz_apparents","rail_min_v","rms_ac_v")])+" |")
s+=["",
"### Vérification numérique et choix de patch",
"",
"Le retour OUT de l’ampli 2 → CONT de C fait passer C de 54,89 à 127,00 Hz au pas maximal de 2 µs. Au pas maximal de 0,5 µs, on observe 54,87 et 126,87 Hz. Les comptages de C restent respectivement 6 et 14 aux seuils 3, 4 et 5 V sur la fenêtre analysée. Dans la boucle A–B–C–amplis, le couple A/B ralentit vers 354,36 Hz au pas fin tandis que C passe à 118,12 Hz. Ces mesures rendent les deux patchs intéressants à écouter, avec une dépendance résiduelle au modèle.",
"",
"Les essais RESET, DISCH et VCC de faible couplage changent peu le régime dans ce montage. Ils servent de témoins. Le rail mou et le retour de masse ont des bancs séparés. Les PP et fréquences de traces demeurent des résultats électriques, et la comparaison d’écoute est accompagnée d’une version à niveau apparié.",
"",
"## 2. Modèle DSP d’oscillateur avec CONT dynamique",
"",
"Le solvant numérique suit la tension du condensateur. Il utilise un RC exponentiel par état, une résistance de décharge de 10 Ω et les seuils CONT et CONT/2. Les deux états ont les mêmes paramètres que la référence fonctionnelle. Les cas testent trois fréquences et quatre trajectoires CONT, jusqu’à 1,2 V crête. Les cas modulés ne servent pas à ajuster les coefficients.",
"",
"Trois variantes sont confrontées aux traces ngspice : basculement au prochain échantillon, interpolation linéaire du franchissement et localisation de la racine dans le pas. La recherche de racine en 16 itérations est une référence de validation hors ligne. Son coût temps réel et son anti-aliasing dans le VST restent à mesurer. Les WAV de comparaison placent ngspice à gauche et le modèle à droite.",
"",
"| Cas à 7040 Hz sans modulation | Écart de fréquence (Hz) | P95 erreur de front (µs) |",
"|---|---:|---:|",
]
for mode,x in [
    ("Arrondi à 192 kHz",pick(dsp,cas="7040Hz-mod0V-ratio0",fs="192000",fractionnaire="False")),
    ("Interpolation à 192 kHz",pick(dsp,cas="7040Hz-mod0V-ratio0",fs="192000",fractionnaire="True")),
    ("Racine à 192 kHz",pick(roots,cas="7040Hz-mod0V-ratio0",fs="192000"))]:
    s.append(f'| {mode} | {fmt(x["erreur_hz"],3)} | {fmt(x.get("p95_us",x.get("p95_front_us")),3)} |')
s+=["",f"La résolution par racine donne un écart absolu de fréquence moyenne d’au plus {fmt(worst,3)} Hz sur les fenêtres comparées. Les fronts arrondis et interpolés sont extraits du signal échantillonné. Les fronts résolus sont issus des instants d’événement. Les fenêtres P95 écartent les bords pour la variante à racine. Les fréquences proches ne garantissent pas des spectres ou fronts identiques.",
"",
f"Pour le modèle BJT tiers, un simple facteur de fréquence calé à 440 Hz et testé sans recalage sur neuf cibles laisse jusqu’à {fmt(abs(float(hold['erreur_cents'])),2)} cents d’erreur à {fmt(hold['hz_cible'],0)} Hz. Il faut une dépendance au régime ou à la fréquence pour transférer ce modèle. Ce contrôle n’utilise aucune mesure de puce physique.",
"",
"## 3. Crossover sur transistors complémentaires",
"",
"Deux émetteurs suiveurs génériques NPN/PNP sous ±9 V, avec une résistance d’émetteur de 0,33 Ω par branche. Balayage à 440 Hz sur quatre polarisations, quatre niveaux et deux charges. THD H2–H10 sur huit périodes. Les points sous 1 mV de fondamentale n’ont pas de THD calculée. Les modèles génériques, la polarisation par base et les charges font partie de la définition du test.",
"",
"| Polarisation par base | Fondamentale (V crête) | THD (%) | Courant repos rail + (mA) |",
"|---:|---:|---:|---:|",
]
for x in push:
    if x["entree_vcrete"]=="1" and x["charge_ohm"]=="100":
        s.append("| "+" | ".join(fmt(x[k],4) for k in ("bias_v","fondamentale_vcrete","thd_pct","courant_repos_positif_ma"))+" |")
s+=["",
"Pour le VST, un réglage de polarisation peut ouvrir ou refermer la distorsion au passage par zéro. Comparer les traces à niveau apparié est nécessaire pour dissocier le changement de timbre de la hausse de niveau. Les WAV du banc crossover sont à échelle commune.",
"",
"## Livrables",
"",
"Trois archives rassemblent les netlists, CSV, scripts et résultats par campagne. L’archive Écoutes rassemble les WAV et les CSV de repérage. Les PNG individuels sont dans Images PNG. Les netlists de ces trois bancs sont autonomes. La validation hors calage BJT réutilise les traces de la campagne précédente.",
]
# keep wording consistent with the physical circuit
s=[x.replace("Le solvant numérique","Le modèle numérique").replace("Les PP et fréquences","Les amplitudes et fréquences") for x in s]
(dest/"HAINEUX555-validation-dynamique.md").write_text("\n".join(s)+"\n",encoding="utf-8")
def archive(short,files):
    path=dest/f"HAINEUX555-dynamique-{short}.zip"
    with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for p in sorted(set(files)):z.write(p,p.relative_to(dest))
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        assert all(not n.endswith(".png") for n in z.namelist())
    print(path.name,path.stat().st_size,flush=True)
shared=[root/"campagne.py"]
groups=[
    ("patchbay",["patchbay-monolithique","patchbay-monolithique-verification"],
     ["patchbay-monolithique","patchbay-monolithique-verification"],["patchbay_monolithique","patchbay_verification","kr1006vi1"]),
    ("dsp",["dsp-cont-dynamique"],["dsp-cont-dynamique","dsp-cont-racine","dsp-holdout-bjt"],
     ["dsp_cont_dynamique","dsp_cont_racine","couplages_fonctionnels","couplages","circuit_bending"]),
    ("crossover",["crossover-pushpull"],["crossover-pushpull"],["crossover_pushpull"]),
]
wavfiles=[]
tables=[]
# Store the same numeric data with the listenable files for easy A/B navigation.
for label,dirs,csvs,scripts in groups:
    contents=[p for d in dirs for p in (result/d).rglob("*") if p.is_file()]
    wavfiles.extend(p for p in contents if p.suffix==".wav")
    registries=[result/(n+".csv") for n in csvs]
    tables.extend(registries)
    archive(label,[p for p in contents if p.suffix in (".csv",".cir",".json")]+registries+
            shared+[root/(n+".py") for n in scripts])
assert len(wavfiles)==100
for p in wavfiles:
    with wave.open(str(p),"rb") as a:
        assert a.getframerate()==48000 and a.getsampwidth()==2 and a.getnframes()>0
archive("ecoutes",wavfiles+tables)
print(f"{len(wavfiles)} fichiers WAV vérifiés")
