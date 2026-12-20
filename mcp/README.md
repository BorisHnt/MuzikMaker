# MuzikMaker MCP — v0.1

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

## Outils v0.1

| Outil | Fonction |
| --- | --- |
| `studio_status` | Présence et identifiant des onglets authentifiés |
| `list_modules` | Modules DSP, plages des paramètres, valeurs par défaut |
| `get_project` | Tempo, pistes, FX, mix, arrangement et cibles d'automation ; détails des notes et courbes d'une piste sur demande |
| `edit_project` | Lot atomique de 1 à 64 opérations ; ajout de pistes/FX, paramètres, notes/glides, pas, mix, arrangement, automations |
| `transport` | Lecture, pause, arrêt ; Audio on doit avoir été cliqué manuellement une première fois |

Le schéma des opérations est dans `contract.js`. Toujours récupérer la révision via get_project avant d'éditer. Une modification manuelle intermédiaire invalide cette révision. En cas de timeout, relire avant de recommencer ; pas de réexécution automatique des écritures. Lorsque plusieurs onglets sont ouverts, fournir le studio_id de l'onglet voulu. Toutes les valeurs DSP utilisent les unités des modules. Les indices de pattern et d'arrangement commencent à zéro.

Pour Pulse B‑1, `list_modules` expose les paramètres et les quatre noms de presets. `set_pulse_preset` charge un preset V2. `set_parameters` règle par exemple `shapeA`, `interactionMode`, `modDepth`, `harmonic3` et les champs `route1Source` à `route8Polarity`. La version de l’instrument se choisit avec `schemaVersion` (1 pour Legacy, 2 pour V2). Les identifiants historiques `shape`, `sub`, `envelope`, `cutoff` et `resonance` gouvernent le moteur Legacy.

Pour Nexus F‑4, `set_nexus_preset` charge un preset V2 et `set_nexus_algorithm` applique un des douze graphes répertoriés par `list_modules`. Modifier les liaisons par lot avec `set_parameters`. Par exemple `edge21Mode` sélectionne le type de modulation de l’opérateur 2 vers l’opérateur 1, `edge21Amount` règle la profondeur et `edge21Delay` distingue liaison instantanée et retour à un échantillon. Les cycles instantanés sont rejetés lors de la validation du lot.

Pour Atlas S‑2, `set_atlas_preset` charge un preset V2 et `atlas_scene` mémorise les réglages de base ou rappelle une des quatre scènes. Les paramètres Orbit, oscillateurs, filtres, LFO, effets et matrice sont exposés dans `list_modules`. `set_automation` accepte notamment `orbitX` et `orbitY`.

Pour Morphogen BZ, `list_modules` expose les modes et les indices de presets. `get_project` avec `track` et `detail: true` retourne le patch complet. `set_morphogen` accepte un mode, un preset, une graine, les opérations génétiques, les 32 harmoniques et les gènes FM et granulaires. Utiliser `set_parameter` et `set_automation` pour les macros et les autres paramètres exposés.

L’arrangeur accepte `add_clip`, `edit_clip` et `split_clip` en pas de séquenceur. Les clips se manipulent par UUID, ou par alias défini plus tôt dans le lot. `set_loop` règle la plage de boucle et `set_section` place un repère. `edit_note` modifie ou retire une note par UUID. `transport` accepte `seek` avec `step`.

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

## Déploiement et développement

Le Worker a été déployé via l'API Cloudflare à partir des quatre fichiers JS de ce répertoire : worker.js (main module), auth.js, protocol.js et contract.js. Le manifeste d'upload initial est dans deployment.json. Pour les mises à jour, conserver les secrets existants (keep_bindings) et ne pas réappliquer la migration initiale. Vérifier la configuration dans Cloudflare avant publication. Le protocole est volontairement minimal, compatible Streamable HTTP JSON sans session MCP. Les clients MCP 2025-11-25 / 2025-06-18 / 2025-03-26 sont pris en charge ; la compatibilité avec ChatGPT est à vérifier de bout en bout après appairage.

Tests : `npm test` (studio, DSP, OAuth/PKCE, contrat MCP, révisions et édition). Le serveur Node local sert l'interface, pas le serveur MCP ; son navigateur peut s'appairer au Worker. Le Worker n'accepte les origines de navigateur que du domaine Vercel ci-dessus et de localhost/127.0.0.1 en développement.

Références : [Cloudflare remote MCP](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/), [OpenAI OAuth](https://developers.openai.com/plugins/build/auth), [DO WebSockets](https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server/).
