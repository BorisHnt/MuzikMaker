from pathlib import Path
import csv,zipfile,json,math
root=Path(__file__).resolve().parent
r=root/"resultats"
p=r/"phase-transmission.csv"
rows=list(csv.DictReader(p.open(encoding="utf-8")))
old=r/"confrontation-dsp.csv"
checks=list(csv.DictReader(old.open(encoding="utf-8"))) if old.exists() else []
s=["# HAINEUX555 — Dossier de reprise pour ChatGPT","","## État de la campagne",
f"{sum(not x.get('erreur') for x in rows)}/{len(rows)} nouveaux cas exportés. Les anciennes archives sont conservées. Les WAV sont en 48 kHz, à échelle commune de 12 V crête par pleine échelle, avec retrait du continu.",
"","Le NE555 BJT utilisé est un modèle tiers non attribué à un fabricant. Le КР1006ВИ1 utilise une reconstruction fonctionnelle. Les variantes Signetics NE555/SE555, National LM555 et TI SA555/NA555 restent à identifier ou mesurer. Aucun écart par fabricant ne se déduit des résultats actuels.",
"","## Travaux à réutiliser",
"- Matrice cinq fréquences · 720 cas d’enveloppe, 40 contrôles par macromodèle et 27 essais d’effets.",
"- Couplages 555 et amplis · trois timers, deux étages, boucles CONT et relecture entre bancs.",
"- Rail et masse partagés · sag, découplage, limitation de courant et salve LM386.",
"- Ponts virtuels · CAP, DISCH, CONT, VCC, OUT et RESET.",
"- Validation numérique · surcharge et récupération, vérification TRIG/THRES et verrouillage.",
"","## Couverture des 27 phénomènes",
"| Statut | Phénomènes |","|---|---|",
"| Déjà simulés sur un banc identifié | Voltage sag, Current starvation, Supply coupling, Cross-feedback, Capacitive feedback, Capacitive coupling, Capacitor leakage, Threshold injection, Ground noise, Ground bounce, Component short, Diode clipping, Slew rate limiting, Saturation recovery |",
"| Nouveaux scénarios de principe | Dielectric absorption, Threshold drift, Discharge interference, Contact glitch, Floating input, Body contact, RF pickup, Mains hum 50/60, Flicker noise, Popcorn noise |",
"| Partiels | DC offset enregistré, balayage dédié à faire. Thermal noise via analyses .noise précédentes et bruit blanc injecté ici, sans assigner de niveau intrinsèque au timer. Crossover distortion à isoler dans un étage push-pull calibré. |",
"","Les cas absorption, entrée canal à haute impédance et contact corporel emploient des RC hypothétiques. La RF passe par une diode générique, ce qui explore un mécanisme de détection. Les sources 1/f et popcorn sont synthétiques, sans calibration de bruit de puce. Le cas combiné inclut absorption, faux contact et secteur. La dispersion de période décrit la fenêtre simulée, sans attribution à du jitter intrinsèque.",
"","## Circuit Lab",
"- **TEMPERATURE** agit sur la température ngspice du modèle BJT tiers, à −40 / 25 / 125 °C. Faute de grade identifié, les extrêmes restent expérimentaux.",
"- **AGING** à 0 / 50 / 100 % modifie R, C, ESR et fuite. Ces lois sont des scénarios, sans âge en années.",
"- **QUALITY** à 0 / 50 / 100 % ajoute des écarts de composants avec la seed 555, et change le découplage, l’impédance du rail et le ripple. À 100 %, aucune perturbation QUALITY n’est ajoutée.",
"- Les 27 combinaisons croisant les macros partagent les mêmes tirages sous-jacents. La localisation par composant, l’appairage des transistors, les effets de température sur l’ampli et les lois de vieillissement du bruit restent à implémenter.",
"","## Patch Bay et DSP",
"Priorité d’écoute : déclenchements manqués et redémarrage par pont ou contact, rétroaction sur CONT, puis interaction rail partagé. Conserver les états du condensateur, du rail et des comparateurs pour garder une cause électrique commune. Représenter les défauts intermittents par un interrupteur et une source d’événements reproductible. Les entrées +/− des AOP et leurs réseaux de contre-réaction restent à croiser avec les trois timers dans une simulation monolithique.",
"",
f"Le comparatif DSP existant comporte {len(checks)} lignes. Il compare le calcul de Thévenin au banc ngspice. Les nouvelles interactions RF, bruit et rail ne disposent pas encore d’une approximation DSP appariée et validée.",
"","## Nouveaux résultats",
"| Cas | Fréquence apparente | Duty (%) | RMS AC (V) |","|---|---:|---:|---:|"]
def fmt(x):return f"{float(x):.3f}" if x else "—"
for x in rows:
 if x.get("erreur"):s.append(f'| {x["cas"]} | échec | — | — |')
 else:s.append(f'| {x["cas"]} | {fmt(x.get("hz"))} | {fmt(x.get("duty_pct"))} | {fmt(x.get("rms_ac"))} |')
s+=["","Les traces contiennent OUT, CONDENSATEUR, CONT, VCC et courant source. Les spectres sont des FFT fenêtrées. Les seuils de détection fixes peuvent manquer des fronts quand l’amplitude chute. La THD est réservée aux essais périodiques adaptés de la campagne précédente.","","Pour rejouer les netlists, utiliser ngspice 47 avec le fichier ne555-tiers.lib dans campagne/modeles-locaux. Scripts et modèles tiers sont référencés dans les archives existantes."]
(root.parent/"HAINEUX555-dossier-ChatGPT.md").write_text("\n".join(s)+"\n",encoding="utf-8")
files=[p,root/"phase_transmission.py",root/"campagne.py",root/"couplages.py"]
if old.exists():files.append(old)
files+= [x for x in (r/"phase-transmission").rglob("*") if x.suffix in (".csv",".cir",".wav",".json",".log")]
archive=root.parent/"HAINEUX555-phase-transmission.zip"
with zipfile.ZipFile(archive,"w",compression=zipfile.ZIP_DEFLATED) as z:
 for x in files:z.write(x,x.relative_to(root.parent))
with zipfile.ZipFile(archive) as z:assert z.testzip() is None
print(len(rows),archive.stat().st_size)
