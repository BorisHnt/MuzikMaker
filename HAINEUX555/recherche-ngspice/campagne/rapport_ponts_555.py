from pathlib import Path
import csv,zipfile
root=Path(__file__).resolve().parent
r=root/"resultats"
p=r/"ponts-555.csv"
rows=list(csv.DictReader(p.open(encoding="utf-8")))
s=["# HAINEUX555 — Ponts résistifs virtuels","",
"Six paires de nœuds, trois résistances (100 Ω, 1 kΩ, 10 kΩ). Le pont ferme de 20 à 36 ms. Le timer est la reconstruction comportementale du КР1006ВИ1 à 9 V, avec une cible de 440 Hz. RESET a un pull-up de 10 kΩ. Les WAV sont à gain commun.",
"","| Cas | Fronts pendant (14 ms) | Fréquence pendant | Premier front après ouverture (ms) | Pic pont (mA) |","|---|---:|---:|---:|---:|"]
def fmt(x):
 return f"{float(x):.3f}" if x else "—"
for x in rows:
 if x.get("erreur"):s.append(f'| {x["cas"]} | échec | — | — | — |')
 else:s.append(f'| {x["cas"]} | {x["fronts_pendant"]} | {fmt(x["hz_pendant"])} | {fmt(x["premier_front_apres_ms"])} | {fmt(x["pointe_pont_ma"])} |')
s+=["","La fréquence exige au moins deux fronts à 4,3 V. Un pin maintenu haut, bas ou sous le seuil peut donc donner zéro front. Le courant de pont est une estimation du macromodèle. La sortie comportementale ne simule ni protection ni courant de court-circuit réel.",
"","Dans le Patch Bay, représenter le pont comme une liaison bidirectionnelle avec résistance, état momentané ou maintenu et durée. Commencer par les nœuds CAP, CONT, DISCH, OUT, RESET et la masse. Le cas DISCH–VCC est un défaut à explorer en simulation."]
(root.parent/"HAINEUX555-ponts-555.md").write_text("\n".join(s)+"\n",encoding="utf-8")
z=root.parent/"HAINEUX555-ponts-555.zip"
with zipfile.ZipFile(z,"w",compression=zipfile.ZIP_DEFLATED) as out:
 for f in [p,root/"ponts_555.py",*[f for f in (r/"ponts-555").rglob("*") if f.suffix in (".csv",".cir",".wav",".log")]]:
  out.write(f,f.relative_to(root.parent))
with zipfile.ZipFile(z) as out:assert out.testzip() is None
