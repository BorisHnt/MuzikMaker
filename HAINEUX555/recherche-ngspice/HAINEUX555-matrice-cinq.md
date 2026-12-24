# HAINEUX555 — Matrice aux cinq fréquences

**720 combinaisons par enveloppes SPICE**, **40 contrôles avec macromodèle spécifique** et **27 rendus de circuits expérimentaux à 440 Hz**. Le plan CSV liste chaque cellule prévue, son statut et le chemin de son écoute.

## Liste des bancs

| Paramètre | Valeurs |
|---|---|
| Fréquences cibles | 55, 440, 1 760, 7 040 et 14 080 Hz |
| Sources | 555 fonctionnel, NE555 BJT tiers, КР1006ВИ1 reconstruit, rejeu deux 555, rejeu trois 555 et sinus exact |
| Niveaux | Clair 40 mV crête de consigne, poussé 550 mV crête. Les créneaux sont centrés en moyenne et leur excursion totale vaut deux fois la consigne. |
| Amplis de la banque | LM741, TL072, NJM4558, К140УД7, BA4558, NJM2068, NJM4580, FDOA-01, TP2261, SC1403-0, LM386, К174УН7 |
| Contrôles | Le créneau fonctionnel et les deux niveaux passent aussi dans les sous-circuits spécifiques LM741, TL072, NJM4558 et LM386. |

Le point de départ pour les trois timers seuls est leur fréquence réelle et leur rapport cyclique déjà mesurés dans ngspice. Les créneaux reconstruits ont des fronts fixés à 250 ns. Les deux sources couplées rejouent un extrait du mélange simulé à cible 440 Hz, transposé dans le temps. Le redémarrage de cet extrait peut introduire des ruptures. Ces cas mesurent la réaction des amplis à une texture de couplage transposée. Ils laissent ouverte la stabilité d’un circuit de timers recâblé et réaccordé à chacune des cinq fréquences.

Le sinus exact fournit un contrôle sans harmoniques d’entrée. Pour les sources rectangulaires et couplées, les niveaux autour de H2, H3 et H5 incluent les harmoniques présentes à l’entrée. Ils ne constituent pas une mesure de THD d’ampli. Les prêts à écouter utilisent la même échelle de 16 V crête par pleine échelle, avec retrait du continu. La fenêtre FFT couvre huit périodes nominales de la source et utilise une fenêtre de Hann. Les traces de la banque sont sur grille 96 kHz et les netlists permettent de retrouver les points adaptatifs. Les trois cas de couplage repris à 14 080 Hz utilisent un transitoire de 28 ms après dépassement du délai de calcul sur la trace longue. Leurs WAV répètent un segment pour atteindre 120 ms. Le gain RMS de la banque est recalculé sur la grille temporelle commune de 96 kHz.

Les douze enveloppes SPICE partagent un gain nominal de 20. Pour les AOP, elles limitent la réponse et la pente avec un pôle dominant et une borne d’excursion. Les étages LM386 et К174УН7 utilisent un modèle simplifié de limitation et un condensateur de liaison, sous 8 Ω et 4 Ω respectivement. Le FDOA-01 utilise un scénario hypothétique lent, et le SC1403-0 une excursion hypothétique de ±1 V. Cette banque sert à cribler des effets possibles. Aucun rang de fabricant ou signature sonore de silicium ne peut en être déduit. Les macromodèles spécifiques du contrôle conservent leurs propres limites et ne ventilent pas les différences liées à tous les lots.

## Lecture du balayage

Le graphique indique la variation de gain RMS entre les deux niveaux sur le sinus exact. Un chiffre négatif indique que la sortie augmente moins que ce qui est demandé.

| Ampli | 55 Hz | 440 Hz | 1 760 Hz | 7 040 Hz | 14 080 Hz |
|---|---:|---:|---:|---:|---:|
| LM741 | -0,0 | -0,0 | 0,0 | -0,0 | -3,4 |
| TL072 | -0,0 | -0,0 | 0,0 | -0,0 | -0,0 |
| NJM4558 | -0,0 | -0,0 | 0,0 | -0,0 | -0,0 |
| K140UD7 | -0,1 | -0,1 | -0,1 | -2,1 | -7,8 |
| BA4558 | -0,0 | -0,0 | 0,0 | -0,0 | -0,0 |
| NJM2068 | -0,0 | -0,0 | 0,0 | -0,0 | -0,0 |
| NJM4580 | -0,0 | -0,0 | 0,0 | -0,0 | -0,0 |
| FDOA-01 | -0,0 | -0,0 | 0,0 | -0,0 | -3,4 |
| TP2261 | -0,0 | -0,0 | 0,0 | -0,0 | -0,0 |
| SC1403-0 | -18,0 | -18,0 | -18,0 | -18,0 | -18,0 |
| LM386 | -7,0 | -7,6 | -7,6 | -7,6 | -7,5 |
| K174UN7 | -3,4 | -3,4 | -3,4 | -3,0 | -2,0 |

### Couverture par fréquence

| Cible (Hz) | Banque | Contrôles spécifiques |
|---:|---:|---:|
| 55 | 144/144 | 8/8 |
| 440 | 144/144 | 8/8 |
| 1760 | 144/144 | 8/8 |
| 7040 | 144/144 | 8/8 |
| 14080 | 144/144 | 8/8 |

## Effets avec entrée sinusoïdale à 440 Hz

- **AD633** · Trois offsets de la modulante à 125 Hz. Comparer les bandes à 315 et 565 Hz et la réintroduction de la porteuse.
- **CD4069UB** · Trois résistances de contre-réaction avec paire MOS générique, pour comparer l’évolution du fuzz.
- **CD40106B** · Trois polarisations avec modèle de Schmitt à seuils hypothétiques. Observer les passages de seuil et la disparition des impulsions.
- **LM339** · Trois seuils d’un équivalent à collecteur ouvert.
- **CD4066B** · Trois rapports cycliques de commutation à 137 Hz avec résistance passante fixe.
- **Diodes silicium** · Une diode dans une branche et une, deux ou trois dans l’autre.
- **LM13700** · Trois couples courant de commande et polarisation des diodes du macromodèle National.
- **LM3900** · Trois amplitudes dans la reconstruction Norton.
- **PT2399** · Trois configurations d’un délai DSP inspiré de la puce avec des salves de sinus à 440 Hz. Le convertisseur et le bruit du PT2399 ne sont pas modélisés.

Chaque essai d’effet exporte un WAV à échelle commune à 48 et 96 kHz et un WAV à niveau apparié. Les cas emploient des amplitudes d’entrée adaptées à leur topologie et conservent les volts bruts dans les traces.

## Combinaisons encore ouvertes

- **Oscillateurs physiques** · Identifier des modèles ou relever les puces Signetics NE555/SE555, National LM555 et TI SA555/NA555. Comparer les six références du cahier des charges et les variantes soviétiques supplémentaires sur un même montage.
- **Signaux d’oscillateur** · Refaire les mêmes cellules avec la tension du condensateur, son mélange avec OUT, plusieurs rapports cycliques, RESET et CONT modulés, puis recâbler électriquement les couples et triplets à chaque fréquence.
- **Amplification** · Ajouter des tests en charge adaptée à la fiche, égaliser le niveau de sortie, croiser deux amplis dans les deux ordres, puis comparer les seuils en fonction de la température et de l’alimentation. Refaire le lot avec des modèles validés quand ils existent.
- **Effets** · Ajouter profondeur et fréquence de commande, niveau de mix, feedback et temps de récupération. Les tester avec le sinus témoin puis avec le condensateur du 555, le créneau et un signal réel.

Les PNG sont disponibles individuellement dans Drive. Les références de modèles existants figurent dans le dossier HAINEUX555.

## Incidents documentés

- matrice-cinq · (14080, 'deux-555', 'clair') · Command '[WindowsPath('%USERPROFILE%/AppData/Local/Programs/ngspice-47/Spice64/bin/ngspice_con.exe'), '-b', 'banc.cir']' timed out after 60 seconds
- matrice-cinq · (14080, 'deux-555', 'pousse') · Command '[WindowsPath('%USERPROFILE%/AppData/Local/Programs/ngspice-47/Spice64/bin/ngspice_con.exe'), '-b', 'banc.cir']' timed out after 60 seconds
- matrice-cinq · (14080, 'trois-555', 'pousse') · Command '[WindowsPath('%USERPROFILE%/AppData/Local/Programs/ngspice-47/Spice64/bin/ngspice_con.exe'), '-b', 'banc.cir']' timed out after 60 seconds
