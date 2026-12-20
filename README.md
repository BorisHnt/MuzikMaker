# MuzikMaker

MuzikMaker est un studio de batterie pour navigateur sur PC, conçu pour la souris et le clavier. L’interface conserve une largeur de 800 px et défile horizontalement dans les fenêtres plus étroites. Aucune version mobile n’est prévue.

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

L'interface expose les six percussions et dix effets en série, avec 16 pistes, huit effets par piste, 32 pas par pattern et 64 colonnes au maximum. Ces limites de projet ne garantissent pas la lecture en temps réel sur toute machine. Les cinq synthés et le prototype ParallelFX existent dans les sources DSP. Leur interface, le piano roll, les clips audio, Warp, les automations, Fluid et MCP restent à développer.
