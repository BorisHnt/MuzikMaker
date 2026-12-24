# HAINEUX555 — Circuit bending et détournements

**26 variantes rendues, 78 WAV.** Les cinq familles analogiques utilisent ngspice 47. Le retard à horloge variable est un prototype DSP inspiré du PT2399. Chaque résultat est référencé par le même nom dans les tableaux, les WAV, les traces et les PNG.

## À écouter en premier

- **Double КР1006ВИ1 → LM13700** · Comparer P0 et P1, puis M0.8 aux deux courants I50u et I500u. P0 est le contrôle de comparaison à TRIG prioritaire. P1 applique la règle THRES prioritaire de la reconstruction.
- **Commutateur 137 Hz** · Comparer D50, D20 et Mix0.6. Réduire le duty fait changer les bandes latérales. Réinjecter une part de signal direct avec le mélange fait ressortir la porteuse.
- **Diodes 1p/3n** · Comparer au 1p/1n. L’asymétrie du transfert rend le signal non antisymétrique, ce qui laisse apparaître des harmoniques paires. Le cas B0.35 explore le même effet par déplacement du seuil.
- **Retard 210 ms, M36** · Comparer FB0.64 et FB0.8. La modulation du temps de lecture courbe les répétitions. La coupure du filtre change aussi entre ces deux cas, donc l’écart d’écoute combine les deux réglages.

Les fichiers ecoute-48000.wav et ecoute-96000.wav utilisent 8 V crête par pleine échelle et retirent le continu. Le cas C33n à 500 µA utilise 12 V pleine échelle pour éviter la saturation du fichier WAV. Les données électriques sont conservées en volts. Les fichiers ecoute-appariee-48k.wav visent −18 dBFS RMS avec un plafond de 0,89 FS. Les traces électriques conservent les volts bruts et le continu. Les FFT affichent l’amplitude crête après fenêtre Hann sur les 160 dernières millisecondes. Leur grille est espacée de 6,25 Hz. Pour le retard, la fin de trace décrit la queue d’écho, pas tout le geste.

## Double timer · impulsions

| Cas | Cycles maître | Fronts bruts | Complètes <10 µs | Complètes ≥50 µs | Médiane (µs) |
|---|---:|---:|---:|---:|---:|
| KR1006x2-P0-C18n-M0-I50u | 167 | 167 | 0 | 167 | 1189,8 |
| KR1006x2-P1-C18n-M0-I50u | 167 | 503 | 0 | 338 | 60,1 |
| KR1006x2-P1-C18n-M0.8-I500u | 167 | 658 | 0 | 306 | 48,6 |
| KR1006x2-P1-C18n-M0.8-I50u | 167 | 676 | 0 | 299 | 48,1 |
| KR1006x2-P1-C33n-M0.8-I500u | 167 | 440 | 0 | 440 | 105,3 |

Les comptages démarrent à 20 ms. Ils utilisent un passage à 4,3 V et les impulsions complètes associent chaque front montant à sa première descente. Les impulsions intermédiaires de 10 à 50 µs sont dans le CSV. Le cas P1 peut réarmer très vite quand le déclenchement reste actif et que la décharge repasse sous THRES. Les impulsions brèves sont sensibles à la constante artificielle de la bascule et au pas du solveur. Les WAV et les fronts filtrés sont utiles pour l’exploration musicale. Le comportement électronique du composant réel reste à vérifier.

Le maître astable pilote le déclenchement du second timer pendant la phase haute. Une modulation à 37 Hz de l’entrée de seuil du second timer déplace les instants de remise à zéro. L’étage LM13700 reçoit un signal couplé en alternatif. Les paramètres incluent la capacité du second timer, l’amplitude de modulation du seuil et le courant de commande de l’OTA.

## Registre comparatif

| Cas | RMS AC (V) | Crête AC (V) | Pics principaux (Hz, grille FFT) |
|---|---:|---:|---|
| KR1006x2-P0-C18n-M0-I50u | 0,502 | 0,526 | 437.50; 1318.75; 2193.75; 3075.00; 3950.00; 1756.25 |
| KR1006x2-P1-C18n-M0-I50u | 0,501 | 0,538 | 437.50; 1318.75; 2200.00; 3075.00; 1756.25; 2637.50 |
| KR1006x2-P1-C18n-M0.8-I500u | 4,980 | 5,571 | 437.50; 1318.75; 881.25; 1756.25; 2193.75; 2637.50 |
| KR1006x2-P1-C18n-M0.8-I50u | 0,499 | 0,558 | 437.50; 1318.75; 881.25; 1756.25; 2193.75; 2637.50 |
| KR1006x2-P1-C33n-M0.8-I500u | 3,751 | 7,347 | 437.50; 881.25; 218.75; 400.00; 187.50; 1318.75 |
| CMOS-inverseur-A0-Rf100k-V0.12 | 0,073 | 0,104 | 437.50 |
| CMOS-inverseur-A0-Rf470k-V0.12 | 0,304 | 0,430 | 437.50 |
| CMOS-inverseur-A1-Rf470k-V0.12 | 0,289 | 0,410 | 437.50 |
| CMOS-inverseur-A1-Rf470k-V0.3 | 0,720 | 1,023 | 437.50; 881.25; 1318.75; 1762.50; 2200.00; 2637.50 |
| Comparateur-OC-seuil2.5-Rh1000k-C100p | 4,412 | 4,986 | 437.50; 1318.75; 881.25; 1762.50; 2637.50; 3518.75 |
| Comparateur-OC-seuil2.5-Rh4700k-C100p | 4,462 | 4,499 | 437.50; 1318.75; 2200.00; 3081.25; 3962.50; 4837.50 |
| Comparateur-OC-seuil2.5-Rh4700k-C4700p | 4,368 | 4,618 | 437.50; 1318.75; 2200.00; 3081.25; 3962.50; 4837.50 |
| Comparateur-OC-seuil3.1-Rh4700k-C100p | 3,906 | 6,647 | 437.50; 881.25; 1318.75; 2200.00; 2637.50; 4400.00 |
| Commutateur-1220Hz-D50-Mix1 | 0,494 | 0,988 | 437.50; 781.25; 1662.50; 4100.00; 3218.75; 6537.50 |
| Commutateur-137Hz-D20-Mix0.6 | 0,402 | 0,994 | 437.50; 575.00; 300.00; 712.50; 168.75; 850.00 |
| Commutateur-137Hz-D20-Mix1 | 0,310 | 0,990 | 437.50; 575.00; 300.00; 712.50; 168.75; 850.00 |
| Commutateur-137Hz-D50-Mix1 | 0,493 | 0,990 | 437.50; 575.00; 300.00; 850.00; 31.25; 1125.00 |
| Commutateur-37Hz-D50-Mix1 | 0,496 | 0,989 | 437.50; 475.00; 400.00; 550.00; 331.25; 625.00 |
| Diodes-1p-1n-B0 | 0,454 | 0,508 | 437.50; 1318.75; 2200.00; 3081.25; 3962.50; 4837.50 |
| Diodes-1p-1n-B0.35 | 0,449 | 0,561 | 437.50; 1318.75; 881.25; 1762.50; 2200.00; 2637.50 |
| Diodes-1p-3n-B0 | 0,790 | 1,105 | 437.50; 881.25; 1318.75; 1762.50; 2200.00; 2637.50 |
| Diodes-3p-1n-B0 | 0,790 | 1,105 | 437.50; 881.25; 1318.75; 1762.50; 2200.00; 2637.50 |
| Retard-110ms-M0-FB0.4-LP4000 | 0,171 | 0,798 | — |
| Retard-110ms-M12-FB0.4-LP4000 | 0,171 | 0,855 | — |
| Retard-210ms-M36-FB0.64-LP2500 | 0,192 | 1,014 | 612.50; 306.25; 443.75; 556.25; 337.50; 543.75 |
| Retard-210ms-M36-FB0.8-LP1200 | 0,200 | 0,971 | 612.50; 306.25; 443.75; 568.75; 556.25; 337.50 |

## Provenance et limites

- **КР1006ВИ1** · Reconstruction comportementale existante du projet. Les priorités, le compteur de fronts et les délais simulés ne constituent pas une mesure de silicium. Dossier de reconstruction
- **LM13700** · Macromodèle National distribué par TI. Il simplifie la réponse en fréquence. Le courant de polarisation de diode est nul dans ce banc. [Source TI](https://www.ti.com/lit/zip/SNOM267)
- **Inverseur CMOS** · Deux MOS génériques de niveau 1, avec une variante asymétrique. Le fichier PSpice TI du CD4069UB modélise la porte logique. La paire générique a été choisie pour explorer la région analogique. Ses seuils et sa mobilité sont des hypothèses. [CD4069UB](https://www.ti.com/product/CD4069UB) · [Note TI sur les portes non tamponnées](https://www.ti.com/lit/an/scha004/scha004.pdf)
- **Comparateur** · Le sous-circuit TI LM2901/LM339 a fonctionné sur un test court, puis a échoué sur un pas de temps trop petit dans le montage avec contre-réaction. Les rendus comparent un équivalent comportemental à collecteur ouvert, avec transconductance lissée et constante de temps de 1 µs. La résistance de tirage de 10 kΩ et la capacité modifient le front haut. [Paquet TI](https://www.ti.com/lit/zip/SLCJ010C)
- **Commutateur** · Équivalent CD4066B à RON fixe de 125 Ω et sans charge injectée. Les bandes observées proviennent du hachage du 440 Hz, de la largeur de commande et du mélange. [CD4066B](https://www.ti.com/product/CD4066B)
- **Diodes** · Modèle de diode silicium générique. Les deux branches tête-bêche et le décalage de référence sont explicites dans la netlist.
- **Retard** · Ligne DSP à lecture fractionnaire, passe-bas à un pôle et réinjection. Le PT2399 règle le retard par son horloge interne. Le prototype simule le changement de délai et le filtrage, sans prétendre reproduire le convertisseur, le bruit ou les défauts de la puce. [Princeton](https://www.princeton.com.tw/en-us/Products/Multi-Media-Audio/Echo-Processor/EP-PT2399)

## Format des livrables

L’archive Écoutes contient les trois WAV par variante, les scripts Python, les métadonnées et les tableaux globaux. Les trois archives de données contiennent les traces, spectres et bancs par famille. Les PNG individuels sont dans le dossier Images PNG.

Pour rejouer les netlists, lancer ngspice 47 depuis leur répertoire. Les modèles TI restent externes aux archives. Préserver la structure et placer LM13700.MOD dans campagne/extension-sources/ota pour les essais avec OTA. Le comparateur comportemental est autonome. Les scripts utilisent NumPy, SciPy et Matplotlib.
