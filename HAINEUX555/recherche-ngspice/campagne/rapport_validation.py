from pathlib import Path
import csv,zipfile
root=Path(__file__).resolve().parent
r=root/"resultats"
def read(name):
 p=r/f"validation-{name}.csv"
 return list(csv.DictReader(p.open(encoding="utf-8"))) if p.exists() else []
a,b,c,k=map(read,("amp","burst","lock","kr1006"))
s=["# HAINEUX555 — Validation numérique","",
f"{len(a)} points de niveau, {len(b)} tests de récupération, {len(c)} fenêtres de couplage et {len(k)} essais TRIG/THRES. Aucun banc physique connecté.",
"","## AOP sous sinus","",
"Les quatre macromodèles passent à 55, 440, 1760, 7040 et 14080 Hz, avec cinq amplitudes de 40 à 600 mV crête. THD de H2 à H10 sur huit périodes. La variation de gain compare le point à 600 mV au point à 40 mV.","",
"| Ampli | Fréquence | Variation du gain | THD à 600 mV |","|---|---:|---:|---:|"]
by={(x["ampli"],x["hz"],x["entree_v"]):x for x in a}
for x in a:
 if x["entree_v"]!="0.6":continue
 low=by.get((x["ampli"],x["hz"],"0.04"))
 if low:s.append(f'| {x["ampli"]} | {x["hz"]} Hz | {float(x["gain_db"])-float(low["gain_db"]):.2f} dB | {float(x["thd_pct"]):.3f} % |')
s+=["","## Retour après surcharge","",
"Deux tons non harmoniques (440 et 7043 Hz), surcharge de 15 ms puis retour au niveau faible. L’écart compare la sortie à un ajustement sinusoïdal avant surcharge, avec tolérance de 20 mV ou 10 % du RMS si supérieur. La fenêtre de recherche après la descente dure 20 ms. Deux pas maximaux permettent de vérifier la sensibilité numérique.","",
"| Ampli | Pas max (µs) | Retour (µs) |","|---|---:|---:|"]
for x in b:s.append(f'| {x["ampli"]} | {x["pas_us"]} | {x["recuperation_us"] or "hors fenêtre"} |')
s+=["","## Deux timers via CONT","",
"Couplage 47 kΩ, A nominalement à 440 Hz, modèle astable fonctionnel. Pas maximaux de 4 et 2 µs. Une phase concentrée et des fréquences voisines sur cette fenêtre ne suffisent pas à certifier le verrouillage sur un enregistrement long.","",
"| Cible B | Pas (µs) | A (Hz) | B (Hz) | Cohérence |","|---:|---:|---:|---:|---:|"]
for x in c:s.append(f'| {x["B_cible_hz"]} | {x["pas_us"]} | {float(x["frequence_A_hz"]):.3f} | {float(x["frequence_B_hz"]):.3f} | {float(x["coherence_phase_AB"]):.3f} |')
s+=["","## КР1006ВИ1","",
"Le tableau validation-kr1006.csv balaie six décalages entre les entrées, avec les deux règles de priorité. Ce test contrôle la logique écrite dans la reconstruction. Pour valider le matériel, capturer TRIG, THRES, OUT et le rail sur plusieurs exemplaires identifiés.",
"","## Banc physique en attente","",
"Consigner référence, lot, tension, température, charge et valeurs R/C mesurées. Enregistrer OUT, condensateur et rail pour chaque fréquence. Caler le modèle sur une partie des mesures puis réserver 7040 Hz à un niveau intermédiaire pour une prédiction indépendante."]
for x in read("incidents"):s.append(f'- Incident {x["cas"]} · {x["erreur"][:200]}')
(root.parent/"HAINEUX555-validation.md").write_text("\n".join(s)+"\n",encoding="utf-8")
files=list(r.glob("validation-*.csv"))+[p for p in (r/"validation").rglob("*") if p.suffix in (".csv",".cir",".log")]+list(root.glob("validation_*.py"))
z=root.parent/"HAINEUX555-validation-donnees.zip"
with zipfile.ZipFile(z,"w",compression=zipfile.ZIP_DEFLATED) as out:
 for p in files:out.write(p,p.relative_to(root.parent))
with zipfile.ZipFile(z) as out:assert out.testzip() is None
print(len(a),len(b),len(c),len(k),z.stat().st_size)
