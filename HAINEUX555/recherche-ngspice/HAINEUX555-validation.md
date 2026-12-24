# HAINEUX555 — Validation numérique

100 points de niveau, 8 tests de récupération, 14 fenêtres de couplage et 12 essais TRIG/THRES. Aucun banc physique connecté.

## AOP sous sinus

Les quatre macromodèles passent à 55, 440, 1760, 7040 et 14080 Hz, avec cinq amplitudes de 40 à 600 mV crête. THD de H2 à H10 sur huit périodes. La variation de gain compare le point à 600 mV au point à 40 mV.

| Ampli | Fréquence | Variation du gain | THD à 600 mV |
|---|---:|---:|---:|
| LM741 | 55 Hz | 0.00 dB | 0.000 % |
| LM741 | 440 Hz | 0.00 dB | 0.005 % |
| LM741 | 1760 Hz | -0.00 dB | 0.075 % |
| LM741 | 7040 Hz | -2.33 dB | 10.383 % |
| LM741 | 14080 Hz | -8.01 dB | 11.707 % |
| TL072 | 55 Hz | -0.00 dB | 0.000 % |
| TL072 | 440 Hz | 0.00 dB | 0.000 % |
| TL072 | 1760 Hz | 0.00 dB | 0.001 % |
| TL072 | 7040 Hz | -0.00 dB | 0.003 % |
| TL072 | 14080 Hz | -0.00 dB | 0.006 % |
| NJM4558 | 55 Hz | 0.00 dB | 0.000 % |
| NJM4558 | 440 Hz | 0.00 dB | 0.000 % |
| NJM4558 | 1760 Hz | -0.00 dB | 0.002 % |
| NJM4558 | 7040 Hz | -0.00 dB | 0.092 % |
| NJM4558 | 14080 Hz | -0.05 dB | 1.546 % |
| LM386 | 55 Hz | -8.98 dB | 64.641 % |
| LM386 | 440 Hz | -9.20 dB | 43.700 % |
| LM386 | 1760 Hz | -9.15 dB | 42.203 % |
| LM386 | 7040 Hz | -9.14 dB | 42.141 % |
| LM386 | 14080 Hz | -9.13 dB | 42.209 % |

## Retour après surcharge

Deux tons non harmoniques (440 et 7043 Hz), surcharge de 15 ms puis retour au niveau faible. L’écart compare la sortie à un ajustement sinusoïdal avant surcharge, avec tolérance de 20 mV ou 10 % du RMS si supérieur. La fenêtre de recherche après la descente dure 20 ms. Deux pas maximaux permettent de vérifier la sensibilité numérique.

| Ampli | Pas max (µs) | Retour (µs) |
|---|---:|---:|
| LM741 | 2.0 | 6.0 |
| LM741 | 1.0 | 6.0 |
| TL072 | 2.0 | 2.0 |
| TL072 | 1.0 | 2.0 |
| NJM4558 | 2.0 | 2.0 |
| NJM4558 | 1.0 | 2.0 |
| LM386 | 2.0 | hors fenêtre |
| LM386 | 1.0 | hors fenêtre |

## Deux timers via CONT

Couplage 47 kΩ, A nominalement à 440 Hz, modèle astable fonctionnel. Pas maximaux de 4 et 2 µs. Une phase concentrée et des fréquences voisines sur cette fenêtre ne suffisent pas à certifier le verrouillage sur un enregistrement long.

| Cible B | Pas (µs) | A (Hz) | B (Hz) | Cohérence |
|---:|---:|---:|---:|---:|
| 400 | 4.0 | 439.006 | 439.006 | 1.000 |
| 400 | 2.0 | 438.995 | 438.995 | 1.000 |
| 420 | 4.0 | 439.003 | 439.003 | 1.000 |
| 420 | 2.0 | 438.993 | 438.993 | 1.000 |
| 435 | 4.0 | 439.001 | 439.001 | 1.000 |
| 435 | 2.0 | 438.996 | 438.997 | 1.000 |
| 440 | 4.0 | 438.996 | 438.996 | 1.000 |
| 440 | 2.0 | 438.999 | 438.999 | 1.000 |
| 445 | 4.0 | 439.005 | 439.005 | 1.000 |
| 445 | 2.0 | 438.998 | 438.998 | 1.000 |
| 460 | 4.0 | 438.999 | 438.999 | 1.000 |
| 460 | 2.0 | 438.998 | 438.998 | 1.000 |
| 480 | 4.0 | 439.005 | 439.005 | 1.000 |
| 480 | 2.0 | 438.997 | 438.997 | 1.000 |

## КР1006ВИ1

Le tableau validation-kr1006.csv balaie six décalages entre les entrées, avec les deux règles de priorité. Ce test contrôle la logique écrite dans la reconstruction. Pour valider le matériel, capturer TRIG, THRES, OUT et le rail sur plusieurs exemplaires identifiés.

## Banc physique en attente

Consigner référence, lot, tension, température, charge et valeurs R/C mesurées. Enregistrer OUT, condensateur et rail pour chaque fréquence. Caler le modèle sur une partie des mesures puis réserver 7040 Hz à un niveau intermédiaire pour une prédiction indépendante.
