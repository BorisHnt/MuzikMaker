# ABYSS B-16 — prototype V1 / CORE

Source graphique originale : Penpot « ABYSS B-16 — V1 / Bass Field Laboratory », board cfcebe80-e587-80a3-8009-20c054930563, 800 × 1110 px. Le SVG vectoriel exporté conserve la géométrie des éléments fixes ; les contrôles superposés sont natifs et les graphes sont calculés à partir des paramètres (aperçu oscillateur, pas oscilloscope audio live).

## DSP
- Quatre slots monophoniques, sept types : sine, dual-saw Reese, PM, formants par synthèse additive, VA, additive et morphing sine/saw. Antialias polyBLEP sur saw/square, partiels bornés à Nyquist. Pas encore de véritable banque de wavetables, de comb, ni d'oversampling.
- Routages mix / modulation du slot suivant / ring précédent. Modulation des slots au taux audio ; lanes interpolées à 16 échantillons, 16 points éditables chacune, une destination par lane. Synchronisation de 1/64 à 8 mesures ; boucle ou one-shot. Pas encore de Bézier, multi-destinations, free-run ni horloge absolue.
- Split complémentaire par résidus de trois filtres passe-bas 2 pôles. Sommation exacte avant traitements. Ce n'est pas Linkwitz–Riley 4 et les pentes seront à améliorer. Saturation, fold, drive, quantification et largeur par bande ; sub sine mono protégé routé après saturation de bus.
- Mono/legato, pitch et expression du moteur existant, glide ; réponse bend commutable depuis MPE. Pas encore de pression/timbre MPE indépendants.
- Six presets ; mutation seed simple des couleurs et A/B mémoire de session ; export WAV C2 2 s. Les vues MOTION / ROUTING / GENOME / RESAMPLE sont des panneaux complémentaires provisoires, pas des maquettes validées.
- Enregistrement des paramètres par les mécanismes existants ; catalogue MCP issu du registre. Pas de modification ou réinitialisation d'un projet utilisateur existant.

## Validation
Suite node --test : 122 tests passés, dont split à somme exacte, sub mono, release, presets soutenus et modulation, 44,1 et 48 kHz. Tests génériques également sur reproductibilité et indépendance de taille de bloc.
La comparaison visuelle requise n'a pas pu être effectuée : Chromium est absent du conteneur. L'export SVG est issu du board exact, mais la fidélité visuelle, le chargement de la police Inter Tight et les interactions navigateur restent à vérifier, ainsi que l'écoute et la charge AudioWorklet. Ne pas considérer la version comme terminée ou la fusionner dans main avant validation.
