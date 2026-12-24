# HAINEUX555 — КР1006ВИ1, reconstruction ALFA

## Référence soviétique du cahier des charges

Le **КР1006ВИ1** (KR1006VI1) est le timer soviétique demandé. La fiche du fabricant ALFA à Riga l’identifie par le TU бК0.348.685 et documente le brochage DIP-8, le diviseur de 3 × 5 kΩ, les seuils à ⅓ et ⅔ du rail, ainsi que l’alimentation de 5 à 15 V. La micrographie du die marqué 1006И1 montre un dessin propre au spécimen étudié. Elle ne donne pas les paramètres de procédé. [ALFA DS9609](https://www.quartz1.com/price/PIC/411N0034116.pdf) · [Micrographie de Richi’s Lab](https://www.richis-lab.de/555_36.htm)

La comparaison de la famille peut être étendue au КР1087ВИ2, associé à l’usine de semi-conducteurs de Minsk et donné comme équivalent 555 dans les catalogues. La documentation recense aussi le КР1087ВИ3 double et le КР1087ВИ1 quadruple, ainsi que le КР1441ВИ1 CMOS. Ces références sont hors du banc à six timers bipolaires convenu et restent à qualifier individuellement. [Catalogue série 1087](https://ecworld.ru/support/ssf/K1087.htm) · [КР1087ВИ2](https://ic-info.ru/mikroskhemy/6386/) · [Comparatif de la famille](https://djvu.online/file/dkPEgUWnmvseP)

## Reconstruction ngspice 47

Le sous-circuit original livré utilise les deux entrées séparées, une bascule, RESET, la broche CONT, le transistor de décharge représenté par un interrupteur et une sortie de Thévenin. Les plateaux à faible charge et les 10 Ω de sortie sont repris de la description fonctionnelle. Les 10 Ω de décharge et la constante interne de 47 ns sont des hypothèses. Le modèle ne représente ni les paramètres BJT, ni la dérive thermique, ni le bruit, ni la limitation de courant de sortie. Le courant de rail exporté est partiel car la source comportementale de sortie possède sa propre alimentation idéale. [Fiche technique de la famille 1006ВИ1](https://doc.platan.ru/pdf/datasheets/russia/1006VI1.pdf)

La priorité de **THRES sur TRIG** lorsque les deux comparateurs sont actifs est indiquée par le manuel de Shustov et al. La simulation de vérification impose TRIG à 0 V et THRES à 9 V. À 45 µs, la sortie calculée est de **0,100 V** avec THRES prioritaire et de **8,499 V** dans le même banc avec TRIG prioritaire. RESET est inactif pendant cette fenêtre. L’essai vérifie l’implémentation de la règle et le cas de conflit. Il faudra encore reproduire l’essai sur des exemplaires physiques et distinguer les fabricants. [Shustov et al., section sur les timers](https://djvu.online/file/jIeHgaxy8AOxE)

## Dix notes simulées

Banc à 9 V, RA = 4,7 kΩ, RB = 47 kΩ, charge 100 kΩ ∥ 15 pF, découplage CONT de 10 nF. Dans l’astable classique, TRIG et THRES sont reliés au même condensateur. Avec les seuils nominaux, les deux comparateurs ne peuvent être actifs simultanément. La priorité se prête davantage à un mode monostable, à la PWM déclenchée et au retriggering qu’à une signature permanente du générateur de créneaux.

| Cible (Hz) | Simulé (Hz) | Duty haut (%) |
|---:|---:|---:|
| 27,5 | 27,447 | 52,263 |
| 55 | 54,905 | 52,260 |
| 110 | 109,770 | 52,262 |
| 220 | 219,592 | 52,265 |
| 440 | 439,132 | 52,259 |
| 880 | 877,903 | 52,261 |
| 1760 | 1755,664 | 52,261 |
| 3520 | 3510,685 | 52,261 |
| 7040 | 7019,007 | 52,261 |
| 14080 | 14027,425 | 52,259 |

Le ZIP comprend les netlists autonomes, le sous-circuit réutilisable, le test de priorité, les traces CSV, les spectres, les métadonnées, les PNG et les WAV 48/96 kHz avec le même gain de conversion que la campagne. Les simulations décrivent la reconstruction comportementale. Aucun modèle SPICE constructeur validé n’a été trouvé pour ce composant. L’étape de validation matérielle serait de capturer le conflit TRIG–THRES, les niveaux sous charge, le courant de décharge et les fronts sur un ALFA identifié, puis sur un КР1087ВИ2 identifié.
