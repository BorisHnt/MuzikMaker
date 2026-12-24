# HAINEUX555 — Ponts résistifs virtuels

Six paires de nœuds, trois résistances (100 Ω, 1 kΩ, 10 kΩ). Le pont ferme de 20 à 36 ms. Le timer est la reconstruction comportementale du КР1006ВИ1 à 9 V, avec une cible de 440 Hz. RESET a un pull-up de 10 kΩ. Les WAV sont à gain commun.

| Cas | Fronts pendant (14 ms) | Fréquence pendant | Premier front après ouverture (ms) | Pic pont (mA) |
|---|---:|---:|---:|---:|
| CONT-GND-100R | 7 | 776.186 | 2.936 | 2.459 |
| CONT-GND-1000R | 10 | 800.842 | 2.684 | 4.089 |
| CONT-GND-10000R | 8 | 560.607 | 2.245 | 0.577 |
| CAP-GND-100R | 0 | — | 2.965 | 15.250 |
| CAP-GND-1000R | 0 | — | 2.936 | 5.149 |
| CAP-GND-10000R | 0 | — | 2.665 | 0.577 |
| CAP-DISCH-100R | 153 | 10929.479 | 1.293 | 52.043 |
| CAP-DISCH-1000R | 92 | 6563.759 | 1.150 | 5.885 |
| CAP-DISCH-10000R | 29 | 2047.704 | 1.635 | 0.597 |
| OUT-CONT-100R | 1 | — | 0.054 | 59.786 |
| OUT-CONT-1000R | 2 | 138.153 | 1.477 | 7.468 |
| OUT-CONT-10000R | 4 | 287.741 | 0.001 | 0.648 |
| OUT-RESET-100R | 0 | — | 2.965 | 0.880 |
| OUT-RESET-1000R | 7 | 439.299 | 1.109 | 0.808 |
| OUT-RESET-10000R | 7 | 439.299 | 1.109 | 0.445 |
| DISCH-VCC-100R | 6 | 409.777 | 0.056 | 81.656 |
| DISCH-VCC-1000R | 7 | 452.212 | 0.655 | 8.892 |
| DISCH-VCC-10000R | 7 | 445.762 | 0.875 | 0.897 |

La fréquence exige au moins deux fronts à 4,3 V. Un pin maintenu haut, bas ou sous le seuil peut donc donner zéro front. Le courant de pont est une estimation du macromodèle. La sortie comportementale ne simule ni protection ni courant de court-circuit réel.

Dans le Patch Bay, représenter le pont comme une liaison bidirectionnelle avec résistance, état momentané ou maintenu et durée. Commencer par les nœuds CAP, CONT, DISCH, OUT, RESET et la masse. Le cas DISCH–VCC est un défaut à explorer en simulation.
