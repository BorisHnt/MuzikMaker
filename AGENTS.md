# MuzikMaker — Consignes de développement

## Fidélité Penpot obligatoire

Les planches Penpot créées pour MuzikMaker sont les maquettes originales du propriétaire. Pour toute implémentation ou refonte d'une interface maquettée, **la planche validée est la source de vérité visuelle**, pas une inspiration ni une suggestion. Ne pas redessiner librement, simplifier, remplacer par un design system générique ou modifier la disposition. Une modification esthétique non demandée doit être proposée au propriétaire avant d'être implémentée.

### Avant de coder
1. Identifier le module, la version, la vue et l'identifiant exact de la planche dans le fichier Penpot. Ne pas choisir une ancienne version ou la planche simplement sélectionnée sans vérification.
2. Lire l'arborescence et les propriétés de la planche, récupérer son export PNG de référence à 1× et son SVG / styles / assets quand disponibles. Vérifier que l'identifiant, les dimensions et le contenu de l'export correspondent bien à la planche demandée.
3. Relever les dimensions, positions, espacements, typographies (famille, graisse, taille, hauteur de ligne), couleurs HEX, opacités, bordures, rayons, ombres, dégradés, icônes et logo dans Penpot. Mesurer, ne pas inventer.
4. Si Penpot n'est pas accessible et qu'aucun export de la bonne version n'est disponible, demander la référence au propriétaire. Ne pas annoncer une reproduction fidèle sur la base de suppositions.

### Pendant l'implémentation
- Le rack MuzikMaker a une largeur nominale de **800 px** (sauf vue explicitement conçue autrement). Respecter les dimensions et proportions de la planche à cette largeur, y compris les espacements internes et les positions des contrôles. Le projet est conçu pour PC, souris et clavier.
- Reproduire fidèlement la signature graphique propre à chaque module, les états (actif, inactif, sélection, focus, bypass, etc.) ainsi que tous les contrôles visibles. Ne pas appliquer les mêmes boutons ou panneaux standardisés à tous les modules.
- Réutiliser les vrais assets exportés, notamment le logo MM vectoriel. Ne pas substituer d'icône ou de police approximative silencieusement.
- Construire de vrais contrôles interactifs, accessibles et reliés au DSP ; ne pas utiliser une image de la façade comme interface fonctionnelle. Les graphes, scopes et courbes doivent afficher des données réelles et respecter la géométrie et le style de la maquette. Les valeurs d'exemple dans le design ne sont pas forcément des valeurs de preset obligatoires.
- Préserver les fonctionnalités existantes, la compatibilité des projets et les données de l'utilisateur. Séparer les adaptations fonctionnelles nécessaires de toute modification de design.

### Validation visuelle obligatoire avant de déclarer le travail terminé
1. Démarrer le studio local, ouvrir le module et la même vue, appliquer le preset / état correspondant autant que possible. Attendre le chargement des polices et assets.
2. Capturer la façade seule à 800 px, zoom navigateur 100 %, DPR 1 lorsque possible ; mêmes dimensions et conditions que l'export Penpot. Figer les éléments animés ou les comparer séparément.
3. Comparer export Penpot et capture navigateur côte à côte, par superposition à 50 % et/ou par diff pixel. Vérifier les positions et dimensions des blocs, la typographie, les couleurs, contours, courbes, icônes, et la densité visuelle. Corriger tous les écarts intentionnellement non autorisés ; viser une concordance géométrique au pixel (écarts techniques d'anticrénelage ou rendu de police documentés, pas de décalage visible accepté).
4. Recapturer après correction, pour chaque vue maquettée et pour les états significatifs. Tester les interactions et le DSP en complément du visuel.
5. Le compte rendu final indique la planche et la version utilisées, les captures de comparaison, les tests effectués, et tout écart restant avec raison technique. Si une comparaison n'a pas pu être faite, l'indiquer explicitement et ne pas qualifier le résultat de fidèle ou terminé. Une simple compilation réussie n'est pas une validation visuelle.

### Références Penpot actuelles
Fichier original [01 — Rack design exploration](https://design.penpot.app/?screen=workspace&team-id=17193a1f-939a-80b5-8008-c630cfbe25d2&file-id=250bbed6-231d-8173-8009-1f4380d78849&page-id=250bbed6-231d-8173-8009-1f4380d7884a).
- CHROMA EQ V2 — 800 × 704 px, board `cfcebe80-e587-80a3-8009-20b8f0b98ab0`.
- ABYSS B-16 V1 / CORE — 800 × 1110 px, board `cfcebe80-e587-80a3-8009-20c054930563`.
- Pour les autres modules et vues, rechercher la planche exacte et la dernière version validée avec le propriétaire. Ces règles s'appliquent également aux prochaines maquettes.

### Critère de livraison
Une implémentation dont l'apparence diffère substantiellement de la maquette validée est **incomplète**, même si le code fonctionne. Ne pas substituer une interprétation personnelle à la direction artistique du propriétaire.
