# MuzikMaker

MuzikMaker est un studio de musique pour navigateur sur PC, conçu pour la souris et le clavier. L’interface mesure 800 px par défaut. Le bouton ⛶ de l’arrangeur permet de l’élargir à la fenêtre. Aucune version mobile n’est prévue.

Cette première version reprend le séquenceur Penpot et les sources de MuzikMaker DSP v0.1. Elle fonctionne localement, sans compte ni dépendance npm.

## Lancer le studio

Utiliser Node.js 22 ou plus récent. Depuis la racine du dépôt, lancer `npm run dev`, puis ouvrir [MuzikMaker](http://127.0.0.1:5173/) dans Chromium. Le serveur écoute uniquement sur la boucle locale. Le port se règle avec la variable `PORT`. Les modules ES et AudioWorklet nécessitent un serveur local ou HTTPS.

## Composer

- Appuyer sur Espace pour jouer ou suspendre la boucle. Échap arrête et rembobine. Le tempo est modifiable en haut.
- Cliquer sur un pas pour basculer son état. Utiliser Maj + clic ou le clic droit pour l'inspecter sans le modifier. Les valeurs de décalage sont en millisecondes. Ratchet répète la frappe dans le pas.
- Cliquer sur le nom d'une piste ou utiliser les touches 1 à 9 pour jouer. Le bouton rouge enregistre ces frappes dans le pattern courant, au pas le plus proche. Cliquer à nouveau pour désarmer.
- Dans **Sequencer**, choisir un pattern dans la liste ou utiliser **+ New**. **Copy to** remplace le pattern de destination sur toutes les pistes, y compris les clips qui l’utilisent. **Clear all** vide le pattern sélectionné sur toutes les pistes. Raccourcir la boucle conserve les pas masqués.
- Dans Rack, cliquer sur l’écran d’un instrument, TRIG ou TAP pour le jouer. Le voyant coupe ou réactive la piste. Faire glisser les potentiomètres verticalement, maintenir Maj pour affiner et double-cliquer pour rétablir la valeur par défaut.
- **Chroma V2** s’ajoute via **+ FX**. Sélectionner une des 16 bandes, l’activer avec son interrupteur, puis déplacer son point ou ajuster sa fréquence, son gain et son Q. **Pre** et **Post** affichent les spectres d’entrée et de sortie. **Solo** isole la bande sélectionnée. Utiliser **A / B** pour comparer deux réglages et les enregistrer dans le projet. Un double-clic sur une valeur permet de la saisir précisément. Les EQ-5 chargés depuis un projet sont convertis vers Chroma V2 avec leurs réglages et leurs automations. Le preset **Flat** démarre sans correction. **Neutral contour** reprend la courbe de la maquette Penpot.
- **Relay DL-4 V2** s’ajoute via **+ FX**. Régler les temps L/R séparément, en millisecondes ou au tempo, puis choisir **Stereo**, **Ping Pong** ou **Cross**. Cliquer sur **Cross** une seconde fois pour ajuster le routage croisé. Le moniteur affiche les taps prédits et le niveau wet mesuré. Les contrôles acceptent le glisser, les flèches du clavier et la saisie chiffrée avec **Entrée**. **Frozen Orbit** règle le delay pour capturer une phrase avec **Freeze**. Pour le MCP, `list_modules` expose les six presets et leurs valeurs, applicables via `set_parameters`. Les réglages et automations de Relay V1 sont migrés.
- Faire un clic droit sur une façade ou utiliser ⋮ pour renommer, ajouter un effet, changer l’ordre ou accéder aux paramètres secondaires. Cliquer sur le titre d’un effet pour le replier. Pulse SC-1 utilise le signal sec de la piste source, avant mute et volume. Supprimer la source retire les effets qui en dépendent.
- Dans **Rack**, faire glisser le titre ou la poignée à six points d’un effet. Dans **Routing**, faire glisser son bouton. Le trait vert indique la nouvelle position dans la chaîne de la piste. Échap ou un lâcher hors de la chaîne annule le geste. Au clavier, sélectionner le titre ou le bouton avec Tab puis utiliser Alt + flèches. Le déplacement conserve réglages, bypass, sidechain et automations. Ctrl + Z rétablit l’ordre précédent.
- Mixer règle gain, panoramique et master. M coupe une piste et S l'isole. Routing montre le trajet du signal. Le master passe par un limiteur à −1 dB.

## Arrangeur

Ouvrir **Arranger** active la lecture du morceau. Chaque clip joue un pattern de sa piste. Les anciens projets s’ouvrent avec leurs positions, leurs silences et leurs liaisons. Les anciens patterns A, B, C et D portent les numéros 01 à 04.

- Double-cliquer dans une zone libre pour créer une boucle ou dessiner sa longueur en glissant. **+ Clip** crée une boucle indépendante et **+ Pattern** place une source existante. Si l’emplacement est occupé, ces deux boutons utilisent l’espace libre suivant.
- Cliquer sur un clip pour ouvrir dessous le piano roll ou le séquenceur de batterie. **↗** signale une source partagée. **Unlink** rend le clip indépendant avec ses automations de piste. Le bouton rouge enregistre les frappes et les notes dans les clips qui passent sous la tête de lecture.
- Glisser un clip pour le déplacer. Le bord gauche recadre le début, le bord droit raccourcit ou répète la phrase. **Snap** règle la grille et Alt permet de descendre au pas. Un aperçu rouge signale une destination occupée ou incompatible. Échap annule le geste.
- L’inspecteur règle **Start**, **Steps**, **Cycle**, la vélocité et la transposition. **Cycle** peut couvrir jusqu’à 64 mesures sur un clip MIDI et 32 pas sur un clip de batterie. Un nouveau clip MIDI couvre sa phrase entière dans cette limite. Réduire **Cycle** fait répéter le motif.
- Maj + clic ajoute ou retire un clip de la sélection. Maj + glisser sélectionne les clips de plusieurs pistes. Ctrl + glisser crée des copies indépendantes. Les flèches gauche et droite décalent la sélection d’une unité de grille.
- Ctrl + D duplique vers le prochain espace libre. Ctrl + C copie, Ctrl + X coupe et Ctrl + V colle à l’emplacement choisi par un clic dans une zone vide. Suppr retire les clips de la timeline et conserve les sources.
- **Merge MIDI** ou Ctrl + J fusionne les clips MIDI sélectionnés sur une même piste. Le nouveau pattern garde leur position relative, les silences, les boucles, les glides et les automations. La fusion reste annulable avec Ctrl + Z.
- **Cut clips** coupe au clic avec le magnétisme de l’arrangeur. Alt permet une coupe au pas et Échap quitte l’outil. Pour couper plusieurs clips d’un coup, les sélectionner, placer la tête de lecture sur la règle et utiliser **Split** ou Ctrl + E. Glisser sur la règle pour boucler une plage ou utiliser Ctrl + L pour boucler la sélection. **Loop** active ou désactive la boucle.
- Ctrl + molette zoome sous le pointeur. **Fit** cadre le morceau. Glisser dans la mini-carte pour naviguer, **Follow** suit la lecture. **+ Section** pose un repère nommé à la tête de lecture. Cliquer sur le repère pour y revenir ou faire un clic droit pour le renommer. Un nom vide le supprime.
- Le morceau s’allonge au placement de nouveaux clips. **+ 4 bars** ajoute quatre mesures et **Trim end** retire les mesures vides de fin en préservant les repères et les courbes.

## Synthétiseurs et piano roll

Dans Rack ou Sequencer, utiliser **+ Instrument**. Pulse B-1 et ELEV A-3 sont monophoniques. Nexus F-4, Atlas S-2 et Morphogen BZ jouent jusqu’à huit voix par instance. Dans le rack, sélectionner le synthé en cliquant sur sa façade ou son clavier. Jouer avec les lettres affichées, de A à K, et changer d’octave avec − ou +. Le bouton rouge enregistre les notes et leur durée au pas le plus proche.

**Piano roll** ouvre le pattern de la piste. **MIDI bars** règle sa longueur jusqu’à 64 mesures et **Go to bar** fait défiler directement jusqu’à une mesure. Draw crée une note, le glisser la déplace et les poignées gauche et droite règlent son début et sa fin. Le clic droit la supprime. Sélectionner une note pour la dupliquer, affiner sa hauteur en demi-tons ou régler l’accent. Snap règle la grille d’édition indépendamment de la subdivision de lecture. Free ou Alt pendant un geste donne une résolution de 1/64 de pas. Quantize aligne les départs des notes visibles dans la boucle et refuse de superposer deux départs de même hauteur.

La molette parcourt les hauteurs de 0 à 127. Maj + molette défile dans le temps. Les boutons **Time** et **Pitch** règlent chaque zoom séparément. Ctrl + molette zoome dans le temps et Ctrl + Maj + molette zoome en hauteur autour du pointeur. **Fit** cadre tout le pattern en largeur.

En mode **Select**, glisser un rectangle autour des notes. **Maj + clic** ajoute ou retire une note, **Ctrl + A** sélectionne tout le pattern. Glisser le corps d’une note sélectionnée déplace le groupe. Glisser une poignée redimensionne le même bord sur toutes les notes sélectionnées. **Ctrl + C** copie les notes. Cliquer sur la grille pour placer le repère d’insertion, puis utiliser **Ctrl + V**, y compris dans un autre clip MIDI. Les liens de glide entre les notes copiées sont rétablis dans les copies. **Ctrl + Z** annule un geste ou un collage en une seule fois.

**Cut notes** coupe une note au clic. Si elle fait partie de la sélection, la coupe s’applique à toutes les notes sélectionnées qui traversent cet endroit. Alt permet un placement au 1/64 de pas. On peut aussi placer le repère d’insertion à la position voulue et utiliser Ctrl + E.

- **Velocity** règle la vélocité de chaque note.
- **MIDI note** règle directement la hauteur de la note sélectionnée et **Fine pitch** son décalage. Dans **Pitch / Glide**, régler le bend, le temps des glides automatiques et la courbure. Pour un lien tracé, la durée calculée s’affiche en millisecondes. **Hear pitch** joue le trajet de la note sélectionnée lorsque le transport est en pause.
- En mode **Glide**, plusieurs poignées de sortie peuvent être reliées à la même poignée d’entrée. Chaque voix monte ou descend de la fin de sa note d’origine jusqu’au début de la note cible. Un clic droit sur une courbe retire ce lien.
- Activer **Glide chord** pour toutes les notes du même départ, ou **Glide** pour une seule note. Sur Atlas, Nexus et Morphogen en polyphonie, les notes qui se touchent gardent leur voix et leur enveloppe. L’appariement conserve les notes communes et minimise le déplacement des autres voix. **Glide source** impose une note de départ. **Apply timing to chord** partage la durée et la courbe entre les notes liées de l’accord.
- En mode **Glide**, tirer le point droit d’une note vers le point gauche de la suivante. La hauteur glisse entre ces deux points. Déplacer l’une des extrémités change la durée. Plusieurs liens du même départ peuvent bifurquer vers des hauteurs simultanées, dans la limite de la polyphonie du synthé. Chaque branche a sa propre courbe. Une destination plus tardive prolonge la branche de première arrivée. Un clic droit retire le lien visé. Les gestes sont annulables.
- **Expression** règle la fraction du volume initial à atteindre en fin de note.
- **Automation** ouvre les courbes du pattern. Le séquenceur de batterie propose le même onglet pour la piste sélectionnée.

Le tempo et la subdivision sont communs aux percussions et aux synthés. Dans le séquenceur, le numéro du pattern et sa longueur s’appliquent à toutes les pistes. Dans l’arrangeur, chaque clip possède sa propre longueur et son propre cycle. **Clear track** vide uniquement la piste active. **Clear all** et **Copy to** concernent toutes les pistes du pattern. Chaque piste mélodique accepte 256 notes par pattern.

### Automations

**+ Parameter** ajoute une ligne pour un réglage d’instrument ou d’effet, le gain, le panoramique ou le gain du master. Le tempo du délai reste synchronisé au transport. Cliquer pour créer un point, le déplacer à la souris ou le supprimer au clic droit. **Draw curve** trace à main levée. Chaque point règle le segment qui le suit, avec interpolation linéaire, exponentielle, Bézier à tension réglable ou en escalier. Les paramètres discrets restent en escalier. Les valeurs sont exprimées dans les unités du moteur, de 0 à 1 pour un réglage normalisé. Min et Max bornent aussi les points existants. Read désactive ou réactive la lecture de la courbe.

Dans **Arranger → Automations**, choisir la piste puis utiliser **Song ↻** pour entendre les courbes du morceau. La vue peut couvrir une mesure, quatre mesures ou la totalité du morceau. Cliquer sur la règle pour choisir la plage visible. Une courbe de morceau active est prioritaire pour sa cible. Les autres réglages suivent les patterns de chaque piste. Les automations du master en mode Song se règlent au niveau du morceau uniquement.

Les projets acceptent 128 lignes et 256 points par ligne. Le JSON enregistre les courbes, les états Read et les paramètres des notes. Les modèles sonores de base sont conservés. Une courbe repliée reste audible.

### Pulse B‑1 V2

Les nouvelles pistes Pulse s’ouvrent dans **Dual Osc Bass Lab**. Le rack propose deux oscillateurs, six modes d’interaction, huit partiels additifs, un filtre multimode, Growl, Reese stéréo et un sub mono protégé. Les trois enveloppes, les deux LFO et les huit routes de modulation s’ouvrent dans leurs sections. Les formes d’onde de sortie et le niveau suivent le moteur pendant la lecture.

Quatre presets servent de points de départ. Le bouton **Legacy** rappelle le moteur historique. Les anciens projets démarrent en Legacy et **Open V2** ouvre le nouveau moteur pour la piste. La façade expose les réglages au moteur à 1×. Les modes HQ 2×/4× restent à valider.

### Nexus F‑4 V2

**Harmonic Network** combine quatre opérateurs à enveloppes AHDSR, douze algorithmes et trente presets. Le menu **Preset** regroupe les sons par famille, notamment Lead, Pluck, Pad, Bass, Keys, Bells, Rhythmic et Texture. En plus de la PM, la matrice audio propose une FM through-zero et la modulation en anneau. Les boucles instantanées sont refusées. Régler **1 sample** sur la liaison de retour pour créer un feedback borné. Les changements de topologie sont pris en compte au prochain déclenchement de chaque voix.

Le **Spectral Field** montre la FFT du signal de sortie. **Brightness** affiche la part d’énergie mesurée au-dessus de 2 kHz. Les anciens projets démarrent en Legacy. La V2 tourne à 1×.

### Atlas S‑2 V2

**Orbital Polyphonic Synth** propose trois oscillateurs, deux filtres, trois ADSR, trois LFO et une matrice de douze routes. Les cinq presets ouvrent des nappes, des textures et des plucks. Les réglages de polyphonie et d’unison partagent un budget de 64 sous-voix. En mode Poly, les changements de routage, de type de filtre et d’unison s’appliquent aux nouvelles notes. Les projets existants s’ouvrent avec le moteur Legacy.

Le pad **Orbit** mélange les quatre scènes. Pour éditer leurs valeurs, ouvrir **Edit scenes**. **Store base controls** copie les valeurs de base dans la scène choisie. Le mode **Orbit** anime le pad avec une trajectoire et une vitesse libre ou synchronisée. Les automations actives remplacent les paramètres de scène qu’elles ciblent avant l’application des macros et de la matrice.

### Morphogen BZ

Ouvrir [le projet de démonstration](examples/Morphogen-BZ.json) avec **Open** puis lancer la lecture. Ses quatre nappes entrent à huit secondes d’intervalle. Brume, Verre liquide, Poussière et Marée noire utilisent uniquement Morphogen. Une dernière colonne vide laisse les sons s’éteindre.

- Le sélecteur propose **Harmonic**, **Ethereal**, **Organic**, **Abyss** et **Anomaly**. Les nouveaux instruments démarrent en Harmonic. Les anciens patches et projets sans mode reprennent leur son en Anomaly. Le mode est sauvegardé avec le projet et le patch.
- Dans le rack, **Hold Cm9** maintient un accord pour travailler le son à la souris. Un deuxième clic le relâche. Échap coupe les voix. Cet accord de préécoute est exclu du rendu WAV.
- **Pad presets** remplace les réglages et les génomes du synthé. **Genome** ouvre les 32 harmoniques et les réglages FM, grains et LFO. Le LFO anime le mélange entre les parents. Les paramètres secondaires incluent la largeur stéréo, l’attaque et le relâchement.
- **Parent A** et **Parent B** placent Morph aux extrémités. **Cross** en bas crée un enfant à partir des deux parents. **Mutate** modifie une copie du génome sélectionné. **Generate** crée un enfant avec la graine affichée. Les opérations avancent cette graine. Le bouton **Child** rappelle le résultat. **Child → A** ou **Child → B** le recopie dans un parent. Déplacer Morph revient au mélange A/B.
- **Cross** dans la colonne de gauche active une modulation en anneau des signaux spectral et FM. Les autres interrupteurs contrôlent les sources et les modulations. Le corps spectral suit les poids harmoniques, la modulation et le niveau de la piste.
- **Save genome** télécharge les deux parents, l’enfant éventuel, la prochaine graine et les réglages. **Load** dans Genome restaure ce fichier sur la piste sans modifier ses notes ni ses effets.

## Sauvegarder

Le studio conserve le dernier projet dans le stockage local du navigateur pour cette adresse. Save as télécharge le JSON et Open le recharge. Ctrl ou Cmd + Z annule et Maj + Ctrl ou Cmd + Z rétablit. L'historique reste en mémoire pendant la session.

Export WAV produit une passe du mode actif en PCM stéréo 16 bits à 48 kHz, limitée à cinq minutes. En mode Song, la boucle de travail est ignorée et le morceau entier est exporté. Le rendu commence à froid et s'arrête à la longueur musicale exacte, sans prolonger les queues d'effets.

## Développement

`npm test` lance les tests DSP d'origine et les tests du studio. Le serveur Node local ne reçoit aucune donnée musicale. Le MCP facultatif transmet uniquement les commandes et données de projet demandées au Worker authentifié.

- `studio/project.js` définit le schéma versionné, la boucle de départ et la validation à l'import.
- `studio/engine.js` calcule le séquençage et le mix par blocs de 128 échantillons. Le processeur AudioWorklet et le rendu WAV dans un Worker partagent ce moteur.
- `studio/views.js`, `studio/app.js` et `studio/piano.js` gèrent les vues et l’édition des notes.
- `studio/automation.js` évalue les courbes en temps musical pour le moteur et `studio/lanes.js` affiche et édite les points.
- `studio/panels/` contient les façades vectorielles Penpot. Les attributs `data-layer` associent les calques aux commandes de `studio/panels.js` et aux tracés de `studio/displays.js`. Les polices et leurs licences sont dans `fonts/`.
- `dsp/` reprend les sources, exemples de code, tests et [notes de MuzikMaker DSP v0.1](dsp/README.md). Les fichiers générés de l'archive et son manifeste npm ne sont pas inclus. Le clap CL-4 accepte désormais une à huit impulsions. Les projets antérieurs conservent les quatre impulsions d’origine.

L'interface expose les six percussions, cinq synthés et dix effets en série, avec 64 pistes, huit effets par piste, 1 024 patterns par piste, 64 mesures par phrase MIDI, 32 pas par pattern de batterie et 32 768 pas par morceau au maximum. Ces limites de projet ne garantissent pas la lecture en temps réel sur toute machine. Le prototype ParallelFX reste dans les sources DSP. Son interface, les clips audio, Warp et les fonctions Fluid avancées restent à développer. Le MCP est disponible après appairage.

## MCP (pilotage IA)

Le studio dispose d'une connexion MCP persistante via un Worker Cloudflare. Le bouton MCP dans le pied de page permet un appairage unique et une reconnexion automatique. Les projets restent dans le navigateur. Voir [installation, commandes et architecture MCP](mcp/README.md).
