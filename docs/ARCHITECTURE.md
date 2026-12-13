# CARLYX AI STUDIO — Architecture du socle

## Responsabilités
- Configuration : src/config.js valide et centralise les variables d'environnement.
- Transport HTTP : src/app.js construit le serveur et sert les ressources autorisées.
- Routes : src/routes/ définit les contrats HTTP et orchestre les cas d'usage.
- Sécurité : src/security/ contient le contrôle d'accès et le limiteur.
- Validation : src/validation/ contrôle les données avant tout appel fournisseur.
- Fournisseurs : src/providers/ encapsule les API externes et protège leurs secrets.
- HTTP : src/http/ centralise les réponses et la lecture JSON.

## Flux chat
1. Le navigateur appelle /api/chat.
2. Le routeur vérifie méthode et jeton.
3. Le limiteur applique le quota IP.
4. Le validateur normalise et limite l'historique.
5. L'adaptateur Qwen exécute l'appel distant avec timeout.
6. Le routeur renvoie une réponse JSON uniforme.

## Domaines vidéo préparés
Les futurs domaines métier seront Project (intentions, langue, format, style, durée, statut), Scene (ordre, durée, prompt, personnages, approbation), GenerationJob (fournisseur, identifiant distant, tentatives, coût estimé, état) et Asset (fichier, type MIME, taille, stockage, métadonnées). Les dépôts et contrats persistants seront créés avec la phase de production correspondante, sans simuler une base de données aujourd'hui.

## Limites connues
- Aucun compte, rôle, stockage durable ou moteur vidéo n'est implémenté.
- Le jeton reste partagé.
- Le limiteur est en mémoire, se réinitialise au redémarrage et n'est pas partagé entre instances.

## Évolution
Introduire des interfaces ProjectRepository, SceneRepository et AssetRepository avec un adaptateur de stockage réel quand la base de données et le stockage seront choisis. Remplacer le limiteur mémoire par un magasin partagé avant le passage multi-instance.
