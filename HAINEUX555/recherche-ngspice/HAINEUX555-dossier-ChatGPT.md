# HAINEUX555 — Dossier de reprise pour ChatGPT

## État de la campagne
41/41 nouveaux cas exportés. Les anciennes archives sont conservées. Les WAV sont en 48 kHz, à échelle commune de 12 V crête par pleine échelle, avec retrait du continu.

Le NE555 BJT utilisé est un modèle tiers non attribué à un fabricant. Le КР1006ВИ1 utilise une reconstruction fonctionnelle. Les variantes Signetics NE555/SE555, National LM555 et TI SA555/NA555 restent à identifier ou mesurer. Aucun écart par fabricant ne se déduit des résultats actuels.

## Travaux à réutiliser
- Matrice cinq fréquences · 720 cas d’enveloppe, 40 contrôles par macromodèle et 27 essais d’effets.
- Couplages 555 et amplis · trois timers, deux étages, boucles CONT et relecture entre bancs.
- Rail et masse partagés · sag, découplage, limitation de courant et salve LM386.
- Ponts virtuels · CAP, DISCH, CONT, VCC, OUT et RESET.
- Validation numérique · surcharge et récupération, vérification TRIG/THRES et verrouillage.

## Couverture des 27 phénomènes
| Statut | Phénomènes |
|---|---|
| Déjà simulés sur un banc identifié | Voltage sag, Current starvation, Supply coupling, Cross-feedback, Capacitive feedback, Capacitive coupling, Capacitor leakage, Threshold injection, Ground noise, Ground bounce, Component short, Diode clipping, Slew rate limiting, Saturation recovery |
| Nouveaux scénarios de principe | Dielectric absorption, Threshold drift, Discharge interference, Contact glitch, Floating input, Body contact, RF pickup, Mains hum 50/60, Flicker noise, Popcorn noise |
| Partiels | DC offset enregistré, balayage dédié à faire. Thermal noise via analyses .noise précédentes et bruit blanc injecté ici, sans assigner de niveau intrinsèque au timer. Crossover distortion à isoler dans un étage push-pull calibré. |

Les cas absorption, entrée canal à haute impédance et contact corporel emploient des RC hypothétiques. La RF passe par une diode générique, ce qui explore un mécanisme de détection. Les sources 1/f et popcorn sont synthétiques, sans calibration de bruit de puce. Le cas combiné inclut absorption, faux contact et secteur. La dispersion de période décrit la fenêtre simulée, sans attribution à du jitter intrinsèque.

## Circuit Lab
- **TEMPERATURE** agit sur la température ngspice du modèle BJT tiers, à −40 / 25 / 125 °C. Faute de grade identifié, les extrêmes restent expérimentaux.
- **AGING** à 0 / 50 / 100 % modifie R, C, ESR et fuite. Ces lois sont des scénarios, sans âge en années.
- **QUALITY** à 0 / 50 / 100 % ajoute des écarts de composants avec la seed 555, et change le découplage, l’impédance du rail et le ripple. À 100 %, aucune perturbation QUALITY n’est ajoutée.
- Les 27 combinaisons croisant les macros partagent les mêmes tirages sous-jacents. La localisation par composant, l’appairage des transistors, les effets de température sur l’ampli et les lois de vieillissement du bruit restent à implémenter.

## Patch Bay et DSP
Priorité d’écoute : déclenchements manqués et redémarrage par pont ou contact, rétroaction sur CONT, puis interaction rail partagé. Conserver les états du condensateur, du rail et des comparateurs pour garder une cause électrique commune. Représenter les défauts intermittents par un interrupteur et une source d’événements reproductible. Les entrées +/− des AOP et leurs réseaux de contre-réaction restent à croiser avec les trois timers dans une simulation monolithique.

Le comparatif DSP existant comporte 20 lignes. Il compare le calcul de Thévenin au banc ngspice. Les nouvelles interactions RF, bruit et rail ne disposent pas encore d’une approximation DSP appariée et validée.

## Nouveaux résultats
| Cas | Fréquence apparente | Duty (%) | RMS AC (V) |
|---|---:|---:|---:|
| temoin | 436.462 | 52.082 | 3.972 |
| absorption | 435.246 | 52.084 | 3.972 |
| flottant | 436.491 | 52.082 | 3.972 |
| contact-corps | 436.484 | 52.082 | 3.972 |
| contact-glitch | 368.365 | 57.003 | 3.903 |
| RF | 436.400 | 52.081 | 3.972 |
| seuil-decale | 414.618 | 54.508 | 3.957 |
| decharge-injection | 436.349 | 52.096 | 3.972 |
| hum-50 | 436.489 | 52.082 | 3.972 |
| hum-60 | 436.493 | 52.083 | 3.972 |
| white | 436.768 | 52.076 | 3.972 |
| flicker | 436.627 | 52.079 | 3.973 |
| popcorn | 436.503 | 52.082 | 3.972 |
| combine | 368.305 | 56.986 | 3.906 |
| T-40-A0-Q0 | — | — | 0.135 |
| T-40-A0-Q50 | 520.027 | 52.207 | 3.897 |
| T-40-A0-Q100 | 436.790 | 52.139 | 3.926 |
| T-40-A50-Q0 | — | — | 0.136 |
| T-40-A50-Q50 | 1111.302 | 42.905 | 3.891 |
| T-40-A50-Q100 | 743.460 | 48.309 | 3.919 |
| T-40-A100-Q0 | 6752.293 | 40.271 | 3.860 |
| T-40-A100-Q50 | — | — | 0.067 |
| T-40-A100-Q100 | 1513.928 | 53.600 | 3.902 |
| T25-A0-Q0 | — | — | 0.135 |
| T25-A0-Q50 | 519.656 | 52.152 | 3.943 |
| T25-A0-Q100 | 436.474 | 52.085 | 3.972 |
| T25-A50-Q0 | 1494.336 | 40.837 | 3.930 |
| T25-A50-Q50 | — | — | 0.067 |
| T25-A50-Q100 | 690.208 | 50.966 | 3.966 |
| T25-A100-Q0 | — | — | 0.136 |
| T25-A100-Q50 | — | — | 0.067 |
| T25-A100-Q100 | 1758.144 | 47.072 | 3.948 |
| T125-A0-Q0 | — | — | 0.135 |
| T125-A0-Q50 | — | — | 0.067 |
| T125-A0-Q100 | 436.022 | 52.007 | 4.047 |
| T125-A50-Q0 | — | — | 0.135 |
| T125-A50-Q50 | — | — | 0.067 |
| T125-A50-Q100 | 648.124 | 53.501 | 4.040 |
| T125-A100-Q0 | — | — | 0.135 |
| T125-A100-Q50 | — | — | 0.067 |
| T125-A100-Q100 | 1630.863 | 49.375 | 4.023 |

Les traces contiennent OUT, CONDENSATEUR, CONT, VCC et courant source. Les spectres sont des FFT fenêtrées. Les seuils de détection fixes peuvent manquer des fronts quand l’amplitude chute. La THD est réservée aux essais périodiques adaptés de la campagne précédente.

Pour rejouer les netlists, utiliser ngspice 47 avec le fichier ne555-tiers.lib dans campagne/modeles-locaux. Scripts et modèles tiers sont référencés dans les archives existantes.

## Sélection pour le VSTi

1. **Faux contact sur CAP** · Premier choix pour un bouton momentané. Exposer durée, récurrence et résistance du pont. Le test utilise 150 µs toutes les 11 ms, avec un pont de 1 kΩ. La dispersion de période passe d’environ 0,25 à 773 µs. La fréquence moyenne de fronts ne décrit pas une note stable.
2. **Courant injecté sur CONT** · Premier choix pour un réglage continu d’accord et de duty. À 80 µA sur ce modèle, la fréquence passe de 436,46 à 414,62 Hz et le duty de 52,08 à 54,51 %. Vérifier la plage et la polarité avant de définir le contrôle final.
3. **Absorption diélectrique** · Effet plus discret au point testé, avec une branche de 2 MΩ et 1 nF. La fréquence passe à 435,25 Hz. Tester plusieurs constantes de temps sur le démarrage et le relâchement.
4. **RF, contact corporel, secteur et entrée flottante** · Les changements d’accord moyen restent faibles dans ces montages. Les données servent de témoins avant d’augmenter le couplage ou d’étudier la démodulation.

La comparaison de Thévenin existante fournit un point de départ pour le DSP. Le modèle d’état du VSTi peut ajouter les constantes RC, des seuils modulés et des événements de contact. Son erreur reste à mesurer sur les nouvelles traces.