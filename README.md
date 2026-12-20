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
- Dans Arranger, cliquer sur une case puis affecter un pattern ou choisir Clear. Chaque colonne dure une boucle. Cliquer sur Pattern ↻ pour passer en Song ↻ et écouter la suite. Edit in sequencer ouvre le pattern partagé par les cases qui le référencent.
- Mixer règle gain, panoramique et master. M coupe une piste et S l'isole. Routing montre le trajet du signal. Le master passe par un limiteur à −1 dB.

## Synthétiseurs et piano roll

Dans Rack ou Sequencer, utiliser **+ Instrument**. Pulse B-1 et ELEV A-3 sont monophoniques. Nexus F-4, Atlas S-2 et Morphogen BZ jouent jusqu’à huit voix par instance. Dans le rack, sélectionner le synthé en cliquant sur sa façade ou son clavier. Jouer avec les lettres affichées, de A à K, et changer d’octave avec − ou +. Le bouton rouge enregistre les notes et leur durée au pas le plus proche.

**Piano roll** ouvre le pattern de la piste. Draw crée une note, le glisser la déplace et le bord droit règle sa durée. Le clic droit la supprime. Sélectionner une note pour la dupliquer, affiner sa hauteur en demi-tons ou régler l’accent. Les barres sous la grille règlent la vélocité. Glide relie une note à la précédente si elles se touchent. Sur les synthés polyphoniques, le glissé dure 55 ms et prend comme départ la première voix qui se termine à cet instant. Les trajectoires libres de Fluid Pitch restent à développer.

Le tempo, la subdivision, la longueur et les banques A à D sont communs aux percussions et aux synthés. **Clear track** vide uniquement la piste active. **Clear all** et **Copy to** concernent toutes les pistes du pattern. Chaque piste mélodique accepte 256 notes par pattern.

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

`npm test` lance les tests DSP d'origine et les tests du studio. Le serveur ne reçoit aucune donnée musicale.

- `studio/project.js` définit le schéma versionné, la boucle de départ et la validation à l'import.
- `studio/engine.js` calcule le séquençage et le mix par blocs de 128 échantillons. Le processeur AudioWorklet et le rendu WAV dans un Worker partagent ce moteur.
- `studio/views.js` et `studio/app.js` gèrent les vues et l'édition.
- `studio/panels/` contient les façades vectorielles Penpot. Les attributs `data-layer` associent les calques aux commandes de `studio/panels.js` et aux tracés de `studio/displays.js`. Les polices et leurs licences sont dans `fonts/`.
- `dsp/` reprend les sources, exemples de code, tests et [notes de MuzikMaker DSP v0.1](dsp/README.md). Les fichiers générés de l'archive et son manifeste npm ne sont pas inclus. Le clap CL-4 accepte désormais une à huit impulsions. Les projets antérieurs conservent les quatre impulsions d’origine.

L'interface expose les six percussions, cinq synthés et dix effets en série, avec 16 pistes, huit effets par piste, 32 pas par pattern et 64 colonnes au maximum. Ces limites de projet ne garantissent pas la lecture en temps réel sur toute machine. Le prototype ParallelFX reste dans les sources DSP. Son interface, les clips audio, Warp, les automations, les fonctions Fluid avancées et MCP restent à développer.
