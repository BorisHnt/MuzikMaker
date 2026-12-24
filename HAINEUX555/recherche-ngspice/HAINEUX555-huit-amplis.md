# HAINEUX555 — Les huit références restantes

Les huit références ont été passées dans ngspice 47 avec des enveloppes comportementales originales. Les résultats évaluent les conséquences d’un jeu de paramètres documentaire ou d’un scénario explicite. Ils ne constituent pas une mesure de la distorsion réelle du silicium, du bruit, de la stabilité sous charge capacitive ni du temps de récupération réel.

Les huit graphiques sont disponibles en PNG individuels dans le dossier Drive **Images PNG**, avec les oscillogrammes précédents. L’archive de données contient les netlists autonomes, les CSV et le script Python. Les PNG restent hors de l’archive.

## Résultats à 14,08 kHz

Le gain demandé vaut 20. La cible grand signal est de 5 V crête, sauf pour le SC1403-0 à ±1,65 V, testé à 0,6 V crête. Les sept AOP passent également un essai à 440 Hz, une réponse AC et un palier. Le К174УН7 est testé à 1 kHz dans 4 Ω, selon sa fonction d’amplificateur de puissance.

| Profil | Sortie demandée (V crête) | Fondamental (V crête) | THD calculée (%) | Gain à 20 kHz (dB) |
|---|---:|---:|---:|---:|
| К140УД7 | 5,0 | 4,153 | 8,1302 | 25,37 |
| TP2261 | 5,0 | 4,984 | 0,0000 | 25,96 |
| BA4558 | 5,0 | 4,950 | 0,0000 | 25,85 |
| NJM2068 | 5,0 | 5,000 | 0,0000 | 26,02 |
| NJM4580 | 5,0 | 4,999 | 0,0000 | 26,02 |
| FDOA-01 scenario-1 | 5,0 | 4,812 | 0,0000 | 25,37 |
| FDOA-01 scenario-2 | 5,0 | 4,997 | 0,0000 | 26,01 |
| SC1403-0 scenario-1 | 0,6 | 0,599 | 0,0000 | 26,00 |
| SC1403-0 scenario-2 | 0,6 | 0,599 | 0,0000 | 26,00 |

Une sinusoïde de 5 V crête à 14,08 kHz demande environ 0,442 V/µs au passage par zéro. Une pente plafonnée à 0,3 V/µs, comme dans le profil К140УД7, permet donc d’explorer l’arrondissement et la déformation des aigus à fort niveau. Les profils rapides servent de comparaison sur ce stimulus. Le calcul de THD utilise H2 à H10 sur huit périodes. Les chiffres très faibles du modèle à un pôle ne constituent pas des spécifications de THD+N.

## К174УН7, étage de puissance dans 4 Ω

| Entrée (V crête) | Fondamental (V crête) | Puissance moyenne simulée (W) | THD calculée (%) |
|---:|---:|---:|---:|
| 0,05 | 0,998 | 0,125 | 0,000 |
| 0,30 | 5,990 | 4,486 | 0,000 |
| 0,45 | 7,024 | 6,312 | 15,262 |

L’enveloppe borne la tension à ±6 V autour de la mi-alimentation. Cette valeur dérive de 4,5 W dans 4 Ω pour un sinus. La puissance moyenne d’un signal écrêté peut dépasser cette valeur dans le modèle à limiteur, qui ne contient ni protection thermique, ni limitation de courant de sortie. Le gain fermé 20 et le pôle de 20 kHz sont des réglages de banc. La capacité de sortie de 1 500 µF est reprise du montage publié. La courbe donne le comportement du montage sous cette hypothèse, sans attribuer son seuil ou sa forme de clipping à la puce physique. [Fiche avec schéma interne](https://datasheet4u.com/pdf-down/K/1/7/K174UN7-ETC2.pdf) · [Montage d’application](https://gatchina.pw/datasheets/микросхемы/174/174УН7.pdf)

## Origine des paramètres

| Référence | Paramètres repris | Hypothèses et portée |
|---|---|---|
| К140УД7 | Gain en boucle ouverte 30 000, pente 0,3 V/µs, excursion ±10,5 V sous 2 kΩ. | GBW 1 MHz retenue comme hypothèse de banc. Le modèle ne transpose pas le LM741. [Série 140](https://ecworld.ru/support/ssf/K140.htm) · [Fiche](https://radio-hobby.org/uploads/datasheets/k/k140ud7.pdf) |
| TP2261 | 3,5 MHz, 15 V/µs, gain ouvert typique 120 dB, marge modélisée de 0,2 V par rapport aux rails sous 10 kΩ. | Excursion transposée à ±15 V. Le gain élevé en boucle et le pole unique ne reproduisent pas l’entrée en mode commun, l’asymétrie sous 2 kΩ ou la vraie récupération de surcharge. [3PEAK](https://static.3peak.com/res/doc/ds/Datasheet_TP2261-TP2262-TP2264.pdf) |
| BA4558 | 1 V/µs et ±14 V sous 10 kΩ selon la fiche ROHM consultée. Gain ouvert de 100 dB lu sur la courbe. | GBW de 2 MHz comme valeur de travail. [Fiche ROHM](https://media.digikey.com/pdf/Data%20Sheets/Rohm%20PDFs/ba4558%5B1%5D.pdf) |
| NJM2068 | 27 MHz, 6 V/µs, 120 dB et ±13,5 V sous 2 kΩ. | Enveloppe calée sur les valeurs typiques. Le modèle Nisshinbo et son bruit propre ne sont pas représentés. [Fiche NJM2068](https://media.digikey.com/pdf/Data%20Sheets/NJR%20PDFs/NJM2068.pdf) |
| NJM4580 | 15 MHz, 5 V/µs, 110 dB et ±13,5 V sous 2 kΩ. | Même protocole que pour le NJM2068. Une charge de 2 kΩ est fixe et la résistance de sortie interne n’est pas identifiée. [Fiche NJM4580](https://media.digikey.com/pdf/Data%20Sheets/NJR%20PDFs/NJM4580.pdf) |
| FDOA-01 | Étage d’entrée JFET appairé, polarisation par LED et alimentation choisie à ±15 V dans la plage publiée. | Les scénarios (1 MHz, 0,5 V/µs) et (10 MHz, 15 V/µs), avec excursion ±12 V, sont des hypothèses. Ils illustrent la sensibilité à un schéma et à des paramètres encore inconnus. [Floatia Designs](https://floatia-designs.blogspot.com/p/fdoa-01.html) |
| SC1403-0 | ±1,65 V, 32 MHz au seuil indiqué, 70 V/µs et gain 80 dB au seuil indiqué. | Deux marges de sortie hypothétiques (±1,0 et ±1,45 V) sous 10 kΩ. Elles ne représentent pas séparément les deux canaux. Le canal à polarisation externe d’environ 33 kΩ exige des mesures de biais pour être modélisé. [Catalogue SCL, p. 55 du PDF](https://www.scl.gov.in/pdf/SCL%20Glance%20book-2024.pdf#page=55) |

Les AOP partagent un pôle dominant, une limitation de pente et une borne de sortie. Le palier montre la réaction de cette implémentation à la surcharge. Le terme de retour hors excursion est numérique et implique que le délai de récupération du tracé n’est pas une donnée constructeur.
