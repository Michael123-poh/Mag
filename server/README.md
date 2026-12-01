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

- Supprimer les comptes de démonstration, générer un nouveau `JWT_SECRET`, vider `APP_TODAY`.
- Servir le site et l'API en HTTPS, mettre `NODE_ENV=production` et `COOKIE_SECURE=true`.
- Créer un utilisateur MySQL dédié (droits limités à la base `gaia`) au lieu de `root`.
