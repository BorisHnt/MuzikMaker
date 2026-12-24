# HAINEUX555 — Banc astable bipolaire
## Prototype NE555 · ngspice 47
Le banc démarre, oscille et mesure les dix notes de A0 à A9. À 9 V, l’erreur de fréquence reste comprise entre −0,236 % et −0,208 %, avec un rapport cyclique proche de 52,26 %. Ces chiffres décrivent le modèle fonctionnel du banc. La caractérisation des six puces reste ouverte.

**Fichiers du prototype** · `astable-mesures.csv` contient les dix points. `HAINEUX555-netlists.zip` contient une netlist par fréquence et un contrôle de convergence à 14,08 kHz.

## Banc de référence
| Élément | Valeur |
|---|---:|
| Alimentation idéale | 9 V |
| Résistance VCC → décharge | 4,7 kΩ |
| Résistance décharge → condensateur | 47 kΩ |
| Charge de sortie | 100 kΩ ∥ 15 pF |
| Seuils du condensateur | VCC/3 et 2 VCC/3 |
| Résistance des interrupteurs fermés | 10 Ω |
| Condensateur de temporisation | 531,526 nF à 1,038 nF |
| Durée, pas maximal nominal | 16 périodes cibles, T/4000 |
| Mesures de niveau et courant | 8e à 16e période cible |

Le condensateur est initialisé à 0 V via `uic`. Le modèle utilise des interrupteurs hystérétiques pour la décharge et les deux états de sortie. L’entrée de commande, RESET, le courant de repos interne, les étages bipolaires et leur dépendance thermique restent à modéliser. Le courant affiché est le courant débité par la source dans ce montage simplifié.

```powershell
ngspice -b .\astable-440.cir
ngspice -b .\validation-14080-gear.cir
```

Pour la période, le banc relève deux fronts montants à 4,5 V. Pour la durée haute, il relève les premiers fronts montant et descendant après 5,1 périodes cibles, dans une fenêtre située avant le même créneau. Ce positionnement évite de décaler le comptage d’un cycle quand le solveur détecte différemment le front initial. Le pas est borné. Les mesures d’amplitude et de courant commencent après la mise en régime.

## Mesures
| Cible (Hz) | Simulé (Hz) | Rapport haut (%) |
|---:|---:|---:|
| 27,5 | 27,4429 | 52,2605 |
| 55 | 54,8820 | 52,2585 |
| 110 | 109,761 | 52,2546 |
| 220 | 219,483 | 52,2655 |
| 440 | 438,976 | 52,2616 |
| 880 | 877,942 | 52,2577 |
| 1 760 | 1 755,88 | 52,2572 |
| 3 520 | 3 511,75 | 52,2572 |
| 7 040 | 7 023,43 | 52,2572 |
| 14 080 | 14 046,6 | 52,2571 |

- À 440 Hz, le condensateur évolue entre 3,00057 V et 5,99962 V. Le courant moyen débité vaut 1,00082 mA.
- À 14 080 Hz, le passage à Gear avec un pas maximal divisé par quatre et RELTOL = 10⁻⁴ déplace la fréquence de 14 046,6 à 14 047,8 Hz. Le rapport haut passe de 52,2571 à 52,2611 %. Le minimum de sortie passe de −143 mV à environ −0,0006 mV. Le maximum passe de 9,142 à 9,008 V. La sensibilité des extrêmes empêche de les interpréter comme du ringing ou une caractéristique de la puce.
- Le démarrage observé résulte du condensateur initialisé à zéro et de l’alimentation déjà à 9 V. Une rampe réaliste avec RESET, une charge et une impédance d’alimentation définies est nécessaire pour qualifier le premier cycle et l’extinction.
- Les fronts électriques, le spectre mesuré, le jitter, la stabilité sur enregistrement long, la FM et la PWM restent à qualifier. Les interrupteurs idéalisés et le pas utilisé pour les mesures de période ne permettent pas de mesurer un slew rate de puce.

## Dossier documentaire des six puces
| Référence | Ce que la source permet d’établir | État du modèle |
|---|---|---|
| NE555 Signetics | Documentation d’époque commune NE/SE avec théorie, schéma et astable. [Brochure Signetics 1973](https://manuals.plus/m/319a194cd30be27824bb843c6df0dca472c9300d1c7dab055f2e86800ebc6953) | Confiance élevée dans le principe astable. Modèle local fonctionnel, faible confiance pour les imperfections physiques Signetics. |
| SE555 Signetics | Même documentation d’époque. Relever les limites par variante et suffixe du document historique. [Brochure Signetics 1973](https://manuals.plus/m/319a194cd30be27824bb843c6df0dca472c9300d1c7dab055f2e86800ebc6953) | Aucun modèle spécifique validé. |
| LM555 National Semiconductor | Le document repris par TI donne un schéma transistor par transistor. [SNAS548D](https://www.ti.com/lit/ds/symlink/lm555.pdf) | Base solide pour la topologie. Paramètres de procédé et parasites à identifier avant calage. Aucun modèle National spécifique validé. |
| SA555 Texas Instruments | Datasheet commune avec schéma fonctionnel, limites et paramètres de timing par grade. Plage SA −40 à +85 °C. [SLFS022](https://www.ti.com/lit/ds/symlink/ne555.pdf) | Confiance élevée dans les spécifications du grade. Aucun modèle propre au SA validé. |
| NA555 Texas Instruments | Plage NA −40 à +105 °C dans la table des conditions recommandées de la fiche commune. [SLFS022](https://www.ti.com/lit/ds/symlink/ne555.pdf) | Aucun modèle propre au NA validé. Un grade thermique ne suffit pas à démontrer une différence sonore. |
| КР1006ВИ1 | Fiche technique avec brochage, blocs et conditions. Contrôler le suffixe et le boîtier avant de transcrire les données. [Fiche 1006ВИ1](https://doc.platan.ru/pdf/datasheets/russia/1006VI1.pdf) | Confiance dans le brochage documenté. Provenance de procédé et modèle spécifique à établir. |

Un [sous-circuit NE555 tiers](https://github.com/cslammy/spice_models/blob/main/NE555.lib) fournit une piste BJT. Son attribution à un fabricant, ses paramètres et ses droits de réutilisation restent à vérifier. Les fiches sont référencées par liens. Les netlists fournies contiennent le modèle fonctionnel rédigé pour le projet, sans modèle constructeur incorporé. Aucune licence tierce n’est présumée à partir d’un téléchargement public.

Pour une reconstruction BJT, transcrire d’abord la topologie d’une source attribuée. Les inconnues à consigner incluent IS, BF, VAF, TF/TR, CJE/CJC, résistances de base et de substrat, parasites de boîtier, coefficients thermiques, appairage et sources de bruit. Caler au minimum les seuils, le courant de repos haut/bas, le VOH/VOL en charge, la tension de décharge, les fronts et le comportement hors régime. Chaque jeu de paramètres reste une hypothèse tant qu’il n’est pas confronté à des mesures.

## Campagne après acceptation d’un modèle physique
| Essai | Matrice et méthode |
|---|---|
| Astable | Mêmes R, C, charges et tensions pour chaque variante. Capturer V3, VC et −I(VDD). Extraire période, duty, niveaux, temps 10–90 % et 90–10 %, overshoot, asymétrie temporelle et spectre. Vérifier la convergence des fronts séparément de celle du pitch. |
| Température | −40, −20, 0, 25, 40, 60, 85, 100, 125 °C. Marquer chaque point conforme ou hors plage selon fiche et suffixe. Un modèle à interrupteurs fixes ne permet pas de conclure sur la dérive intrinsèque. |
| Alimentation | 5, 6, 9, 12, 15 V dans les plages permises. Injecter séparément chute, rampe, ripple à 50/60/100/120 Hz, bruit, impédance série et découplage. Mesurer bandes latérales, pertes de cycle, récupération et pop d’extinction. |
| Modulations | Injecter un sinus lent sur CONT via une impédance définie. Extraire fréquence instantanée et duty. Pour une PWM à fréquence fixe, utiliser une topologie déclenchée et mesurer son gain de modulation. |
| Monte-Carlo et vieillissement | Balayer ±1/5/10/20 % sur R et C avec tirages uniformes indépendants documentés et seed enregistrée. Tester ESR, fuite et contacts dans des profils séparés. Faire varier BF et seuils uniquement si présents. Les profils décrivent des perturbations électriques et n’impliquent aucune durée calendaire. |
| Bruit | `.noise` fournit des densités linéarisées autour du point de polarisation. Pour le jitter et le son, injecter en transitoire des sources limitées en bande, avec seed, densité et couplage définis. Consigner le bruit de phase et l’écart-type des périodes après contrôle du pas. |
| Acquisition | Conserver les échantillons adaptatifs bruts avec temps, volts et ampères. Pour FFT et audio, interpoler sur une grille régulière suffisamment dense, filtrer avant décimation, puis produire WAV 48/96 kHz avec une échelle V→FS commune. Rapporter DC, métriques et fenêtre à part. |

### Amplification
- **LM741** · Essai non-inverseur sur rails symétriques, avec contrôle du mode commun. TI liste un modèle PSpice. [Texas Instruments LM741](https://www.ti.com/product/LM741)
- **TL072** · Essai non-inverseur à gain équivalent et charge commune. La distribution ngspice contient des exemples TL072 dont l’entête et les droits restent à vérifier. [Texas Instruments TL072](https://www.ti.com/product/TL072)
- **NJM4558** · Essai non-inverseur sur rails symétriques. Nisshinbo propose un modèle SPICE. [Nisshinbo NJM4558](https://www.nisshinbo-microdevices.co.jp/en/products/operational-amplifier/spec/?product=njm4558)
- **LM386** · Essai à alimentation simple, gain nominal 20, charge typique 8 Ω et couplage de sortie. Adapter le gain d’entrée pour comparer à puissance ou amplitude de sortie égale. [SNAS545](https://www.ti.com/lit/ds/symlink/lm386.pdf)

Commencer par petits signaux AC et sinusoïdes cohérentes pour la réponse et la THD. Faire suivre par un palier, une rampe de niveau, une surcharge et une séquence de récupération. Pour les 24 associations envisagées, documenter atténuation, polarisation, alimentation et charge au lieu d’injecter directement le train d’impulsions 9 V dans chaque entrée. Les amplis et associations sont documentés pour préparation et restent à simuler.

## Passage au DSP
L’approximation idéale donne `T = ln(2) × (RA + 2 RB) × C` et `D = (RA + RB)/(RA + 2 RB) = 52,381 %`. À 440 Hz, l’écart face au banc est −1,024 Hz et −0,119 point de rapport cyclique. L’écart fréquentiel vaut environ −4 cents. Avec la résistance de décharge du modèle, l’équivalent de Thévenin au condensateur vaut `V∞ = 9 × Ron/(RA + Ron)` et `R = RB + (RA ∥ Ron)` pendant la décharge. Une évolution exponentielle séparée par état fournit un modèle DSP direct et explicable.

- **Oscillateur** · Deux états charge/décharge. Résoudre le temps de franchissement dans l’échantillon et ne traiter que le temps restant après le changement d’état. Pour la sortie carrée, appliquer un BLEP ou une autre méthode de limitation de bande aux fronts. Le condensateur exponentiel constitue une seconde sortie audio.
- **Spectre de référence analytique** · Pour un créneau idéal de rapport D, le rapport d’amplitude harmonique normalisé au fondamental vaut `|sin(nπD)|/(n|sin(πD)|)`. Au rapport simulé 52,26 %, H2 vaut environ −23 dBc. Il s’agit d’un repère analytique, avant mesure FFT et avant tout écrêtage. À 14,08 kHz, H2 dépasse Nyquist à 48 kHz. À 96 kHz, H2 et H3 sont dans la bande.
- **Paramètres exposables** · Accordage, duty, tension de contrôle, mélange condensateur/sortie, chute de rail, couplage de l’ondulation et profils de saturation. Garder les signatures de puce et les réglages de jitter conditionnés à des mesures.
- **Étages additionnels** · Filtre numérique pour la bande passante, non-linéarité asymétrique et limiteur de vitesse pour l’ampli, tables en tension/charge/température pour les écarts mesurés. Utiliser un modèle stochastique calibré pour le bruit et un WDF si l’interaction avec l’impédance de charge doit être conservée.

Le prototype livre les netlists et les mesures agrégées. Les traces temporelles, spectres CSV, métadonnées JSON, PNG et WAV restent à produire. Les différences sonores entre puces restent à établir avec des modèles attribués, une comparaison sur le même banc et, si possible, des captures de matériel.
