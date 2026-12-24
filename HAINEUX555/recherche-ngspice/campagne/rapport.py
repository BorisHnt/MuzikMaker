from pathlib import Path
import csv
import numpy as np

root=Path(__file__).resolve().parent
results=root/"resultats"

def read(name):
    p=results/name
    if p.exists():
        with p.open(encoding="utf-8") as f:
            return list(csv.DictReader(f))
    return []

def fmt(value,digits=3):
    return f"{float(value):.{digits}f}".replace(".",",")

timer=read("timers.csv")
groups={k:{float(r["target_hz"]):r for r in timer if r["model"]==k} for k in ("fonctionnel","bjt-tiers")}
amps=read("lm741-ampli.csv")+read("amplis.csv")+read("njm4558-ampli.csv")
paliers=read("amplis-complements.csv")+read("njm4558-paliers.csv")
noise=read("bruit-amplis.csv")+read("bruit-njm4558.csv")
dist=read("perturbations.csv")
var=read("variations.csv")
dsp=read("confrontation-dsp.csv")
fail=[]
for path in results.glob("*echecs.csv"):
    fail.extend(read(path.name))
associations=sorted(path.name for path in (results/"associations").glob("*") if (path/"ecoute-96000.wav").is_file())
s=[]
def add(line=""):
    s.append(line)
add("# HAINEUX555 — Résultats de la campagne ngspice")
add()
add(f"Le banc a produit {len(timer)} points astables, {len(var)} essais de variation et {len(dist)} scénarios de perturbation. Les deux modèles 555 partagent le même réseau externe. Leurs écarts restent des différences entre modèles, car le sous-circuit BJT tiers ne documente ni le fabricant ni le procédé simulé.")
add()
add("## Comparaison des oscillateurs")
add()
add("| Cible (Hz) | Fonctionnel (Hz) | BJT tiers (Hz) | Fonctionnel haut (%) | BJT tiers haut (%) |")
add("|---:|---:|---:|---:|---:|")
for f,a in groups["fonctionnel"].items():
    b=groups["bjt-tiers"].get(f)
    if b:
        add(f'| {f:g} | {fmt(a["freq_hz"])} | {fmt(b["freq_hz"])} | {fmt(a["duty_pct"])} | {fmt(b["duty_pct"])} |')
add()
for tag,group in groups.items():
    r=group[440]
    add(f'- **{tag}, cible 440 Hz** · sortie {fmt(r["out_min_v"])} à {fmt(r["out_max_v"])} V, condensateur {fmt(r["cap_min_v"])} à {fmt(r["cap_max_v"])} V, alimentation {fmt(1000*float(r["supply_mean_a"]))} mA en moyenne.')
add()
add("La dispersion des périodes en régime établi est une mesure de répétabilité numérique. Aucun bruit physique n’est injecté dans ces oscillations. Les CSV de fronts utilisent les passages 10–90 % des plateaux. Les extrêmes de sortie dépendent du pas, de la tolérance et du modèle d’étage. Une étude de convergence locale autour des fronts est nécessaire pour les convertir en paramètres physiques.")
add()
add("Le BJT démarre avec une rampe du rail de 0 à 9 V en 5 µs. Le modèle fonctionnel utilise un rail déjà établi et un condensateur initialisé à 0 V. Leurs temps de démarrage ne sont donc pas directement comparables. Le scénario extinction capture une rampe de 9 à 0 V en 4 ms, avec sa trace électrique complète.")
add()
add("## Température, tension et dispersion")
add()
for tag in groups:
    for key in ("temp","vcc"):
        q=[r for r in var if r["case"].startswith(tag+"-"+key+"-")]
        if q:
            f=[float(r["freq_hz"]) for r in q]
            add(f'- **{tag}, {key}** · {len(q)} points à 440 Hz, de {fmt(min(f))} à {fmt(max(f))} Hz. Les températures du modèle BJT tiers sont expérimentales faute de grade identifié.')
add("- **Monte-Carlo** · 32 tirages ngspice par niveau, résistances et capacité uniformes indépendantes, générateur NumPy initialisé avec 555.")
add()
add("| Tolérance | Écart-type en cents | Étendue en cents par rapport à 440 Hz |")
add("|---:|---:|---:|")
for tol in (1,5,10,20):
    freqs=[float(r["freq_hz"]) for r in var if r["case"].startswith(f"mc-{tol}-")]
    if freqs:
        cents=1200*np.log2(np.array(freqs)/440)
        add(f"| ±{tol} % | {fmt(np.std(cents,ddof=1),1)} | {fmt(np.min(cents),1)} à {fmt(np.max(cents),1)} |")
add()
add("ESR de 22 Ω et fuite de 470 kΩ forment un profil expérimental. Les coefficients d’évolution de BF, de contacts et de seuils restent inconnus et n’ont pas été inventés.")
add()
add("| Scénario BJT | f min–max (Hz) | Duty min–max (%) | Cycle le plus long (ms) |")
add("|---|---:|---:|---:|")
for r in dist:
    add(f'| {r["case"]} | {fmt(r["frequency_min_hz"],2)} à {fmt(r["frequency_max_hz"],2)} | {fmt(r["duty_min_pct"],2)} à {fmt(r["duty_max_pct"],2)} | {fmt(r["longest_cycle_ms"],2)} |')
add()
add("Les fourchettes de fréquence et de duty du tableau sont mesurées de 25 à 70 ms. Les CSV de cycles couvrent aussi la chute, le rétablissement et les cycles observés avant extinction. La modulation de CONT produit simultanément une variation de fréquence et de largeur. La PWM à fréquence fixe reste à caractériser sur un banc déclenché. Le bruit rail injecté est une suite gaussienne bornée, interpolée linéairement à 10 kpoints/s avec seed 555. Son spectre dépend de cette interpolation. L’impulsion couplée par 220 pF fournit un scénario d’interférence défini, sans géométrie ni modèle de diaphonie de carte.")
add()
add("## Amplificateurs")
add()
add("Les amplis opérationnels partagent un gain fermé nominal de 20, des rails ±15 V et une charge de 10 kΩ. Le LM386 utilise 9 V, une charge de 8 Ω et une sortie couplée par 250 µF. Les mesures de gain et de THD appartiennent à ces montages. Elles ne décrivent pas une comparaison à puissance de sortie égale.")
add()
add("| Modèle | Gain 1 kHz (dB) | Gain 20 kHz (dB) | Sortie fondamentale (V crête) | THD à 1 kHz (%) |")
add("|---|---:|---:|---:|---:|")
for r in amps:
    if float(r["input_vpk"])==.05:
        add(f'| {r["model"]} | {fmt(r["gain_1khz_db"],2)} | {fmt(r["gain_20khz_db"],2)} | {fmt(r["vpk_fund"])} | {fmt(r["thd_pct"],4)} |')
add()
add("La table utilise 50 mV crête à l’entrée. Les enregistrements à 250 mV et 1 V permettent d’observer la montée de distorsion et le clipping. La THD somme H2 à H10 sur 20 périodes. Les transitoires entraînent chaque modèle jusqu’à la surcharge et mesurent le retour dans une bande de ±20 mV lorsque la topologie s’y prête.")
add()
for r in paliers:
    if r["temp_c"]=="25" and r["settle_20mv_us"]:
        add(f'- **{r["model"]}** · retour dans ±20 mV après {fmt(r["settle_20mv_us"],1)} µs à 25 °C sur le palier défini.')
for r in noise:
    if r.get("output_noise_v_rms"):
        add(f'- **{r["model"]}** · {fmt(float(r["output_noise_v_rms"])*1e6,1)} µV RMS de bruit de sortie de 20 Hz à 20 kHz dans `.noise`.')
add()
add("L’analyse `.noise` linéarise les amplis autour de leur point de repos. Les résultats dépendent des sources internes de leurs macromodèles. Les WAV proviennent d’une simulation transitoire et la densité calculée par `.noise` n’y est pas injectée. Les réponses aux paliers dépendent aussi de la rampe d’entrée et ne constituent pas une mesure de slew rate intrinsèque.")
add()
add(f"{len(associations)} associations à 440 Hz sont exportées avec atténuation par 100, couplage AC et trace de sortie. Montages disponibles · " + ", ".join(associations) + ".")
add()
add("Les associations marquées front-rejoue utilisent le pitch et le duty mesurés dans le modèle fonctionnel, avec des fronts fixés à 2 µs. Les associations directes LM741 et NJM4558 ont échoué sur un pas de temps trop petit. Le rejeu permet une comparaison d’écoute avec une excitation documentée.")
add()
add("## Pistes DSP confrontées aux données")
add()
for r in dsp:
    if float(r["target_hz"])==440:
        add(f'- **{r["model"]}** · à 440 Hz, l’écart à l’oscillateur analytique à états avec résistance de décharge de 10 Ω vaut {fmt(r["spice_minus_dsp_cents"],2)} cents.')
add("- Calculer le franchissement des seuils dans l’échantillon sur l’état exponentiel de C. Pour la sortie carrée, appliquer un correcteur de discontinuïté à limitation de bande. Exposer le condensateur comme seconde sortie.")
add("- Associer fréquence et duty au contrôle de CONT, interpoler les plateaux mesurés dans les dimensions tension et charge, traiter le courant de rail séparément si le couplage entre circuits devient un paramètre du synthé.")
add("- Pour l’ampli, un filtre linéaire ajusté aux CSV AC suivi d’une non-linéarité asymétrique et d’une limitation de vitesse constitue un premier modèle temps réel. Valider à nouveau sur sinusoïdes, surcharge et associations. Un réseau à variables d’état ou un WDF devient pertinent si une charge variable doit interagir avec le circuit.")
add()
add("## Reproductibilité et provenance")
add()
add("Les ZIP de rendus contiennent WAV 48/96 kHz, PNG, données brutes adaptatives, spectres et métadonnées des oscillateurs. Chaque WAV de timer dure une seconde et boucle un cycle stabilisé. Le canal gauche représente la sortie, le droit le condensateur. Le continu est retiré avant filtrage polyphasé. L’échelle commune est de 6 V crête par pleine échelle, avec quantification PCM 16 bits. Les WAV d’association sont mono, pris sur une tranche de régime transitoire débutant à 40 ms.")
add()
add("Les scripts Python, les netlists et les tableaux sont dans les archives. Exécuter avec ngspice 47, NumPy, SciPy et Matplotlib. Les sources de modèles tiers restent externes aux archives. Reconstituer `campagne/modeles-locaux` selon les chemins ci-dessous pour rejouer leurs netlists.")
add()
add("- `ne555-tiers.lib` · modèle BJT public, fabricant et droits de redistribution non établis. [Dépôt du sous-circuit](https://github.com/cslammy/spice_models/blob/main/NE555.lib)")
add("- `lm741/lm741.lib` · modèle National Semiconductor distribué par TI, avis de copyright et permission de copie dans l’entête. [Téléchargement TI](https://www.ti.com/lit/zip/snom211)")
add("- `TL072.301` · macromodèle fourni dans `Spice64/examples/probe` de ngspice. [Distribution ngspice](https://sourceforge.net/projects/ngspice/files/ng-spice-rework/47/)")
add("- `LM386.sub` · sous-circuit communautaire à transistors génériques, droits de redistribution non établis. [Dépôt du modèle](https://github.com/SUWS/morse-practice-oscillator/blob/master/LTSpice/LM386.sub)")
add("- `NJM4558.lib` · copie publique de la version 2004 attribuée à Bee Technologies pour New Japan Radio. Le téléchargement de la version actuelle demande un compte fabricant. [Copie publique](https://netlog.jpn.org/r271-635/2012/12/ltspice-inst-adddevice.html) · [Catalogue fabricant](https://www.nisshinbo-microdevices.co.jp/en/design-support/macromodel/)")
add()
add("Les six références historiques restent documentées dans HAINEUX555.md. Les schémas et fiches donnent la topologie et les limites, mais la calibration par procédé, grade et époque exige des modèles attribués ou des mesures sur matériel. Le croisement des six références physiques avec les quatre amplis reste ouvert.")
if fail:
    add()
    add("### Scénarios incomplets")
    add()
    for r in fail:
        err=" ".join(r["error"].split())
        add(f'- {r["case"]} · {err[:250]}')
(root.parent/"HAINEUX555-campagne.md").write_text("\n".join(s)+"\n",encoding="utf-8")
