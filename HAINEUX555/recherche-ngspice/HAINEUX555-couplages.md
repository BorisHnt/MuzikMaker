# HAINEUX555 — Couplages de 555 et cascades d’amplis

**24 variantes, 72 WAV, 24 graphiques.** Les montages ont été simulés dans ngspice 47. Chaque variante contient deux WAV à échelle commune de 16 V crête par pleine échelle et une écoute 48 kHz à niveau apparié. Les traces restent en volts. Le fichier index.csv rassemble les métriques et les paramètres.

## Deux et trois 555

A et B sont accordés nominalement à 440 et 448 Hz. Les liaisons transmettent une composante alternative de la sortie d’un timer à CONT de l’autre via un condensateur de 100 nF et une résistance série. Le troisième timer, quand il est présent, ajoute une modulation et parfois une boucle. La piste d’écoute utilise le mélange des sorties. Les traces donnent aussi les tensions CONT et, pour les variantes à trois timers, la sortie du troisième.

| Cas | A (Hz) | B (Hz) | C (Hz) | Cohérence de phase A/B |
|---|---:|---:|---:|---:|
| 555x2-A-vers-B-faible | 436,47 | 436,47 | — | 1,000 |
| 555x2-A-vers-B-fort | 436,46 | 436,46 | — | 1,000 |
| 555x2-AB-bidirectionnel | 350,20 | 350,20 | — | 1,000 |
| 555x2-reference | 436,46 | 444,36 | — | 0,126 |
| 555x3-boucle-ABC | 394,52 | 394,52 | 130,36 | 0,987 |
| 555x3-C-vers-B | 436,53 | 436,52 | 54,65 | 0,896 |
| 555x3-modulation-croisee | 373,24 | 363,16 | 36,77 | 1,000 |
| F-555x2-A-vers-B-faible | 439,00 | 439,00 | — | 1,000 |
| F-555x2-A-vers-B-fort | 439,01 | 439,01 | — | 1,000 |
| F-555x2-AB-bidirectionnel | 340,51 | 340,51 | — | 1,000 |
| F-555x2-reference | 439,00 | 446,98 | — | 0,123 |
| F-555x3-boucle-ABC | 397,48 | 397,35 | 141,79 | 0,992 |
| F-555x3-C-vers-B | 439,00 | 439,32 | 54,87 | 0,976 |
| F-555x3-modulation-croisee | 332,61 | 332,62 | 36,92 | 1,000 |

Les variantes préfixées F utilisent un modèle fonctionnel astable à interrupteurs. Les autres variantes de ce tableau utilisent le sous-circuit BJT tiers. La cohérence de phase mesure la concentration circulaire des positions des fronts de B entre deux fronts de A, sur la fenêtre après 80 ms. Les bancs BJT courts utilisent une trace de 181 ms et des écoutes de 180 ms pour limiter le coût des trois sous-circuits. Proche de 1, elle indique une phase assez fixe sur cet extrait. Une fréquence presque commune et une cohérence élevée dans cette fenêtre restent des observations sur une trace finie. Le modèle BJT tiers ne permet pas d’attribuer ce comportement à un NE555 d’un fabricant ou d’un lot précis.

Dans le modèle BJT tiers, la liaison A vers B de 47 kΩ fait coïncider les deux fréquences autour de 436,47 Hz. La liaison dans les deux sens à 10 kΩ déplace leur fréquence commune vers 350,20 Hz. Le modèle fonctionnel donne lui aussi un ralentissement dans ce cas, avec une fréquence commune autour de 340,51 Hz. La différence de valeur entre modèles reste significative.

Comparer d’abord le cas de référence au couplage unidirectionnel, puis au couplage bidirectionnel. Comparer ensuite le montage à trois timers avec C vers B à la boucle ABC. Les CSV permettent d’isoler lequel des timers change de période et les WAV d’entendre le résultat du mélange.

## Cascades d’amplis

LM741 et TL072 sont essayés dans les deux ordres, avec un gain de 20 pour le LM741 et de 5 pour le TL072. Le produit des gains visés est donc identique. Un signal à deux tons 440 et 7 040 Hz sert à comparer la marge dynamique. Un train d’impulsions rejoué sert à observer les fronts. Les traces gardent le noeud entre les étages.

| Cas | Sortie AC RMS (V) | Crête AC (V) | Raie 7 040 Hz (V crête) | Raie 6 600 Hz (V crête) | Raie 7 480 Hz (V crête) |
|---|---:|---:|---:|---:|---:|
| 555-TL072-LM386-Drive0.015 | 0,456 | 0,919 | — | — | — |
| 555-TL072-LM386-Drive0.055 | 1,672 | 3,010 | — | — | — |
| LM741-TL072-deux-tons-V0.04 | 1,990 | 3,970 | 1,980 | 0,000 | 0,000 |
| LM741-TL072-deux-tons-V0.18 | 8,318 | 13,569 | 8,235 | 0,028 | 0,028 |
| LM741-TL072-train-555-V0.18 | 13,401 | 13,951 | — | — | — |
| TL072-LM741-deux-tons-V0.04 | 1,989 | 3,970 | 1,979 | 0,000 | 0,000 |
| TL072-LM741-deux-tons-V0.18 | 8,173 | 13,916 | 7,836 | 0,006 | 0,005 |
| TL072-LM741-train-555-V0.18 | 13,527 | 14,380 | — | — | — |
| 555x2-rejeu-TL072-LM386 | 1,115 | 1,738 | — | — | — |
| 555x3-rejeu-TL072-LM386 | 1,091 | 1,736 | — | — | — |

Les raies indiquées sont celles mesurées autour du ton aigu, sans attribution exclusive à un mécanisme de non-linéarité. Les essais TL072 puis LM386 emploient un condensateur de liaison, une charge de 8 Ω et une atténuation explicite entre étages.

## Montages hybrides

La simulation monolithique des timers et des amplis a dépassé le délai de calcul par cas. Les montages hybrides rejouent les instants de transition mesurés et les deux plateaux de tension des timers A et B, avec des fronts fixés à 2 µs. La somme entre dans le TL072 puis le LM386. Le troisième timer module CONT de B. Son signal ne passe pas directement dans le mélange. Le gain et la charge des amplis sont communs aux deux replays.

Les quatre modèles tiers déjà utilisés dans le projet restent des sous-circuits externes des bancs. Pour les rejouer, placer ne555-tiers.lib, TL072.301, LM386.sub et lm741/lm741.lib dans campagne/modeles-locaux et lancer ngspice 47 depuis le dossier du banc. Les versions et sources sont indiquées dans le rapport de campagne. Les PNG sont dans le dossier Images PNG, individuellement.
