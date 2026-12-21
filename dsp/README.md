# MuzikMaker — Moteurs DSP v0.1.0

**Date :** 20 décembre 2026
**Statut :** première implémentation expérimentale, sans interface graphique ni dépendances externes. Le code est écrit spécifiquement pour MuzikMaker à partir de son guide, sans reprise de code VST tiers. Ne pas confondre le succès des tests automatisés avec une validation de qualité sonore ou de performance temps réel.

## Périmètre

Les 21 modules du catalogue du cahier des charges v0.1 sont présents : 11 instruments et 10 effets. Ceux du Concept Store constituent un lot indépendant (voir la dernière section). Les moteurs sont des modules ES JavaScript réutilisables dans Node et Web Audio ; aucun SDK VST, aucune banque sonore, aucune licence de composant tiers intégrée. Le moteur d'arrangement, le serveur MCP et les interfaces Penpot ne sont pas inclus.

Le prototype suit le cahier des charges v0.1 et le guide de programmation DSP des 21 modules. La recherche sur les moteurs open source et le portage Web reste une piste de comparaison.

## Arborescence

```
src/
  core.js         primitives : oscillateurs PolyBLEP, RNG, filtres, ADSR, voix, délais
  index.js        registre des modules, constructeur, catalogue/presets
  offline.js      rendu hors ligne avec événements absolus
  worklet.js      adaptateur AudioWorklet, un processeur par module
  browser.js      construction AudioWorkletNode, envoi des événements
  parallel-fx.js  rack parallèle statique + compensation de latence
  instruments/    un fichier par instrument
  effects/        un fichier par effet
examples/
  render-demo.js      boucle de 4 mesures, export WAV 16 bits
  reference-loop.wav  fichier de référence (8 s, stéréo, 48 kHz, 120 BPM)
  render-report.json  mesure du rendu
  browser-smoke.html  page de recette AudioWorklet à lancer localement
tests/
  dsp.test.js       tests DSP Node
  worklet.test.js   adaptateur dans un environnement simulé
  results.txt      sortie réelle des tests
catalog.json       paramètres, unités, limites, valeurs par défaut et presets
package.json       configuration ES modules + npm test (sans installation)
```

## Les moteurs

### Instruments

| Module | Fichier JS | Fonctionnement du prototype | Suite |
|---|---|---|---|
| Orbital K-01 | orbital-k01.js | Pitch intégré, oscillateur sinus, click de bruit, décroissance, saturation et étouffement du précédent hit | Courbes dessinables, distorsion antialias, banque de presets |
| Nightform SN-4 | nightform-sn4.js | Corps à deux modes, bruit band-limité, snap, enveloppes indépendantes | Résonateurs plus fins, voix de timbre, télémétrie de forme d'onde réactive |
| Helio H-8 | helio-h8.js | Six carrés PolyBLEP, bruit, filtrage, modes ouvert/fermé et choke | Comparer les transitoires et enrichir les nuances métalliques |
| ELEV CL-4 | elev-cl4.js | Quatre impulsions de bruit, dispersion, humanisation seedée, bruit de queue | Bruits indépendants par burst, textures, mesure des impacts |
| Orbital T-02 | orbital-t02.js | Trois partiels amortis, chute de pitch, tension et attaque | Modèle de membrane couplée, accordage musical |
| Aureole C-9 | aureole-c9.js | Banque de douze sinusoïdes amorties irrégulières et couche de bruit | Remplacer/compléter ce prototype modal par une vraie excitation bruitée de résonateurs |
| Pulse B-1 | pulse-b1.js | Mono last-note, sous-oscillateur, filtre, ADSR, legato et glide | Drive suréchantillonné, filtre plus analogique |
| ELEV A-3 | elev-a3.js | Mono, saw/square, deux biquads, accent, slide et enveloppe de cutoff | Filtre ladder/non linéaire et séquenceur accent/slide |
| Nexus F-4 | nexus-f4.js | Quatre opérateurs de modulation de phase, 3 architectures, ratios, feedback, enveloppe globale et décroissances par opérateur | ADSR complète par opérateur, routage éditable, anti-aliasing plus poussé |
| Atlas S-2 | atlas-s2.js | Deux oscillateurs, huit voix, ADSR amplitude et filtre, LFO, portamento individuel | Unison, modulation matricielle, prise en charge complète de Fluid Chords |
| Morphogen BZ | morphogen-bz.js | 32 partiels morphables, FM, grains Hann, 16 grains, génome seedé A/B, croisement, mutation, chaos, feedback borné | Huit voix, 16 grains par voix, panoramique modulé, LFO de morphing, modulation en anneau et visualisation dans le rack. Source des grains mono interne ou tampon chargé |

### Effets

| Module | Fichier JS | Fonctionnement du prototype | Suite |
|---|---|---|---|
| Ferrum | ferrum.js | Saturation tanh, asymétrie, bloqueur DC, filtre, dry/wet | Suréchantillonnage et comparatifs spectraux |
| Vector LD-1 | vector-ld1.js | Limiteur de crêtes échantillonnées stéréo lié, anticipation fixe 3 ms, max glissant | True peak inter-échantillons, mesure de loudness |
| Prisma Room | prisma-room.js | Pré-délai, FDN Hadamard 4 lignes, RT60 cible, amortissement | Réflexions précoces, diffusion, morphing de taille sans variation de pitch |
| Dither Lab BX-8 | dither-bx8.js | Hold sample & réduction de bits, dither optionnel, maintien silence exact | Modes coloration et mesure des artefacts |
| Chroma EQ-5 | chroma-eq5.js | Cinq biquads en cascade : LS, 3 cloches, HS | Analyse de réponse et interpolation plus fine |
| Chroma V2 | chroma-v2.js | 16 biquads, stéréo, canal gauche, canal droit, Mid et Side | Spectres Pre/Post réglables de 2 048 à 8 192 échantillons |
| Vector CP-2 | vector-cp2.js | Compresseur peak stéréo, ratio, soft knee, attaque/release, makeup, mix | RMS, lookahead optionnel, coloration |
| Relay DL-4 V2 | relay-dl4.js | Délais L/R de 1 à 8 000 ms, tempo hôte ou local, routage Stereo/Ping Pong/Cross, transitions Repitch/Fade/Jump, boucle filtrée avec Freeze, LFO, ducking et largeur stéréo | Interpolation cubique monotone optionnelle, mode OnePole pour les projets V1 |
| Atlas F-2 | atlas-f2.js | LP/HP/BP/notch, résonance, modulation LFO, fondu de type | Modèles non linéaires, lissage et mesures sous automation rapide |
| Prisma CH-3 | prisma-ch3.js | Deux lignes retardées et LFO en quadrature, depth, spread, mix | Multi-voix et élargissement optionnel |
| Pulse SC-1 | pulse-sc1.js | Entrée de commande indépendante, détection audio ou événement rythmique, follower, hold et release | Routage du bus source pré/post-fader, compensation inter-pistes et enveloppe éditable |

## Contrat commun

Un module contient un état persistant et ne lit ni le DOM, ni l'horloge musicale, ni le réseau. Les événements absolus sont convertis en offsets par `offline.js` ou l'adaptateur Worklet. Dans le cœur :

```js
import {createModule} from './src/index.js';

const kick = createModule('orbital-k01', {
  sampleRate: 48000, maxFrames: 128, channels: 2, seed: 42,
  params: {tune: 52, decay: .19, level: -9}
});

const left = new Float32Array(128);
const right = new Float32Array(128);
kick.process([], [left, right], [
  {type: 'trigger', offset: 0, id: 'hit-1', note: 36, velocity: 0.9}
]);

const limiter = createModule('vector-ld1');
limiter.process([[left, right]], [new Float32Array(128), new Float32Array(128)]);
console.log(limiter.latencyFrames, limiter.reductionDb);
```

- `createModule(id, {sampleRate,maxFrames,channels,seed,params})` : instanciation + init + reset.
- `init(fs,maxFrames,channels)` : allocation, hors du thread critique.
- `reset(seed)` : remet états, index absolu interne et générateur pseudo-aléatoire à zéro, conserve les cibles de paramètres. Pour reproduire un son, conserver le seed, les paramètres, les événements, les génomes et éventuels tampons.
- `setParam(key,value)` : contrôle manuel borné, lissage pour les paramètres continus si aucune automation n'est fournie.
- `process(inputs,outputs,events,automation)` : inputs = [bus principal, bus sidechain], bus = tableau de canaux PCM Float32 ; outputs = [L,R] ou mono ; événements triés par offset de 0 à N−1 ; automations = objet dont les valeurs sont des tableaux Float32 de 1 ou N éléments. Un tableau d'automation pilote directement la valeur par échantillon, sans lissage supplémentaire.
- `latencyFrames` : retard technique devant être compensé ; 3 ms pour Vector LD-1, 0 pour les autres effets. Les délais créatifs ne sont pas compensés.
- `tailFrames` : estimation conservatrice du temps de vidage de la mémoire, pas une durée musicale ni une garantie de silence exact. Le delay à feedback élevé peut avoir une très longue queue ; fixer une durée max et un seuil de silence au rendu d'export.
- `peak`, `reductionDb` (dynamique), `faults` : télémétrie élémentaire. Le cœur détecte et coupe les sorties non finies ; pour les cas pathologiques, interrompre le module puis le réinitialiser hors du rendu.

Unités : Hz, seconde (pas milliseconde), dB, demi-ton MIDI fractionnaire, ratio, 0..1. Les paramètres discrets restent entiers. Le fichier `catalog.json` expose les limites, le preset de départ et les unités pour Penpot/JS/MCP. Ne pas connecter une UI à un nom libre sans valider le contrat.

### Notes, Fluid Pitch, automation

Événements acceptés par l’adaptateur audio Web `trigger`, `noteOn`, `noteOff`, `allNotesOff`, `glide` et `noteTransition`. Le cœur accepte également `param`. Une note a un identifiant unique au sein de l'instance. La hauteur utilise des numéros MIDI fractionnaires et la vélocité va de 0 à 1. `glide` travaille sur une voix avec une durée en secondes. `noteTransition` relie `fromId` à un nouvel `id` avec une hauteur `note`, une durée `glideSteps` et une courbe `curve`. Sur les synthés polyphoniques, plusieurs transitions simultanées depuis la même voix héritent de sa phase et de son enveloppe, dans la limite des voix disponibles. Le host convertit le temps musical en échantillons.

```js
[{type:'noteOn',offset:0,id:'lead-1',note:60,velocity:.8},
 {type:'glide',offset:64,id:'lead-1',note:67.25,seconds:.15}]
```

Le studio gère le legato polyphonique entre accords adjacents. Il apparie les notes et transmet chaque trajet au DSP en conservant l’enveloppe et la phase de la voix source. Les paramètres de réverbération, délai et filtre restent sensibles aux modulations brutales.

### Morphogen BZ

```js
import {createModule,createGenome,crossGenomes,mutateGenome} from './src/index.js';
const a = createGenome(73), b = createGenome(991);
const child = mutateGenome(crossGenomes(a,b,13), .4, 17);
const bz = createModule('morphogen-bz', {seed: 23});
bz.setGenomes(a,child);
bz.setParam('morph',.75);
```

Les fonctions génétiques retournent des objets sérialisables (version, seed, spectre, ratio, index, pitch des grains). `setGrainSource(array)` accepte un tableau PCM mono ; boucle de lecture circulaire, pitch relatif à une période. L'édition de génome et le chargement doivent être effectués entre les rendus, jamais dans la boucle échantillon.

### Navigateur

Servir le dossier via HTTP localhost (ou HTTPS en déploiement), pas depuis file://. Exécuter depuis un geste de l'utilisateur :

```js
import {makeAudioNode,schedule} from './src/browser.js';
const context = new AudioContext();
await context.resume();
const inst = await makeAudioNode(context,'orbital-k01',{params:{tune:55}});
const limiter = await makeAudioNode(context,'vector-ld1');
inst.connect(limiter).connect(context.destination);
schedule(inst,context,[{type:'trigger',time:context.currentTime+.1,id:'k1',velocity:.8}]);
inst.parameters.get('tune').setValueAtTime(47, context.currentTime+.5);
```

Les AudioParams du Worklet sont le chemin officiel pour l'automation navigateur ; les messages `schedule` portent des événements en frames absolues, pas les événements `param` du moteur hors ligne. Les événements en retard sont joués au début du bloc et comptabilisés. L'adaptateur envoie ready, erreur et niveau/crête à 20 Hz. `worklet.js` limite la file à 4096 événements ; il alloue encore quelques objets dans le traitement et doit être optimisé avant une release.

### Parallel FX

`src/parallel-fx.js` démontre le routage Dry/Compressor/Drive avec gain, pan, enable, solo, bypass/mix, et compensation entière des latences. Il accepte des branches déjà initialisées et non partagées. Les effets insérés y sont fixes ; reconstruire et faire un fondu depuis le host si la topologie change. Entrée et sortie doivent utiliser des tampons distincts. Pas d'imbrication, pas de routage de sidechain individuel ni d'édition de graphe en direct. La compensation temporelle n'annule pas les rotations de phase des filtres. Garder une marge avant le master.

## Recette exécutée

```sh
node --test tests/*.test.js
node examples/render-demo.js
```

Node 24.24.0 : **41 tests passés, 0 échec**. Pour les 21 modules, comparaison du rendu seedé à 44,1 et 48 kHz, avec blocs 64/128/256, sortie finie et écart de crête < 1e-6. Tests supplémentaires : silence des effets, crête/latence du limiteur, courbe de compression, EQ neutre/+6 dB, delay sync, chorus, quantification, filtre, isolement sidechain, glide et note-off, priorité mono, génomes, compensation parallèle, automation, bornes, choke, clap et décroissance reverb. L'adaptateur AudioWorklet est également testé avec un environnement simulé dans Node (21 processeurs, rendu non silencieux, aucun message d'erreur). Le test dans un vrai navigateur n'a pas pu être exécuté : exécutable Chromium absent dans l'environnement. La page de recette est fournie, à exécuter manuellement.

Rendu de référence : `examples/reference-loop.wav`, 4 mesures à 120 BPM, 384000 frames, stéréo 48 kHz PCM16. Chaîne : kick/snare/hat dans un rack parallèle Dry + CP-2 + Ferrum, basse Pulse B-1 duckée par kick, limiteur master et compensation de sa latence. Crête calculée avant quantification : -3,49 dBFS. Aucun test d'écoute humaine n'a été réalisé. Ce n'est pas un preset commercial ni une preuve de qualité musicale.

## Priorités suivantes (non livrées)

1. Audition comparative et réglage des presets, enveloppes, plages et volumes. Benchmarks réels Chrome/Firefox/Safari, 44.1/48/96 kHz, nombreux modules, sans rupture audio ; vérifier charge p99 et supprimer allocations/GC.
2. Suréchantillonnage des traitements non linéaires, FM et oscillateurs plus riches ; comparer spectres et aliasing (Ferrum, kick drive, Acid, Nexus, Morphogen). Limiter true-peak si nécessaire.
3. Instrumentation temps réel : données décimées de waveform, FFT, enveloppes, GR, énergie par bandes.
4. Rack dynamique, séquenceur/arrangeur, mixer, automation et Fluid Chords. Le prototype de routage n'est pas le DAW complet.
5. Warp Lab : lecteur Normal/Repitch et moteur de mise en rythme à hauteur préservée avec marqueurs ; évaluer une bibliothèque externe séparément (licences, WASM, transitoires).
6. Deuxième lot Concept Store : Spectra, Orbit, DNA, Polyrhythm, Bloom, Master Analysis, CAE, Reply, Howl, Wisp, Fjord, Braid, Breach, Rupture, Hazard ; deux synthés originaux distincts inspirés des principes graintable/hybride envisagés précédemment. Ils ne sont pas assimilés aux 21 moteurs dont les paramètres figurent déjà dans le guide DSP. Faire valider leur catalogue et leurs moteurs avant une v0.2.
