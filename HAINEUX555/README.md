# HAINEUX555 MINI V3 / IC Effects

Prototype Windows de HAINEUX555 MINI V3.

## Jouer

Ouvrir `HAINEUX555mini.exe`. Le synthé est monophonique et donne la priorité à la dernière note tenue. **W** descend d'une octave et **X** monte. Les notes déjà tenues gardent leur hauteur. Le mapping fonctionne quand le standalone a le focus.

| Touches | Notes depuis l'octave de départ |
|---|---|
| Q S D F G H J K L M | Do4 Ré4 Mi4 Fa4 Sol4 La4 Si4 Do5 Ré5 Mi5 |
| Z E T Y U O P | Do♯4 Ré♯4 Fa♯4 Sol♯4 La♯4 Do♯5 Ré♯5 |

Glisser verticalement sur les potentiomètres ou utiliser la molette. Le double-clic restaure la valeur initiale. **LEVEL** est un curseur horizontal.

## Presets usine

Cliquer en haut sur le nom du preset. **Page précédente** et **Page suivante** parcourent la série active. Tu peux garder une note enfoncée pendant la comparaison. L'astérisque indique une modification des réglages chargés. Le volume, le mute et l'alimentation se règlent directement sur la façade.

| Série | Presets |
|---|---|
| Sons essentiels | Créneau clair, CAP velours, Rampe 90 %, Impulsion courte |
| Comparatif oscillateurs | NE555 / BJT, КР1006ВИ1 / rampe, TLC555 / CMOS, NE556 / CONT |
| Ampli et bending | LM741 poussé, Rail fatigué, Faux contact |
| IC Effects | Écho court, Anneau 125 Hz, Fuzz CMOS, Schmitt / fronts durs, Seuil décalé, Hachage CMOS, Diodes asymétriques, OTA comprimée, Norton mordant |

## Caractère des oscillateurs

**SWAP** ouvre le choix du timer. Sous le bouton, **CAR** fait défiler 0, 35, 65 et 100 %. À 0 %, l'exagération est coupée. Le MINI démarre à 65 %. Les quatre presets **Comparatif oscillateurs** partagent les mêmes paramètres, avec OUT, PULSE à 50 % et CAR à 100 %. Jouer la même note et parcourir ces quatre presets met les différences en évidence.

| Timer | Comportement accentué |
|---|---|
| NE555 BJT | Front montant arrondi et impulsion légèrement raccourcie. |
| КР1006ВИ1 | Charge allongée et décharge asymétrique. Sur CAP, la rampe s'incline davantage. |
| TLC555 | Sortie CMOS proche des rails et faible charge simulée du rail. Le mode caractère renforce sa différence en rétrécissant le créneau. |
| NE556 | Un second timer, à 6 Hz par défaut, module CONT. CHAOS augmente la cadence jusqu'à 24 Hz. Le couplage fait varier la largeur d'impulsion et les seuils du premier timer. |

Les références NE555 et КР1006ВИ1 à CAR 0 % reprennent les bancs locaux. Le TLC555 utilise un modèle fonctionnel fondé sur sa topologie CMOS. Le NE556 utilise deux sections fonctionnelles avec un raccordement virtuel de la seconde vers CONT de la première. Les réglages de caractère sont des choix de conception. Les nouvelles variantes restent à calibrer avec des bancs dédiés. [Fiche TI TLC555](https://www.ti.com/product/TLC555) · [Fiche TI NE556](https://www.ti.com/product/NE556)

Le CSV [`OSC-Character-440Hz.csv`](measurements/OSC-Character-440Hz.csv) compare le rapport H2/H1 et les bandes proches de la porteuse sur OUT et CAP à 0, 65 et 100 % de caractère. Le test NE556 observe les bandes à 434 et 446 Hz pour une porteuse à 440 Hz et un second timer à 6 Hz.
## IC Effects

Le sélecteur de la colonne **IC EFFECTS** choisit un seul circuit. L'interrupteur ON/OFF ramène progressivement au signal direct. Les quatre potentiomètres affichent leurs paramètres et unités selon le circuit, avec MIX toujours en quatrième position. Revenir à un circuit retrouve ses réglages de la session. Le moteur ramène le wet à zéro en 4 ms lors d'un changement de circuit, réinitialise son état, puis effectue le fondu d'entrée. Les presets usine incluent les paramètres du slot.

| Circuit | Commandes P1 / P2 / P3 | Base de modélisation |
|---|---|---|
| PT2399 | Temps / Feedback / Coupure | Délai fractionnaire interpolé, feedback filtré, inspiré du banc DSP. Le convertisseur, son bruit et les défauts de l'horloge ne sont pas modélisés. Le délai reçoit le signal après l'enveloppe pour préserver les queues. |
| AD633 | Fréquence / Offset / Amplitude de modulante | Produit quatre quadrants divisé par 10. |
| CD4069UB | Drive / Contre-réaction / Biais | Interpolation des trois courbes de transfert du montage à MOS génériques. |
| CD40106B | Drive / Biais / Hystérésis | Inverseur à deux seuils et mémoire d'état. |
| LM339 | Drive / Seuil / Temps de remontée | Équivalent à collecteur ouvert avec pull-up et retour de sortie. |
| CD4066B | Fréquence / Rapport cyclique / Résistance passante | Commutation indépendante et diviseur avec charge de 10 kΩ. |
| Diodes silicium | Drive / Asymétrie / Biais | Courbes de clipping avec une diode d'un côté, une à trois de l'autre. |
| LM13700 | Drive / Courant IABC / Polarisation des diodes | Courbes extrapolées du macromodèle National au point 500 µA, avec gain interpolé pour le courant et l'action des diodes. |
| LM3900 | Drive / Biais / Coupure | Courbe de la reconstruction Norton, suivie d'un pôle réglable. |

Les circuits analogiques et logiques utilisent les huit sous-pas du moteur avant le filtre anti-repliement, avec retrait du continu du trajet wet. Le délai travaille à la fréquence audio et réserve son tampon pendant l'initialisation. Pour 48 kHz, le tampon du slot prend environ 102 ko. Le filtre 8:1 a un retard de groupe de 0,21 ms, en plus du tampon WASAPI. SAG et GLITCH agissent sur les étages précédents et peuvent ainsi changer le signal entrant dans le slot. Les lois de dérive et de défaut propres aux IC restent à valider. Les références M65831, HT8950, NJM1496/NJM2594, V3207, V571 et 74HC4046A restent dans la liste de recherche.

Le CSV [`IC-Effects-440Hz.csv`](measurements/IC-Effects-440Hz.csv) compare le RMS alternatif de 24 cas aux traces ngspice existantes. L'écart maximal est de 0,83 dB sur le LM13700 à 50 µA. Plusieurs courbes sont dérivées de ces mêmes traces, donc le tableau mesure la reproduction du banc. Pour le délai, le test d'impulsion vérifie le premier retour à 120 ms et la boucle de feedback. Le test d'intégration couvre 810 combinaisons à 44,1, 48 et 96 kHz, le bypass, les changements de modèle et les sorties OUT/CAP. Le test de stress WASAPI utilise le LM339 activé.


## Condensateur et oscilloscope

**OUT** sélectionne le créneau du 555. **CAP** prélève la tension du condensateur. Avec PULSE à 52 %, les temps de charge et de décharge sont voisins et donnent une forme triangulaire incurvée. **RAMP** sélectionne CAP et règle PULSE à 90 % pour une charge lente suivie d'une chute rapide. À 440 Hz et 90 %, le banc numérique mesure environ 3,02 à 5,99 V pour cette rampe.

**SONDE 555** affiche la tension choisie avant le traitement de l'amplificateur. **APRÈS FX** affiche le signal envoyé à WASAPI et indique sa pleine échelle verticale. Le moniteur de fréquence indique uniquement une périodicité détectée dans le signal de sortie. Le changement de vue seul ne modifie pas le signal audio.

## Comparer les amplis

Choisir **LM741 poussé** dans le menu des presets, choisir **OUT**, monter de deux octaves avec **X** et tenir **H** (La6, 1 760 Hz). Pour atteindre 7 040 Hz, monter encore d’une octave avec **X** puis régler TUNE à +12 demi-tons. Le sélecteur au centre fait défiler LM741, TL072, NJM4558 et К140УД7. Remettre TUNE à zéro par double-clic.

Les modèles reprennent le gain en boucle ouverte, la bande passante, la vitesse de balayage et l'excursion de la campagne ngspice. Le timer et l'ampli sont calculés à huit sous-pas par échantillon, puis un filtre anti-repliement ramène le signal à 48 kHz. Le tableau est une mesure du moteur MINI en mode poussé, en dBFS RMS. Les différences de niveau incluent l'étage de sortie commun.

| Fréquence | LM741 | TL072 | NJM4558 | К140УД7 |
|---:|---:|---:|---:|---:|
| 55 Hz | -9,8 | -9,8 | -9,8 | -10,6 |
| 440 Hz | -9,8 | -9,6 | -9,7 | -10,1 |
| 1 760 Hz | -10,4 | -9,9 | -9,9 | -10,7 |
| 7 040 Hz | -14,6 | -11,0 | -11,2 | -15,1 |
| 14 080 Hz | -21,4 | -12,0 | -13,1 | -22,0 |

Les profils temps réel sont des modèles comportementaux dérivés de la campagne. Pour les AOP, la tension de référence de la campagne correspond aux bancs ±15 V. Le rail virtuel de 9 V affiché par le MINI module leur marge de sortie en mode sag. Le modèle du К140УД7 et celui du КР1006ВИ1 restent des reconstructions. La validation sur exemplaires physiques reste ouverte.

## Calage sur ngspice

Les contrôles utilisent le même créneau de 40 ou 550 mV crête, un gain de 20 et une alimentation de référence de ±15 V. Le banc compare les volts de l'étage AOP avant les réglages de sortie du MINI. Les fréquences de 1 760 et 7 040 Hz ont été écartées du réglage effectué avec 55, 440 et 14 080 Hz, puis utilisées en contrôle.

L'erreur ci-dessous combine les écarts en dB du RMS alternatif, de la fondamentale et des harmoniques 3 et 5, avec les poids 1, 0,6, 0,3 et 0,15 avant calcul quadratique. Les formes transitoires complètes, le continu en forte saturation et les variations d'un lot à l'autre restent à caractériser.

| AOP | Référence | Erreur avant | Erreur après |
|---|---|---:|---:|
| LM741 | Macromodèle spécifique | 0,929 dB | 0,016 dB |
| TL072 | Macromodèle spécifique | 0,024 dB | 0,024 dB |
| NJM4558 | Macromodèle spécifique | 0,134 dB | 0,021 dB |
| К140УД7 | Enveloppe comportementale de la campagne | 0,018 dB | 0,018 dB |

Dans le banc poussé du LM741 à 7 040 Hz, le moteur passe de 8,372 à 6,511 V RMS. La relance ngspice 47 donne 6,511 V RMS. Les données de référence reviennent de `matrice-controles-mesures.csv`, `matrice-cinq-mesures.csv` et des entrées PULSE des bancs associés. Elles sont reprises dans `tests/SpiceReference.hpp`.

Le mode **RAW** interpole les rapports de fréquence et les corrections de rapport cyclique des bancs NE555 BJT et КР1006ВИ1 à 9 V. Pour une cible de 14 080 Hz, ces bancs donnent respectivement 13 707 et 14 027 Hz. **LOCKED** reste prévu pour jouer juste. Le contrôle 9 V vérifie le moteur sur les cinq points de référence par timer. Il ne valide pas les courbes entre ces points ou sous charge.

Le filtre de décimation 8:1 à 159 coefficients commence sa bande d'arrêt à 24 kHz. Le banc numérique mesure environ −0,012 dB à 14 080 Hz et −82 dB à 30 kHz avant repliement à 48 kHz.

## Compiler et vérifier

Lancer `.uild.ps1` avec Zig 0.15.2. Le paramètre `-Zig` permet de choisir le compilateur. Les binaires compilés sont dans `build`.

Le banc vérifie les 20 presets, les quatre réglages d'oscillateur comparables et le passage dans le menu Windows, puis couvre 175 combinaisons de fréquences, rapports cycliques et fréquences d'échantillonnage, les écarts entre profils, les rampes CAP et la continuité entre blocs. Les options `--keyboard-test`, `--smoke-test` et `--buffer-stress-test` vérifient le mapping, le bouton RAMP, la sortie WASAPI à 48 kHz et un retard volontaire de 22 ms pendant le rendu d'une note aiguë mise en mute.

La façade Windows intègre le bitmap exporté de **HAINEUX555 MINI — V3 / IC Effects** depuis Penpot (917 × 568), avec ses commandes et son oscilloscope redessinés en direct. Le clavier AZERTY se joue sans rangée affichée. Une version [instrument VST3 pour Windows x64](VST3.md) expose le MIDI, les presets et les paramètres dans le DAW.
