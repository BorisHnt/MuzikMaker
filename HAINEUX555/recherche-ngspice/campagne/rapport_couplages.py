from pathlib import Path
import math
import csv
import json
import wave
import zipfile

root=Path(__file__).resolve().parent
result=root/"resultats"/"couplages"
rows=[]
for family in ("555","amplis","hybrides"):
    for path in sorted((result/family).glob("*/meta.json")):
        row=json.loads(path.read_text())
        row.update(cas=path.parent.name,famille=family)
        rows.append(row)
assert len(rows)>=1
keys=list(dict.fromkeys(k for r in rows for k in r))
index=result/"index.csv"
with index.open("w",newline="",encoding="utf-8") as f:
    writer=csv.DictWriter(f,fieldnames=keys)
    writer.writeheader()
    for r in rows:
        writer.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(list,dict)) else v for k,v in r.items()})

wavs=[p for p in result.rglob("*.wav") if (p.parent/"meta.json").exists()]
pngs=list((result/"images").glob("*.png"))
assert len(wavs)==3*len(rows) and len(pngs)==len(rows)
for p in wavs:
    with wave.open(str(p),"rb") as w:
        assert w.getsampwidth()==2 and w.getframerate() in (48000,96000)
        assert w.getnframes() in (round(w.getframerate()*.4),round(w.getframerate()*.18))
def fmt(x,n=2):
    return f"{x:.{n}f}".replace(".",",") if x is not None else "—"
s=[
    "# HAINEUX555 — Couplages de 555 et cascades d’amplis",
    "",
    f"**{len(rows)} variantes, {len(wavs)} WAV, {len(pngs)} graphiques.** Les montages ont été simulés dans ngspice 47. Chaque variante contient deux WAV à échelle commune de 16 V crête par pleine échelle et une écoute 48 kHz à niveau apparié. Les traces restent en volts. Le fichier index.csv rassemble les métriques et les paramètres.",
    "",
    "## Deux et trois 555",
    "",
    "A et B sont accordés nominalement à 440 et 448 Hz. Les liaisons transmettent une composante alternative de la sortie d’un timer à CONT de l’autre via un condensateur de 100 nF et une résistance série. Le troisième timer, quand il est présent, ajoute une modulation et parfois une boucle. La piste d’écoute utilise le mélange des sorties. Les traces donnent aussi les tensions CONT et, pour les variantes à trois timers, la sortie du troisième.",
    "",
    "| Cas | A (Hz) | B (Hz) | C (Hz) | Cohérence de phase A/B |",
    "|---|---:|---:|---:|---:|",
]
for r in rows:
    if r["famille"]!="555": continue
    s.append(f'| {r["cas"]} | {fmt(r["frequence_A_hz"])} | {fmt(r["frequence_B_hz"])} | {fmt(r.get("frequence_C_hz"))} | {fmt(r["coherence_phase_AB"],3)} |')
s += [
    "",
    "Les variantes préfixées F utilisent un modèle fonctionnel astable à interrupteurs. Les autres variantes de ce tableau utilisent le sous-circuit BJT tiers. La cohérence de phase mesure la concentration circulaire des positions des fronts de B entre deux fronts de A, sur la fenêtre après 80 ms. Les bancs BJT courts utilisent une trace de 181 ms et des écoutes de 180 ms pour limiter le coût des trois sous-circuits. Proche de 1, elle indique une phase assez fixe sur cet extrait. Une fréquence presque commune et une cohérence élevée dans cette fenêtre restent des observations sur une trace finie. Le modèle BJT tiers ne permet pas d’attribuer ce comportement à un NE555 d’un fabricant ou d’un lot précis.",
    "",
    "Dans le modèle BJT tiers, la liaison A vers B de 47 kΩ fait coïncider les deux fréquences autour de 436,47 Hz. La liaison dans les deux sens à 10 kΩ déplace leur fréquence commune vers 350,20 Hz. Le modèle fonctionnel donne lui aussi un ralentissement dans ce cas, avec une fréquence commune autour de 340,51 Hz. La différence de valeur entre modèles reste significative.",
    "",
    "Comparer d’abord le cas de référence au couplage unidirectionnel, puis au couplage bidirectionnel. Comparer ensuite le montage à trois timers avec C vers B à la boucle ABC. Les CSV permettent d’isoler lequel des timers change de période et les WAV d’entendre le résultat du mélange.",
    "",
    "## Cascades d’amplis",
    "",
    "LM741 et TL072 sont essayés dans les deux ordres, avec un gain de 20 pour le LM741 et de 5 pour le TL072. Le produit des gains visés est donc identique. Un signal à deux tons 440 et 7 040 Hz sert à comparer la marge dynamique. Un train d’impulsions rejoué sert à observer les fronts. Les traces gardent le noeud entre les étages.",
    "",
    "| Cas | Sortie AC RMS (V) | Crête AC (V) | Raie 7 040 Hz (V crête) | Raie 6 600 Hz (V crête) | Raie 7 480 Hz (V crête) |",
    "|---|---:|---:|---:|---:|---:|",
]
for r in rows:
    if r["famille"]=="555": continue
    f=r.get("amplitudes_tons_vcrete",{})
    s.append(f'| {r["cas"]} | {fmt(r["rms_ac_v"],3)} | {fmt(r["peak_ac_v"],3)} | {fmt(f.get("7040"),3)} | {fmt(f.get("6600"),3)} | {fmt(f.get("7480"),3)} |')
s += [
    "",
    "Les raies indiquées sont celles mesurées autour du ton aigu, sans attribution exclusive à un mécanisme de non-linéarité. Les essais TL072 puis LM386 emploient un condensateur de liaison, une charge de 8 Ω et une atténuation explicite entre étages.",
    "",
    "## Montages hybrides",
    "",
    "La simulation monolithique des timers et des amplis a dépassé le délai de calcul par cas. Les montages hybrides rejouent les instants de transition mesurés et les deux plateaux de tension des timers A et B, avec des fronts fixés à 2 µs. La somme entre dans le TL072 puis le LM386. Le troisième timer module CONT de B. Son signal ne passe pas directement dans le mélange. Le gain et la charge des amplis sont communs aux deux replays.",
    "",
    "Les quatre modèles tiers déjà utilisés dans le projet restent des sous-circuits externes des bancs. Pour les rejouer, placer ne555-tiers.lib, TL072.301, LM386.sub et lm741/lm741.lib dans campagne/modeles-locaux et lancer ngspice 47 depuis le dossier du banc. Les versions et sources sont indiquées dans le rapport de campagne. Les PNG sont dans le dossier Images PNG, individuellement.",
]
missing=[]
expected=(
    ("555",14),
    ("amplis",8),
    ("hybrides",2),
)
for family,count in expected:
    n=sum(r["famille"]==family for r in rows)
    if n!=count:
        missing.append(f"- {family} · {n} rendus sur {count} prévus.")
if missing:
    s.extend(["","### Cas incomplets","",*missing])
(root.parent/"HAINEUX555-couplages.md").write_text("\n".join(s)+"\n",encoding="utf-8")

def archive(suffix,files):
    path=root.parent/f"HAINEUX555-couplages-{suffix}.zip"
    with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for p in set(files):
            z.write(p,p.relative_to(root.parent))
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        assert not any(n.endswith(".png") for n in z.namelist())
    print(path.name,path.stat().st_size,flush=True)

archive("ecoutes",wavs+list(result.rglob("meta.json"))+[index])
for name,groups in (("555",("555",)),("amplis",("amplis","hybrides"))):
    files=[p for f in groups for p in (result/f).rglob("*")
           if p.is_file() and p.suffix in (".csv",".cir") and (p.parent/"meta.json").exists()]
    archive(name,files+[index]+[root/f for f in ("campagne.py","circuit_bending.py","couplages.py","couplages_fonctionnels.py","couplages_bjt_courts.py","couplages_rejeu.py","kr1006vi1.py")])
print(f"{len(rows)} cases {len(wavs)} WAV {len(pngs)} PNG")
