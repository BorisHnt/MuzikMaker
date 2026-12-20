# MuzikMaker

MuzikMaker est un studio de musique pour navigateur sur PC, conçu pour la souris et le clavier. L’interface conserve une largeur de 800 px et défile horizontalement dans les fenêtres plus étroites. Aucune version mobile n’est prévue.

Cette première version reprend le séquenceur Penpot et les sources de MuzikMaker DSP v0.1. Elle fonctionne localement, sans compte ni dépendance npm.

## Lancer le studio

Utiliser Node.js 22 ou plus récent. Depuis la racine du dépôt, lancer `npm run dev`, puis ouvrir [MuzikMaker](http://127.0.0.1:5173/) dans Chromium. Le serveur écoute uniquement sur la boucle locale. Le port se règle avec la variable `PORT`. Les modules ES et AudioWorklet nécessitent un serveur local ou HTTPS.

## Composer

- Appuyer sur Espace pour jouer ou suspendre la boucle. Échap arrête et rembobine. Le tempo est modifiable en haut.
- Cliquer sur un pas pour basculer son état. Utiliser Maj + clic ou le clic droit pour l'inspecter sans le modifier. Les valeurs de décalage sont en millisecondes. Ratchet répète la frappe dans le pas.
- Cliquer sur le nom d'une piste ou utiliser les touches 1 à 9 pour jouer. Le bouton rouge enregistre ces frappes dans le pattern courant, au pas le plus proche. Cliquer à nouveau pour désarmer.
- Choisir A, B, C ou D pour changer de pattern. Copy to remplace le pattern de destination. Clear efface le pattern sélectionné sur toutes les pistes. Les pas masqués en raccourcissant la boucle sont conservés.
- Dans Rack, cliquer sur l’écran d’un instrument, TRIG ou TAP pour le jouer. Le voyant coupe ou réactive la piste. Faire glisser les potentiomètres verticalement, maintenir Maj pour affiner et double-cliquer pour rétablir la valeur par défaut. Sur Chroma, les points colorés règlent le gain et les cases du bas la fréquence.
- Faire un clic droit sur une façade ou utiliser ⋮ pour renommer, ajouter un effet, changer l’ordre ou accéder aux paramètres secondaires. Cliquer sur le titre d’un effet pour le replier. Pulse SC-1 utilise le signal sec de la piste source, avant mute et volume. Supprimer la source retire les effets qui en dépendent.
- Dans **Arranger**, cliquer sur une boucle pour ouvrir son éditeur sous la timeline. Une piste de percussion ouvre le séquenceur de batterie et une piste de synthé ouvre le piano roll. Cliquer sur une autre boucle pour changer de cible ou sur **Close** pour replier l’éditeur. En mode **Song ↻**, la lecture du morceau continue indépendamment de la sélection.
- Une case vide reçoit le pattern courant. A à D réaffectent la case, **Clear** la retire. Les cases de même lettre sur une piste partagent leurs modifications. **Unlink** copie la boucle et ses automations de piste dans une banque vide et inutilisée. Les courbes du morceau et du master restent en place.
- Dans **Rack**, faire glisser le titre ou la poignée à six points d’un effet. Dans **Routing**, faire glisser son bouton. Le trait vert indique la nouvelle position dans la chaîne de la piste. Échap ou un lâcher hors de la chaîne annule le geste. Au clavier, sélectionner le titre ou le bouton avec Tab puis utiliser Alt + flèches. Le déplacement conserve réglages, bypass, sidechain et automations. Ctrl + Z rétablit l’ordre précédent.
- Mixer règle gain, panoramique et master. M coupe une piste et S l'isole. Routing montre le trajet du signal. Le master passe par un limiteur à −1 dB.

## Synthétiseurs et piano roll

Dans Rack ou Sequencer, utiliser **+ Instrument**. Pulse B-1 et ELEV A-3 sont monophoniques. Nexus F-4, Atlas S-2 et Morphogen BZ jouent jusqu’à huit voix par instance. Dans le rack, sélectionner le synthé en cliquant sur sa façade ou son clavier. Jouer avec les lettres affichées, de A à K, et changer d’octave avec − ou +. Le bouton rouge enregistre les notes et leur durée au pas le plus proche.

**Piano roll** ouvre le pattern de la piste. Draw crée une note, le glisser la déplace et le bord droit règle sa durée. Le clic droit la supprime. Sélectionner une note pour la dupliquer, affiner sa hauteur en demi-tons ou régler l’accent. Snap règle la grille d’édition indépendamment de la subdivision de lecture. Free ou Alt pendant un geste donne une résolution de 1/64 de pas. Quantize aligne les départs des notes visibles dans la boucle et refuse de superposer deux départs de même hauteur.

- **Velocity** règle la vélocité de chaque note.
- **Pitch / Glide** règle la hauteur finale en demi-tons, la durée de glissement en pas et la courbure. Activer Glide sur la note d’arrivée. Sur les synthés polyphoniques, le point de départ est la première voix qui se termine à cet instant.
- **Expression** règle la fraction du volume initial à atteindre en fin de note.
- **Automation** ouvre les courbes du pattern. Le séquenceur de batterie propose le même onglet pour la piste sélectionnée.

Le tempo, la subdivision, la longueur et les banques A à D sont communs aux percussions et aux synthés. **Clear track** vide uniquement la piste active. **Clear all** et **Copy to** concernent toutes les pistes du pattern. Chaque piste mélodique accepte 256 notes par pattern.

### Automations

**+ Parameter** ajoute une ligne pour un réglage d’instrument ou d’effet, le gain, le panoramique ou le gain du master. Le tempo du délai reste synchronisé au transport. Cliquer pour créer un point, le déplacer à la souris ou le supprimer au clic droit. **Draw curve** trace à main levée. Chaque point règle le segment qui le suit, avec interpolation linéaire, exponentielle, Bézier à tension réglable ou en escalier. Les paramètres discrets restent en escalier. Les valeurs sont exprimées dans les unités du moteur, de 0 à 1 pour un réglage normalisé. Min et Max bornent aussi les points existants. Read désactive ou réactive la lecture de la courbe.

Dans **Arranger → Automations**, choisir la piste puis utiliser **Song ↻** pour entendre les courbes du morceau. La vue peut couvrir une colonne, quatre colonnes ou la totalité du morceau. Cliquer sur le numéro d’une colonne pour centrer la plage. Une courbe de morceau active est prioritaire pour sa cible. Les autres réglages suivent les patterns de chaque piste. Les automations du master en mode Song se règlent au niveau du morceau uniquement.

Les projets acceptent 128 lignes et 256 points par ligne. Le JSON enregistre les courbes, les états Read et les paramètres des notes. Les modèles sonores de base sont conservés. Une courbe repliée reste audible.

### Morphogen BZ

Ouvrir [le projet de démonstration](examples/Morphogen-BZ.json) avec **Open** puis lancer la lecture. Ses quatre nappes entrent à huit secondes d’intervalle. Brume, Verre liquide, Poussière et Marée noire utilisent uniquement Morphogen. Une dernière colonne vide laisse les sons s’éteindre.

- Dans le rack, **Hold Cm9** maintient un accord pour travailler le son à la souris. Un deuxième clic le relâche. Échap coupe les voix. Cet accord de préécoute est exclu du rendu WAV.
- **Pad presets** remplace les réglages et les génomes du synthé. **Genome** ouvre les 32 harmoniques et les réglages FM, grains et LFO. Le LFO anime le mélange entre les parents. Les paramètres secondaires incluent la largeur stéréo, l’attaque et le relâchement.
- **Parent A** et **Parent B** placent Morph aux extrémités. **Cross** en bas crée un enfant à partir des deux parents. **Mutate** modifie une copie du génome sélectionné. **Generate** crée un enfant avec la graine affichée. Les opérations avancent cette graine. Le bouton **Child** rappelle le résultat. **Child → A** ou **Child → B** le recopie dans un parent. Déplacer Morph revient au mélange A/B.
- **Cross** dans la colonne de gauche active une modulation en anneau des signaux spectral et FM. Les autres interrupteurs contrôlent les sources et les modulations. Le corps spectral suit les poids harmoniques, la modulation et le niveau de la piste.
- **Save genome** télécharge les deux parents, l’enfant éventuel, la prochaine graine et les réglages. **Load** dans Genome restaure ce fichier sur la piste sans modifier ses notes ni ses effets.

## Sauvegarder

Le studio conserve le dernier projet dans le stockage local du navigateur pour cette adresse. Save as télécharge le JSON et Open le recharge. Ctrl ou Cmd + Z annule et Maj + Ctrl ou Cmd + Z rétablit. L'historique reste en mémoire pendant la session.

Export WAV produit une passe du mode actif en PCM stéréo 16 bits à 48 kHz, limitée à cinq minutes. Le rendu commence à froid et s'arrête à la longueur musicale exacte, sans prolonger les queues d'effets.

## Développement

`npm test` lance les tests DSP d'origine et les tests du studio. Le serveur Node local ne reçoit aucune donnée musicale. Le MCP facultatif transmet uniquement les commandes et données de projet demandées au Worker authentifié.

- `studio/project.js` définit le schéma versionné, la boucle de départ et la validation à l'import.
- `studio/engine.js` calcule le séquençage et le mix par blocs de 128 échantillons. Le processeur AudioWorklet et le rendu WAV dans un Worker partagent ce moteur.
- `studio/views.js`, `studio/app.js` et `studio/piano.js` gèrent les vues et l’édition des notes.
- `studio/automation.js` évalue les courbes en temps musical pour le moteur et `studio/lanes.js` affiche et édite les points.
- `studio/panels/` contient les façades vectorielles Penpot. Les attributs `data-layer` associent les calques aux commandes de `studio/panels.js` et aux tracés de `studio/displays.js`. Les polices et leurs licences sont dans `fonts/`.
- `dsp/` reprend les sources, exemples de code, tests et [notes de MuzikMaker DSP v0.1](dsp/README.md). Les fichiers générés de l'archive et son manifeste npm ne sont pas inclus. Le clap CL-4 accepte désormais une à huit impulsions. Les projets antérieurs conservent les quatre impulsions d’origine.

L'interface expose les six percussions, cinq synthés et dix effets en série, avec 16 pistes, huit effets par piste, 32 pas par pattern et 64 colonnes au maximum. Ces limites de projet ne garantissent pas la lecture en temps réel sur toute machine. Le prototype ParallelFX reste dans les sources DSP. Son interface, les clips audio, Warp et les fonctions Fluid avancées restent à développer. Le MCP v0.1 est disponible après appairage.

## MCP (pilotage IA)

Le studio dispose d'une connexion MCP persistante via un Worker Cloudflare. Le bouton MCP dans le pied de page permet un appairage unique et une reconnexion automatique. Les projets restent dans le navigateur. Voir [installation, commandes et architecture MCP](mcp/README.md).
