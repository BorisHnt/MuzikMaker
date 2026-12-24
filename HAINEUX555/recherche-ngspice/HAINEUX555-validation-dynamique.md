# HAINEUX555 — Patch Bay monolithique et validation DSP

**22 variantes monolithiques**, **3 reprises au pas fin**, **12 cas astables pour la comparaison DSP**, **9 points BJT hors calage** et **32 essais de crossover**. Ce sont des résultats de modèles sous ngspice 47 et d’approximations DSP comparées au solveur.

## 1. Trois timers, deux amplis, une seule simulation

Le réseau contient trois reconstructions comportementales dérivées du КР1006ВИ1, deux étages d’amplification paramétriques et un rail avec impédance série et découplage. L’étage 1 offre une entrée non-inversante, une entrée inversante et une contre-réaction. L’étage 2 modélise une zone morte et une limite de sortie. Son appel de courant est un proxy dépendant de l’amplitude. Les étages ne reproduisent pas les limites d’un ampli commercial déterminé. Aucune source individuelle n’est rejouée entre les étages.

A vise 440 Hz, B 448 Hz et C 55 Hz. Les patchs utilisent CONT, TRIG, THRES, RESET, DISCH, VCC, le retour de masse, les deux entrées de l’ampli et sa contre-réaction. La variante dite directe utilise une liaison de 10 Ω. Les fréquences du tableau sont des cadences de fronts à 4 V après 70 ms. Elles peuvent représenter des trains irréguliers. La proximité des fréquences ne certifie pas, à elle seule, une relation de phase fixe.

| Cas | A (Hz) | B (Hz) | C (Hz) | Rail min (V) | Sortie AC RMS (V) |
|---|---:|---:|---:|---:|---:|
| temoin | 439,429 | 447,775 | 54,886 | 8,567 | 2,872 |
| A-B-CONT-47k | 438,382 | 438,383 | 54,780 | 8,567 | 3,161 |
| A-B-CONT-4p7k | 438,512 | 438,511 | 54,753 | 8,566 | 3,164 |
| A-B-TRIG-res | 438,700 | 438,690 | 55,016 | 8,577 | 2,648 |
| A-B-TRIG-direct | 439,211 | 439,168 | 55,052 | 8,577 | 2,604 |
| A-B-RESET-res | 439,290 | 447,693 | 54,872 | 8,564 | 2,871 |
| A-B-RESET-cap | 439,419 | 447,732 | 54,879 | 8,567 | 2,871 |
| A-B-THRES-res | 439,052 | 439,022 | 54,988 | 8,577 | 2,650 |
| A-B-THRES-cap | 439,403 | 439,359 | 55,015 | 8,578 | 2,602 |
| A-B-DISCH-cap | 439,436 | 447,707 | 54,895 | 8,568 | 2,872 |
| A-B-VCC-cap | 439,376 | 447,776 | 54,873 | 8,566 | 2,867 |
| GND-retour-commun | 441,001 | 448,820 | 55,029 | 8,569 | 2,877 |
| AOP-1-plus | 439,419 | 445,975 | 54,892 | 8,568 | 2,815 |
| AOP-1-moins | 438,856 | 447,036 | 54,781 | 8,567 | 3,157 |
| AOP-1-feedback | 439,013 | 447,576 | 54,926 | 8,568 | 2,864 |
| AOP-2-vers-C-CONT | 439,622 | 448,161 | 127,003 | 8,568 | 2,888 |
| boucle-A-B-C-amplis | 354,594 | 354,594 | 118,198 | 8,565 | 3,156 |
| rail-mou | 449,236 | 448,846 | 64,266 | 7,270 | 2,502 |
| rail-mou-boucle | 351,849 | 351,849 | 54,697 | 7,257 | 2,688 |
| crossover-0 | 439,445 | 447,763 | 54,893 | 8,567 | 2,885 |
| crossover-150mV | 439,558 | 447,792 | 54,892 | 8,568 | 2,847 |
| crossover-350mV | 439,489 | 447,874 | 54,899 | 8,569 | 2,788 |

### Vérification numérique et choix de patch

Le retour OUT de l’ampli 2 → CONT de C fait passer C de 54,89 à 127,00 Hz au pas maximal de 2 µs. Au pas maximal de 0,5 µs, on observe 54,87 et 126,87 Hz. Les comptages de C restent respectivement 6 et 14 aux seuils 3, 4 et 5 V sur la fenêtre analysée. Dans la boucle A–B–C–amplis, le couple A/B ralentit vers 354,36 Hz au pas fin tandis que C passe à 118,12 Hz. Ces mesures rendent les deux patchs intéressants à écouter, avec une dépendance résiduelle au modèle.

Les essais RESET, DISCH et VCC de faible couplage changent peu le régime dans ce montage. Ils servent de témoins. Le rail mou et le retour de masse ont des bancs séparés. Les amplitudes et fréquences de traces demeurent des résultats électriques, et la comparaison d’écoute est accompagnée d’une version à niveau apparié.

## 2. Modèle DSP d’oscillateur avec CONT dynamique

Le modèle numérique suit la tension du condensateur. Il utilise un RC exponentiel par état, une résistance de décharge de 10 Ω et les seuils CONT et CONT/2. Les deux états ont les mêmes paramètres que la référence fonctionnelle. Les cas testent trois fréquences et quatre trajectoires CONT, jusqu’à 1,2 V crête. Les cas modulés ne servent pas à ajuster les coefficients.

Trois variantes sont confrontées aux traces ngspice : basculement au prochain échantillon, interpolation linéaire du franchissement et localisation de la racine dans le pas. La recherche de racine en 16 itérations est une référence de validation hors ligne. Son coût temps réel et son anti-aliasing dans le VST restent à mesurer. Les WAV de comparaison placent ngspice à gauche et le modèle à droite.

| Cas à 7040 Hz sans modulation | Écart de fréquence (Hz) | P95 erreur de front (µs) |
|---|---:|---:|
| Arrondi à 192 kHz | -403,211 | 5440,742 |
| Interpolation à 192 kHz | -2,416 | 30,466 |
| Racine à 192 kHz | -0,062 | 0,829 |

La résolution par racine donne un écart absolu de fréquence moyenne d’au plus 0,074 Hz sur les fenêtres comparées. Les fronts arrondis et interpolés sont extraits du signal échantillonné. Les fronts résolus sont issus des instants d’événement. Les fenêtres P95 écartent les bords pour la variante à racine. Les fréquences proches ne garantissent pas des spectres ou fronts identiques.

Pour le modèle BJT tiers, un simple facteur de fréquence calé à 440 Hz et testé sans recalage sur neuf cibles laisse jusqu’à 31,86 cents d’erreur à 14080 Hz. Il faut une dépendance au régime ou à la fréquence pour transférer ce modèle. Ce contrôle n’utilise aucune mesure de puce physique.

## 3. Crossover sur transistors complémentaires

Deux émetteurs suiveurs génériques NPN/PNP sous ±9 V, avec une résistance d’émetteur de 0,33 Ω par branche. Balayage à 440 Hz sur quatre polarisations, quatre niveaux et deux charges. THD H2–H10 sur huit périodes. Les points sous 1 mV de fondamentale n’ont pas de THD calculée. Les modèles génériques, la polarisation par base et les charges font partie de la définition du test.

| Polarisation par base | Fondamentale (V crête) | THD (%) | Courant repos rail + (mA) |
|---:|---:|---:|---:|
| 0,0000 | 0,2165 | 49,1506 | 0,0000 |
| 0,4200 | 0,6553 | 14,4683 | 0,0001 |
| 0,5500 | 0,8096 | 6,1938 | 0,0192 |
| 0,6300 | 0,9062 | 1,8027 | 0,4216 |

Pour le VST, un réglage de polarisation peut ouvrir ou refermer la distorsion au passage par zéro. Comparer les traces à niveau apparié est nécessaire pour dissocier le changement de timbre de la hausse de niveau. Les WAV du banc crossover sont à échelle commune.

## Livrables

Trois archives rassemblent les netlists, CSV, scripts et résultats par campagne. L’archive Écoutes rassemble les WAV et les CSV de repérage. Les PNG individuels sont dans Images PNG. Les netlists de ces trois bancs sont autonomes. La validation hors calage BJT réutilise les traces de la campagne précédente.
