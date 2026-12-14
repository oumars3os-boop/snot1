# SNOTV — Application IPTV & VOD sécurisée

SNOTV est une application de streaming IPTV (Live TV, Films, Séries) avec une base PostgreSQL ou Turso/libSQL.

## 🚀 Fonctionnalités incluses (Ce que fait l'application)
- **Espace Administrateur :** Gestion des playlists M3U / Xtream Codes, synchronisation et attribution des chaînes autorisées par client en respectant les quotas d'abonnements (`nb_chaines_max`).
- **Espace Client :** Affichage exclusif des chaînes explicitement autorisées par l'administrateur (zéro chaîne par défaut sur les nouveaux comptes, pas de limitation arbitraire).
- **Lecteur Vidéo HLS & MPEG-TS :** Intégration de `hls.js` avec lecture fluide, son actif à 100%, et watchdog anti-freeze.
- **Sécurité & Confidentialité :** Hachage des mots de passe (bcrypt), sessions JWT sécurisées, anonymisation des adresses IP (SHA-256 + sel) et en-têtes de sécurité HTTP de pointe.
- **Support Capacitor :** Prêt pour l'encapsulation en application native Android (Smartphones & Android TV / Fire TV).

## ❌ Ce que l'application ne fait pas (Hors périmètre)
- Aucun contournement de blocage FAI ou de contournement de géo-restriction amont.
- Pas de double proxy complexe ou de health-check redondant sur les serveurs fournisseurs.
- Pas de capture d'écran automatisée vers le cloud.

## 🛠️ Installation et Lancement
1. Installer les dépendances :
   ```bash
   npm install
   ```
2. Copier `.env.example` vers `.env.local`, choisir un seul moteur de base de données et renseigner ses identifiants ainsi que `SESSION_SECRET` (au moins 32 octets aléatoires). Pour Turso, `TURSO_DATABASE_URL` et `TURSO_AUTH_TOKEN` sont tous deux requis.
3. Lancer le serveur de développement :
   ```bash
   npm run dev
   ```
4. Lancer le build de production :
   ```bash
   npm run build
   ```

## Configuration du serveur

Le serveur doit recevoir `SESSION_SECRET` (ou l'ancien alias `AUTH_SECRET`) et les identifiants d'un seul backend : `POSTGRES_URL` (PostgreSQL), ou `TURSO_DATABASE_URL` avec `TURSO_AUTH_TOKEN` (Turso). Pour conserver les sessions existantes lors d'une migration de variable, donnez à `SESSION_SECRET` la valeur actuelle de `AUTH_SECRET`. `LIBSQL_URL` et `LIBSQL_AUTH_TOKEN` sont des alias facultatifs. Ne publiez aucun secret dans `NEXT_PUBLIC_*`, Git ou l'application Android.

Le dépôt contient des configurations pour le déploiement VPS/PM2, Fly.io, Vercel et Docker. Il ne contient pas de configuration Netlify. Sur VPS/PM2, vérifiez que les variables sont présentes dans l'environnement du processus Node, puis redémarrez PM2 après leur modification.

Vérifiez la connexion à la base sur `/api/health` : `200` signifie que la base et son schéma répondent, `503` fournit un code d'erreur non sensible. Les migrations du schéma de l'application s'exécutent au démarrage ; `migrations/turso-channel-groups.sql` est une migration manuelle idempotente pour les tables de packs si nécessaire.

## Application Android TV native

`android-native-app` contient le client Jetpack Compose pour Android TV : connexion, chaînes, favoris, films, séries et lecture ExoPlayer. Les administrateurs peuvent aussi gérer les playlists et comptes clients. Le site web et l'application native utilisent le même backend et la même base de données distante; les fonctionnalités natives passent par les API du serveur. L'adresse du backend est définie dans `android-native-app/app/src/main/java/com/snotv/nativeapp/Config.kt`. La configuration proxy de `ProxyManager` est partagée par les requêtes API et les flux vidéo; elle reste désactivée par défaut. Ne mettez jamais de vrais identifiants de proxy dans le dépôt ou l'APK.

Générer un APK installable avec `android-native-app/gradlew.bat :app:assembleDebug` ; le fichier est créé dans `android-native-app/app/build/outputs/apk/debug/app-debug.apk`. Déployez également le backend mis à jour pour activer la lecture native des films/épisodes et la révocation des sessions de l'application. Les données affichées viennent de la base distante et des playlists du compte, pas d'un catalogue de démonstration.
