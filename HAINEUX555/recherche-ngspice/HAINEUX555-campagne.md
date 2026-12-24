# HAINEUX555 — Résultats de la campagne ngspice

Le banc a produit 20 points astables, 156 essais de variation et 13 scénarios de perturbation. Les deux modèles 555 partagent le même réseau externe. Leurs écarts restent des différences entre modèles, car le sous-circuit BJT tiers ne documente ni le fabricant ni le procédé simulé.

## Comparaison des oscillateurs

| Cible (Hz) | Fonctionnel (Hz) | BJT tiers (Hz) | Fonctionnel haut (%) | BJT tiers haut (%) |
|---:|---:|---:|---:|---:|
| 27.5 | 27,437 | 27,327 | 52,261 | 52,091 |
| 55 | 54,874 | 54,649 | 52,261 | 52,092 |
| 110 | 109,748 | 109,274 | 52,261 | 52,093 |
| 220 | 219,496 | 218,398 | 52,261 | 52,088 |
| 440 | 438,991 | 436,300 | 52,261 | 52,080 |
| 880 | 877,986 | 871,216 | 52,261 | 52,068 |
| 1760 | 1755,964 | 1738,484 | 52,261 | 52,052 |
| 3520 | 3511,930 | 3465,744 | 52,261 | 52,031 |
| 7040 | 7023,894 | 6899,483 | 52,261 | 52,005 |
| 14080 | 14047,728 | 13707,002 | 52,261 | 51,972 |

- **fonctionnel, cible 440 Hz** · sortie -0,004 à 9,031 V, condensateur 3,000 à 6,000 V, alimentation 1,001 mA en moyenne.
- **bjt-tiers, cible 440 Hz** · sortie 0,018 à 7,982 V, condensateur 2,993 à 6,002 V, alimentation 4,519 mA en moyenne.

La dispersion des périodes en régime établi est une mesure de répétabilité numérique. Aucun bruit physique n’est injecté dans ces oscillations. Les CSV de fronts utilisent les passages 10–90 % des plateaux. Les extrêmes de sortie dépendent du pas, de la tolérance et du modèle d’étage. Une étude de convergence locale autour des fronts est nécessaire pour les convertir en paramètres physiques.

Le BJT démarre avec une rampe du rail de 0 à 9 V en 5 µs. Le modèle fonctionnel utilise un rail déjà établi et un condensateur initialisé à 0 V. Leurs temps de démarrage ne sont donc pas directement comparables. Le scénario extinction capture une rampe de 9 à 0 V en 4 ms, avec sa trace électrique complète.

## Température, tension et dispersion

- **fonctionnel, temp** · 9 points à 440 Hz, de 439,004 à 439,004 Hz. Les températures du modèle BJT tiers sont expérimentales faute de grade identifié.
- **fonctionnel, vcc** · 5 points à 440 Hz, de 438,995 à 439,017 Hz. Les températures du modèle BJT tiers sont expérimentales faute de grade identifié.
- **bjt-tiers, temp** · 9 points à 440 Hz, de 435,860 à 436,709 Hz. Les températures du modèle BJT tiers sont expérimentales faute de grade identifié.
- **bjt-tiers, vcc** · 5 points à 440 Hz, de 432,704 à 437,757 Hz. Les températures du modèle BJT tiers sont expérimentales faute de grade identifié.
- **Monte-Carlo** · 32 tirages ngspice par niveau, résistances et capacité uniformes indépendantes, générateur NumPy initialisé avec 555.

| Tolérance | Écart-type en cents | Étendue en cents par rapport à 440 Hz |
|---:|---:|---:|
| ±1 % | 14,2 | -32,6 à 29,2 |
| ±5 % | 78,8 | -133,0 à 143,3 |
| ±10 % | 123,0 | -169,9 à 314,5 |
| ±20 % | 261,1 | -389,0 à 611,2 |

ESR de 22 Ω et fuite de 470 kΩ forment un profil expérimental. Les coefficients d’évolution de BF, de contacts et de seuils restent inconnus et n’ont pas été inventés.

| Scénario BJT | f min–max (Hz) | Duty min–max (%) | Cycle le plus long (ms) |
|---|---:|---:|---:|
| reference | 436,29 à 436,29 | 52,08 à 52,08 | 2,29 |
| chute-9-5v | 436,26 à 436,29 | 27,03 à 52,08 | 2,34 |
| extinction | 436,29 à 436,29 | 52,08 à 52,08 | 2,29 |
| cv-fm-pwm | 402,64 à 410,49 | 55,02 à 55,81 | 2,48 |
| esr-et-fuite | 422,02 à 422,04 | 57,92 à 57,92 | 2,37 |
| impedance-47R | 428,39 à 428,39 | 51,77 à 51,77 | 2,33 |
| impedance-47R-decap | 434,73 à 434,86 | 52,08 à 52,13 | 2,32 |
| impulsion-couplee | 433,42 à 433,44 | 52,08 à 52,08 | 2,31 |
| ripple-50Hz | 434,06 à 438,24 | 50,88 à 53,25 | 2,30 |
| ripple-60Hz | 433,29 à 439,05 | 50,70 à 53,52 | 2,31 |
| ripple-100Hz | 429,17 à 443,29 | 49,88 à 54,37 | 2,33 |
| ripple-120Hz | 426,52 à 445,80 | 49,46 à 54,74 | 2,34 |
| bruit-alim-pwl | 416,86 à 451,88 | 51,33 à 53,08 | 2,41 |

Les fourchettes de fréquence et de duty du tableau sont mesurées de 25 à 70 ms. Les CSV de cycles couvrent aussi la chute, le rétablissement et les cycles observés avant extinction. La modulation de CONT produit simultanément une variation de fréquence et de largeur. La PWM à fréquence fixe reste à caractériser sur un banc déclenché. Le bruit rail injecté est une suite gaussienne bornée, interpolée linéairement à 10 kpoints/s avec seed 555. Son spectre dépend de cette interpolation. L’impulsion couplée par 220 pF fournit un scénario d’interférence défini, sans géométrie ni modèle de diaphonie de carte.

## Amplificateurs

Les amplis opérationnels partagent un gain fermé nominal de 20, des rails ±15 V et une charge de 10 kΩ. Le LM386 utilise 9 V, une charge de 8 Ω et une sortie couplée par 250 µF. Les mesures de gain et de THD appartiennent à ces montages. Elles ne décrivent pas une comparaison à puissance de sortie égale.

| Modèle | Gain 1 kHz (dB) | Gain 20 kHz (dB) | Sortie fondamentale (V crête) | THD à 1 kHz (%) |
|---|---:|---:|---:|---:|
| LM741 | 26,02 | 25,37 | 0,984 | 0,6182 |
| TL072 | 26,02 | 25,96 | 1,000 | 0,0000 |
| LM386 | 26,23 | 26,26 | 1,025 | 0,2264 |
| NJM4558 | 26,02 | 25,96 | 1,000 | 0,0001 |

La table utilise 50 mV crête à l’entrée. Les enregistrements à 250 mV et 1 V permettent d’observer la montée de distorsion et le clipping. La THD somme H2 à H10 sur 20 périodes. Les transitoires entraînent chaque modèle jusqu’à la surcharge et mesurent le retour dans une bande de ±20 mV lorsque la topologie s’y prête.

- **LM741** · retour dans ±20 mV après 49,1 µs à 25 °C sur le palier défini.
- **TL072** · retour dans ±20 mV après 4,7 µs à 25 °C sur le palier défini.
- **NJM4558** · retour dans ±20 mV après 12,8 µs à 25 °C sur le palier défini.
- **LM741** · 21,5 µV RMS de bruit de sortie de 20 Hz à 20 kHz dans `.noise`.
- **TL072** · 37,1 µV RMS de bruit de sortie de 20 Hz à 20 kHz dans `.noise`.
- **LM386** · 83,5 µV RMS de bruit de sortie de 20 Hz à 20 kHz dans `.noise`.
- **NJM4558** · 28,9 µV RMS de bruit de sortie de 20 Hz à 20 kHz dans `.noise`.

L’analyse `.noise` linéarise les amplis autour de leur point de repos. Les résultats dépendent des sources internes de leurs macromodèles. Les WAV proviennent d’une simulation transitoire et la densité calculée par `.noise` n’y est pas injectée. Les réponses aux paliers dépendent aussi de la rampe d’entrée et ne constituent pas une mesure de slew rate intrinsèque.

8 associations à 440 Hz sont exportées avec atténuation par 100, couplage AC et trace de sortie. Montages disponibles · LM386, LM386-bjt-tiers, LM741-bjt-tiers, LM741-front-rejoue, NJM4558-bjt-tiers, NJM4558-front-rejoue, TL072, TL072-bjt-tiers.

Les associations marquées front-rejoue utilisent le pitch et le duty mesurés dans le modèle fonctionnel, avec des fronts fixés à 2 µs. Les associations directes LM741 et NJM4558 ont échoué sur un pas de temps trop petit. Le rejeu permet une comparaison d’écoute avec une excitation documentée.

## Pistes DSP confrontées aux données

- **bjt-tiers** · à 440 Hz, l’écart à l’oscillateur analytique à états avec résistance de décharge de 10 Ω vaut -10,64 cents.
- **fonctionnel** · à 440 Hz, l’écart à l’oscillateur analytique à états avec résistance de décharge de 10 Ω vaut 0,00 cents.
- Calculer le franchissement des seuils dans l’échantillon sur l’état exponentiel de C. Pour la sortie carrée, appliquer un correcteur de discontinuïté à limitation de bande. Exposer le condensateur comme seconde sortie.
- Associer fréquence et duty au contrôle de CONT, interpoler les plateaux mesurés dans les dimensions tension et charge, traiter le courant de rail séparément si le couplage entre circuits devient un paramètre du synthé.
- Pour l’ampli, un filtre linéaire ajusté aux CSV AC suivi d’une non-linéarité asymétrique et d’une limitation de vitesse constitue un premier modèle temps réel. Valider à nouveau sur sinusoïdes, surcharge et associations. Un réseau à variables d’état ou un WDF devient pertinent si une charge variable doit interagir avec le circuit.

## Reproductibilité et provenance

Les ZIP de rendus contiennent WAV 48/96 kHz, PNG, données brutes adaptatives, spectres et métadonnées des oscillateurs. Chaque WAV de timer dure une seconde et boucle un cycle stabilisé. Le canal gauche représente la sortie, le droit le condensateur. Le continu est retiré avant filtrage polyphasé. L’échelle commune est de 6 V crête par pleine échelle, avec quantification PCM 16 bits. Les WAV d’association sont mono, pris sur une tranche de régime transitoire débutant à 40 ms.

Les scripts Python, les netlists et les tableaux sont dans les archives. Exécuter avec ngspice 47, NumPy, SciPy et Matplotlib. Les sources de modèles tiers restent externes aux archives. Reconstituer `campagne/modeles-locaux` selon les chemins ci-dessous pour rejouer leurs netlists.

- `ne555-tiers.lib` · modèle BJT public, fabricant et droits de redistribution non établis. [Dépôt du sous-circuit](https://github.com/cslammy/spice_models/blob/main/NE555.lib)
- `lm741/lm741.lib` · modèle National Semiconductor distribué par TI, avis de copyright et permission de copie dans l’entête. [Téléchargement TI](https://www.ti.com/lit/zip/snom211)
- `TL072.301` · macromodèle fourni dans `Spice64/examples/probe` de ngspice. [Distribution ngspice](https://sourceforge.net/projects/ngspice/files/ng-spice-rework/47/)
- `LM386.sub` · sous-circuit communautaire à transistors génériques, droits de redistribution non établis. [Dépôt du modèle](https://github.com/SUWS/morse-practice-oscillator/blob/master/LTSpice/LM386.sub)
- `NJM4558.lib` · copie publique de la version 2004 attribuée à Bee Technologies pour New Japan Radio. Le téléchargement de la version actuelle demande un compte fabricant. [Copie publique](https://netlog.jpn.org/r271-635/2012/12/ltspice-inst-adddevice.html) · [Catalogue fabricant](https://www.nisshinbo-microdevices.co.jp/en/design-support/macromodel/)

Les six références historiques restent documentées dans HAINEUX555.md. Les schémas et fiches donnent la topologie et les limites, mais la calibration par procédé, grade et époque exige des modèles attribués ou des mesures sur matériel. Le croisement des six références physiques avec les quatre amplis reste ouvert.

### Scénarios incomplets

- LM741 · associations/LM741: doAnalyses: TRAN: Timestep too small; time = 0.0416993, timestep = 1.25e-18: trouble with xamp:qx-instance q.xamp.q1 tran simulation(s) aborted
- njm4558-ampli.csv · associations/NJM4558: doAnalyses: TRAN: Timestep too small; time = 0.0462549, timestep = 1.25e-18: trouble with node "v.xamp.ve#branch" tran simulation(s) aborted
