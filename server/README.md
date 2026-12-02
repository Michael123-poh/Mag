# API GAIA

Serveur Node.js (Express) entre le site (React) et la base MySQL.

## Démarrer

1. Base de données : exécuter `database/schema.sql`, puis `database/seed.sql` (données fictives) dans MySQL.
   Si la base a été créée avec l'ancienne version du schéma : exécuter d'abord `database/migration_cout.sql`.
2. Réglages : copier `server/.env.example` en `server/.env` (déjà fait en local) et vérifier `DB_USER` / `DB_PASSWORD`.
3. Installer et lancer (depuis la racine du projet) :
   ```
   npm run api:install
   npm run api          # API sur http://127.0.0.1:3001
   npm run dev          # site sur http://localhost:5173 (transmet /api à l'API)
   ```
4. Se connecter avec `michael@gaia.test` / `Gaia@2026!` (comptes de démonstration, voir `database/seed.sql`).

## Déploiement sur Hostinger

Le dépôt contient deux applications distinctes : le site Vite (racine du dépôt) et cette API Express (`server/`). Un déploiement Git de fichiers statiques ne lance pas l'API : il faut déployer le serveur Node.js comme application Web App Hostinger, sur un domaine ou sous-domaine qui lui est propre. Hostinger prend en charge Express sur ses offres Web/Cloud compatibles ; sur VPS, le processus et le proxy inverse se configurent manuellement.

### API sur un sous-domaine séparé

1. Dans Hostinger, créez une application **Web App / Node.js** sur un sous-domaine dédié (par exemple `api.votre-domaine.tld`) et sélectionnez le dépôt GitHub. Le dossier racine de l'application doit être `server` ; le fichier de démarrage est `src/index.js` et le gestionnaire de paquets est npm. Choisissez Node.js 20 ou plus récent.
2. Renseignez les variables d'environnement de l'API : `NODE_ENV=production`, `JWT_SECRET` (secret aléatoire d'au moins 32 caractères), `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `COOKIE_SECURE=true`, `CORS_ORIGIN=https://votre-sous-domaine-front.tld` et `TRUST_PROXY=1`. `PORT` est fourni par Hostinger.
3. Créez la base MySQL sur Hostinger et importez `database/schema.sql`, puis les migrations nécessaires. Créez un compte administrateur à mot de passe fort ; ne mettez pas les comptes ou mots de passe de démonstration en production.
4. Dans les variables de build du site, définissez `VITE_API_URL=https://api.votre-domaine.tld`, puis reconstruisez/redéployez le front. Cette URL est publique et n'est pas un secret.
5. Vérifiez `https://api.votre-domaine.tld/api/health` : une réponse `{"ok":true}` confirme que l'API répond. Ensuite vérifiez la connexion depuis le site.

Les cookies de session sont `httpOnly`, `Secure` en production et utilisent `SameSite=Lax`. L'API et le site devraient donc être servis en HTTPS sous le même domaine principal (par exemple `app.example.com` et `api.example.com`) pour que le navigateur transmette la session. Si le front et l'API sont sur des domaines principaux différents, il faudra adapter la politique du cookie et le déploiement HTTPS.

Si votre offre ne propose pas le déploiement Node.js, hébergez l'API sur un VPS ou un autre fournisseur Node.js, configurez `VITE_API_URL` avec son URL HTTPS, et autorisez seulement l'origine exacte du front dans `CORS_ORIGIN`. La base doit également être joignable depuis cet hébergeur (IP autorisée en accès MySQL distant, si prise en charge).

## Sécurité en place

- Session dans un cookie `httpOnly` + `SameSite=Lax` (+ `Secure` en production), jeton signé, 8 h.
- Mots de passe chiffrés avec bcrypt ; message d'erreur unique à la connexion ; 10 essais ratés / 15 min / adresse.
- Droits vérifiés côté serveur à chaque requête, par rubrique (`gerer_clients`, `gerer_stock`, …).
- Requêtes SQL toujours paramétrées ; entrées validées (zod) ; identifiants d'URL contrôlés.
- En-têtes de sécurité (helmet), limite de débit, corps de requête limité à 10 Ko, erreurs internes jamais détaillées.
- Toute écriture exige l'en-tête `X-Requested-With: gaia` (protection contre les requêtes venues d'un autre site).

## Avant la mise en production

## Lecteur d'imprimante sur un poste du bureau

Le lecteur autonome interroge l'imprimante en SNMP sur le réseau local, puis enregistre les relevés directement dans MySQL Hostinger. Il ne lance pas un second serveur HTTP et n'expose donc pas l'API sur le PC. Une coupure arrête les lectures ; Windows peut relancer le lecteur au redémarrage du poste.

1. Dans Hostinger → **Websites → Manage site → Databases → External connections**, autorisez uniquement l'IP publique sortante du bureau. N'activez pas **Any IP**. Utilisez le host, le nom de base, l'utilisateur et le mot de passe indiqués dans **Connection**.
2. Sur l'API `apis.gaiaimagine.com`, ajoutez `MACHINES_POLL=off` puis redéployez/redémarrez l'API. Cela évite que le cloud essaie de joindre l'IP privée de l'imprimante.
3. Sur le poste Windows du bureau, installez Node.js 22, clonez le dépôt, ouvrez PowerShell dans `server` et lancez `npm install`.
4. Copiez `server/.env.example` vers `server/.env`. Remplissez `DB_HOST` avec le host distant Hostinger (pas `127.0.0.1`), puis `DB_PORT=3306`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`. Renseignez un `JWT_SECRET` aléatoire d'au moins 32 caractères (requis au chargement de la configuration), `MACHINES_POLL=on`, `MACHINES_READER_ONLY=on`, `MACHINES_READER_MACHINE_ID` avec l'ID de la machine dans GAIA, et `SNMP_COMMUNITY` avec la communauté SNMP configurée sur l'imprimante. Les autres variables d'API peuvent rester locales ; ne publiez jamais le `.env`.
5. Depuis `server`, lancez `npm run reader`. Le terminal doit afficher `Lecteur GAIA local démarré...` ; l'état de l'imprimante dans GAIA se mettra à jour au prochain cycle.
6. Après validation manuelle, créez une tâche du Planificateur de tâches Windows : déclencheur **Au démarrage**, exécuter même si l'utilisateur n'est pas connecté, action `npm.cmd` avec argument `run reader` et dossier de démarrage `...\Mag\server`. Ajoutez un délai de 1 à 2 minutes après le démarrage pour laisser le réseau se connecter, et activez le redémarrage en cas d'échec.

Après une panne de courant, le lecteur reprendra lorsque le poste redémarre, que la connexion réseau est de retour et que la tâche planifiée s'exécute. Il ne peut pas lire pendant la coupure. Si l'IP publique du bureau change, mettez à jour l'IP autorisée chez Hostinger.

- Supprimer les comptes de démonstration, générer un nouveau `JWT_SECRET`, vider `APP_TODAY`.
- Servir le site et l'API en HTTPS, mettre `NODE_ENV=production` et `COOKIE_SECURE=true`.
- Créer un utilisateur MySQL dédié (droits limités à la base `gaia`) au lieu de `root`.
