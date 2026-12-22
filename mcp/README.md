# MuzikMaker MCP — v0.3

## Architecture

- Studio Vercel : https://muzik-maker-laboratory.vercel.app/
- Worker Cloudflare : `muzikmaker-mcp`
- MCP Streamable HTTP : https://muzikmaker-mcp.boris-hanicotte.workers.dev/mcp
- Santé : https://muzikmaker-mcp.boris-hanicotte.workers.dev/health
- Durable Object SQLite `StudioBridge`, liaison `STUDIO`, migration `v1`.
- Aucun projet, fichier audio ou preset n'est stocké sur le Worker. Les seules données durables sont les identifiants de codes OAuth déjà utilisés jusqu'à leur expiration. Les requêtes d'édition passent par WebSocket vers le studio ouvert, puis l'état local, le DSP et l'historique Undo existants. Le Worker ne contrôle pas un navigateur fermé.

## Installation initiale (une seule fois)

1. Dans le tableau de bord Cloudflare > Workers & Pages > muzikmaker-mcp > Settings > Variables and Secrets, ajouter `OWNER_KEY` comme **Secret**, avec une valeur aléatoire d'au moins 32 caractères (par exemple générer 32 octets aléatoires dans un gestionnaire de mots de passe). Ne jamais mettre cette clé dans Git, une URL, une variable Vercel publique ni un message de chat.
2. Ouvrir MuzikMaker, cliquer sur `MCP · OFF` dans le pied de page et saisir cette clé. Après appairage, un jeton signé, propre à l'origine du studio, est conservé dans le navigateur. La clé brute n'est pas conservée. Le WebSocket se reconnecte avec backoff sans autre action.
3. Dans ChatGPT > Plugins > Ajouter un serveur MCP personnalisé, indiquer l'URL `/mcp`, choisir OAuth et l'enregistrement dynamique (DCR). Autoriser depuis l'écran MuzikMaker en saisissant la même clé. Le client OAuth et le jeton de renouvellement sont sans expiration automatique du côté MuzikMaker ; les jetons d'accès sont renouvelés toutes les heures. Si la plateforme ChatGPT impose une nouvelle autorisation, cette règle reste indépendante de MuzikMaker.

Le Worker refuse l'accès tant que la clé n'est pas configurée. En cas de perte ou de fuite, remplacer le secret OWNER_KEY : les jetons existants deviennent invalides. La commande « Forget browser connection » retire seulement le jeton local de cet appareil. Ne pas partager le studio avec un utilisateur non autorisé par cette clé ; il s'agit d'une installation mono-propriétaire, pas d'un fournisseur d'identité généraliste.

## Outils v0.3

| Outil | Fonction |
| --- | --- |
| `studio_status` | Présence et identifiant des onglets authentifiés |
| `list_modules` | Paramètres DSP, plages, valeurs par défaut, choix et presets. `module` cible un synthé ou un effet, `compact` liste les identifiants. |
| `get_project` | Révision, tempo, pistes, FX, mix, arrangement et cibles d’automation. `compact` résume le projet. `track_only` avec `track` cible une piste et `pattern` peut limiter ses détails. |
| `get_automation` | Points et courbes d’automation, filtrables par piste, cible, portée ou identifiant de courbe. |
| `session_info` | État du transport, piste et vue sélectionnées, disponibilité audio, niveaux récents et historique. |
| `edit_project` | Lot atomique de 1 à 64 opérations d’édition du projet. |
| `history` | Annule ou rétablit la dernière édition avec la révision actuelle. |
| `transport` | Lecture, pause, arrêt et positionnement. Activer Audio on dans le studio avant de lancer la lecture. |
| `audition` | Joue un coup de batterie ou un accord de synthé temporaire. Activer Audio on dans le studio avant l’écoute. |
| `focus` | Ouvre une vue du studio et sélectionne éventuellement une piste ou un clip. |

Le schéma des opérations est dans `contract.js`. Toujours récupérer la révision via get_project avant d'éditer. Une modification manuelle intermédiaire invalide cette révision. En cas de timeout, relire avant de recommencer ; pas de réexécution automatique des écritures. Lorsque plusieurs onglets sont ouverts, fournir le studio_id de l'onglet voulu. Toutes les valeurs DSP utilisent les unités des modules. Les indices de pattern et d'arrangement commencent à zéro.

Dans `edit_project`, `remove_track` supprime une piste et `remove_tracks` supprime plusieurs pistes avec leurs clips et automations. Le studio conserve au moins une piste. `move_track` change l’ordre des pistes et `duplicate_track` copie la piste, ses clips et ses automations par défaut. Le lot complet peut être annulé via `history`.

`set_notes` et `set_steps` éditent le piano roll ou le drum sequencer par lot. `transform_notes` transpose, quantifie ou ajuste la vélocité d’une plage. `copy_pattern` et `clear_pattern` agissent sur une piste ou sur toutes les pistes, automations comprises par défaut. `trim_clip` ajuste les bords d’un clip, `edit_clip_group` déplace, copie, duplique ou supprime une sélection de clips et `resize_song` règle la longueur du morceau. `edit_automation` met à jour ou retire des points d’une courbe existante.

Pour glisser automatiquement entre deux accords sur un synthé polyphonique, faire commencer les notes d’arrivée au pas où se terminent les notes de départ. Régler `slide: true`, `glide` et `curve` sur les notes d’arrivée. Le moteur conserve les notes communes et minimise le déplacement des autres voix.

`set_midi_period` règle un cycle MIDI indépendamment de la grille de batterie. En 1/16, utiliser `length: 1024` pour 64 mesures. Placer ce pattern dans un seul `add_clip` de 1 024 pas. En lecture, `get_project` avec `track`, `detail: true`, `pattern`, `from` et `to` peut retourner les notes d’une plage plutôt que le pattern complet.

`merge_midi_clips` fusionne les clips MIDI d’une même piste en un clip doté d’un pattern indépendant. Fournir `clips` avec les UUID ou alias des clips et, au besoin, `name` et `alias` pour le résultat. Les répétitions, offsets et automations sont inscrits dans la nouvelle phrase. Les silences gardent leur durée.

`edit_glide_links` reproduit le tracé et le clic droit du piano roll. Chaque entrée `{"from":"source","to":"destination","curve":0.5}` lie deux UUID de notes ou deux alias créés par `add_note` dans le même lot. Le glide commence au bord droit de la source et se termine au bord gauche de la destination. Réutiliser la source pour des cibles simultanées crée une branche par destination, avec sa propre courbe. Plusieurs sources peuvent arriver sur la même destination. Chaque voix garde sa hauteur de départ et rejoint la destination au début de la note. Utiliser `{"from":null,"to":"destination","remove_from":"source"}` pour supprimer un seul lien. Sans `remove_from`, toutes les sources sont retirées. Pour repasser en automatique via `edit_note`, régler `glideFrom: null` et `slide: true`.

Par exemple, `list_modules` avec `{"module":"nexus-f4"}` donne les paramètres de Nexus. Utiliser l’identifiant de la piste comme `unit` dans `set_parameters` ou `reset_parameters`. Les anciens patches de Pulse, Atlas et Nexus gardent leur moteur Legacy tant que `schemaVersion` vaut 1. Charger un preset V2 ou régler `schemaVersion` à 2 pour exploiter le nouveau moteur.

Pour Pulse B‑1, `list_modules` expose les paramètres et les quatre noms de presets. `set_pulse_preset` charge un preset V2. `set_parameters` règle par exemple `shapeA`, `interactionMode`, `modDepth`, `harmonic3` et les champs `route1Source` à `route8Polarity`. La version de l’instrument se choisit avec `schemaVersion` (1 pour Legacy, 2 pour V2). Les identifiants historiques `shape`, `sub`, `envelope`, `cutoff` et `resonance` gouvernent le moteur Legacy.

Pour Nexus F‑4, `set_nexus_preset` charge un preset V2 et `set_nexus_algorithm` applique un des douze graphes répertoriés par `list_modules`. Modifier les liaisons par lot avec `set_parameters`. Par exemple `edge21Mode` sélectionne le type de modulation de l’opérateur 2 vers l’opérateur 1, `edge21Amount` règle la profondeur et `edge21Delay` distingue liaison instantanée et retour à un échantillon. Les cycles instantanés sont rejetés lors de la validation du lot.

Pour Atlas S‑2, `set_atlas_preset` charge un preset V2 et `atlas_scene` mémorise les réglages de base ou rappelle une des quatre scènes. Les paramètres Orbit, oscillateurs, filtres, LFO, effets et matrice sont exposés dans `list_modules`. `set_automation` accepte notamment `orbitX` et `orbitY`.

Pour Morphogen BZ, `list_modules` expose les modes et les indices de presets. `get_project` avec `track` et `detail: true` retourne le patch complet. `set_morphogen` accepte un mode, un preset, une graine, les opérations génétiques, les 32 harmoniques et les gènes FM et granulaires. Utiliser `set_parameter` et `set_automation` pour les macros et les autres paramètres exposés.

L’arrangeur accepte `add_clip`, `edit_clip` et `split_clip` en pas de séquenceur. Les clips se manipulent par UUID, ou par alias défini plus tôt dans le lot. `set_loop` règle la plage de boucle et `set_section` place un repère. `edit_note` modifie ou retire une note par UUID. `transport` accepte `seek` avec `step`.

- `split_clip` coupe un clip à `at` en pas du morceau et peut donner un alias au clip de droite. `split_clips` prend un tableau `clips` et coupe les clips sélectionnés qui traversent `at`. Les IDs renvoyés correspondent aux nouveaux clips de droite.
- `split_notes` prend `track`, `pattern`, `ids` et `at` en pas locaux au pattern. La position peut être fractionnaire. Les fragments de gauche gardent leur UUID et les nouveaux fragments de droite sont renvoyés dans `results`. Pour une seule note, `alias` permet de réutiliser le fragment de droite dans le même lot.

Exemple : dans `edit_project`, fournir la révision retournée par get_project et les opérations suivantes :

```json
[
  {"op":"set_tempo","bpm":174},
  {"op":"add_track","type":"morphogen-bz","alias":"pad","name":"Atmosphere"},
  {"op":"add_note","track":"pad","pattern":0,"start":0,"note":48,"duration":8,"velocity":88},
  {"op":"add_effect","track":"pad","type":"ferrum","alias":"drive"},
  {"op":"set_parameter","unit":"drive","parameter":"drive","value":5},
  {"op":"set_mix","track":"pad","gain":-8,"pan":0}
]
```

Pas de traitement d'échantillons, de routing parallèle ou d'exécution arbitraire via MCP à ce stade. Seuls les contrôles réellement présents dans le moteur sont disponibles.

**Chroma V2** utilise l’identifiant `chroma-v2` avec `add_effect`. `list_modules` expose les paramètres et les choix numériques. Utiliser `set_parameter` ou `set_parameters` avec l’UUID ou l’alias de l’effet. Chaque bande de 1 à 16 utilise `enabledN`, `typeN`, `freqN`, `gainN`, `qN` et `slopeN`. Le mode de canal, le niveau de sortie, le solo, l’activation et le bypass sont aussi pilotables. Les réglages d’affichage `pre`, `post`, `fft` et `range` sont modifiables sans créer de courbe d’automation.

## Déploiement et développement

Le Worker a été déployé via l'API Cloudflare à partir des quatre fichiers JS de ce répertoire : worker.js (main module), auth.js, protocol.js et contract.js. Le manifeste d'upload initial est dans deployment.json. Pour les mises à jour, conserver les secrets existants (keep_bindings) et ne pas réappliquer la migration initiale. Vérifier la configuration dans Cloudflare avant publication. Le protocole est volontairement minimal, compatible Streamable HTTP JSON sans session MCP. Les clients MCP 2025-11-25 / 2025-06-18 / 2025-03-26 sont pris en charge ; la compatibilité avec ChatGPT est à vérifier de bout en bout après appairage.

Tests : `npm test` (studio, DSP, OAuth/PKCE, contrat MCP, révisions et édition). Le serveur Node local sert l'interface, pas le serveur MCP ; son navigateur peut s'appairer au Worker. Le Worker n'accepte les origines de navigateur que du domaine Vercel ci-dessus et de localhost/127.0.0.1 en développement.

Références : [Cloudflare remote MCP](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/), [OpenAI OAuth](https://developers.openai.com/plugins/build/auth), [DO WebSockets](https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/).

## Diagnostics MCP v0.3.5

- `transport` : play, pause, stop et seek (step à zéro). Audio on doit avoir été activé localement.
- `focus` : la vue settings est également accessible.
- `session_info` : résumé actuel des diagnostics, sans liste de modules.
- `get_performance` : état actuel, mesures DSP par unité, historique local à 1 Hz (300 échantillons maximum). Arguments limit (1–60, défaut 15), offset (0–299, défaut 0) et include_modules (défaut true). L'historique ne contient ni audio ni projet et est effacé au rechargement. Les intervalles en arrière-plan peuvent être plus longs.
- Activer DSP profiler dans Settings pour obtenir les timings. La charge DSP est un rapport temps de calcul / durée d'un bloc de 128 frames, pas le pourcentage CPU global. La mémoire PCM du tampon est mesurée en octets ; les statistiques du heap JS dépendent du navigateur et ne représentent pas la RAM globale. Les mesures absentes, désactivées ou périmées sont nulles.


## Moniteur audio MCP v0.3.6

- `audio_monitor` start/status/stop : mémoire roulante locale de 30 secondes du Master post-limiteur (y compris les silences émis lors des ruptures du tampon de lecture). Désactivée par défaut, effacée par stop, par reconfiguration audio ou par rechargement. Un seek réinitialise l'historique pour éviter les extraits discontinus. Aucun microphone ni transfert continu. Le bouton Settings permet d'activer ou d'arrêter localement la capture.
- `capture_audio` : extrait stéréo PCM16 WAV de 0,25 à 5 s, débit maximal 48 kHz ; offset_seconds permet de remonter dans le tampon. Le résultat MCP est un bloc audio natif et des métadonnées JSON, pas du base64 dans le texte.
- `analyze_spectrum` : FFT Hann 4096 points, puissance moyenne stéréo par bandes, pics, centroïde ; maximum 32 fenêtres par extrait.
- `analyze_mix` : RMS non pondéré, sample peak, crest factor, échantillons saturés, corrélation stéréo et pourcentage d'énergie Side. Pas de vrais LUFS ou true peak à ce stade. Silence = dBFS null.
- `render_audio` : rendu hors temps réel (master ou piste solo, sidechain conservée), limité à 5 secondes, accessible même si Audio on est désactivé. Démarrer avec action start et start_step, seconds, track facultatif ; lire avec action read et job_id. Disponible seulement à l'arrêt au lancement pour éviter la contention CPU ; cancel supprime le job. Un seul job conservé. Un rendu qui débute au milieu du morceau peut différer des tails de l'audio live.
- FFT, métriques, encodage et rendu hors temps réel sont exécutés dans un Worker dédié. Seule la copie PCM bornée est faite dans l'AudioWorklet ; allocation supplémentaire d'environ 10,1 Mio à 44,1 kHz quand activé. Les analyses n'envoient pas de PCM ; seuls capture_audio et render_audio/read transmettent un extrait demandé, via le bridge authentifié existant. Aucun extrait stocké côté Cloudflare.
- La compatibilité du bloc audio avec l'interface et le modèle ChatGPT doit être validée sur une session réelle.
