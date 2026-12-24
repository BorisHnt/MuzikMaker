from pathlib import Path
import csv,zipfile
root=Path(__file__).resolve().parent
r=root/"resultats"
p=r/"bends-alimentation.csv"
rows=list(csv.DictReader(p.open(encoding="utf-8")))
fallback=r/"bends-charge-prescrite.csv"
doc=["# HAINEUX555 — Rail, masse et courant partagés","",
"Deux timers BJT tiers, cibles 440 Hz et 1760 Hz, et un LM386 tiers sous 8 Ω. L’ampli reçoit une salve à 137 Hz entre 40 et 92 ms. Les fréquences d’oscillation sont mesurées avant la salve et entre 50 et 85 ms. Les seuils de détection sont à 3,8 V par rapport à la masse locale.",
"","| Cas | Rail min (V) | Masse crête-à-crête (V) | Δ A (Hz) | Δ B (Hz) | Courant source max (mA) |","|---|---:|---:|---:|---:|---:|"]
for x in rows:
 if x.get("erreur"):continue
 doc.append(f'| {x["cas"]} | {float(x["rail_min_v"]):.3f} | {float(x["masse_pp_v"]):.3f} | {float(x["A_charge_hz"])-float(x["A_repos_hz"]):+.2f} | {float(x["B_charge_hz"])-float(x["B_repos_hz"]):+.2f} | {float(x["source_pic_ma"]):.1f} |')
doc += ["","Le courant est mesuré en amont du découplage. Le limiteur est comportemental et symétrique. Le retour commun déplace la référence locale de l’ampli et des deux timers. Le sous-circuit BJT tiers comporte des connexions internes au zéro SPICE. Les cas de masse doivent donc être interprétés comme des essais sur ce macromodèle. Une variation de fréquence peut inclure des fronts manqués si le rail s’affaisse sous le seuil de mesure.","","Les WAV à gain commun mélangent les deux timers avec retrait du continu. Les traces conservent aussi la sortie haut-parleur et les tensions de référence."]
for x in rows:
 if x.get("erreur"):doc.append(f'- {x["cas"]} · {x["erreur"][:250]}')
doc += ["","## Contrôle avec charge prescrite","",
"Deux astables fonctionnels et une charge de courant sinusoïdale à 137 Hz, entre 40 et 280 mA avant limitation par la tension disponible. Les cas sensibles au rail sont plus faciles à isoler avec ce banc. Il ne représente pas le LM386.",
"","| Cas | Rail min V | Masse crête-à-crête V | A repos Hz | A charge Hz | Pic source mA |","|---|---:|---:|---:|---:|---:|"]
for x in csv.DictReader(fallback.open(encoding="utf-8")):
 if x.get("rail_min_v"):
  doc.append(f'| {x["cas"]} | {float(x["rail_min_v"]):.3f} | {float(x["masse_pp_v"]):.3f} | {float(x["A_repos_hz"]):.2f} | {float(x["A_charge_hz"]):.2f} | {float(x["source_pic_ma"]):.1f} |')
(root.parent/"HAINEUX555-bends-alimentation.md").write_text("\n".join(doc)+"\n",encoding="utf-8")
with zipfile.ZipFile(root.parent/"HAINEUX555-bends-alimentation.zip","w",compression=zipfile.ZIP_DEFLATED) as z:
 for f in [p,fallback,root/"bends_alimentation.py",root/"bends_charge.py",*[f for group in ("bends-alimentation","bends-charge-prescrite") for f in (r/group).rglob("*") if f.suffix in (".csv",".cir",".wav")]]:
  z.write(f,f.relative_to(root.parent))
with zipfile.ZipFile(root.parent/"HAINEUX555-bends-alimentation.zip") as z:assert z.testzip() is None
