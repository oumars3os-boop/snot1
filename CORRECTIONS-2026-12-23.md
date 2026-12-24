# Corrections du 23 décembre 2026

## Corrigé
1. Connexion impossible en HTTP : le cookie était toujours "secure" en production (`src/lib/auth.ts`).
2. Les liens de lecture restaient valides jusqu'à 12 h après révocation ou fin d'abonnement (`api/stream`, contrôle mis en cache 15 s).
3. Application TV : le jeton de l'administrateur était révoqué dès la connexion (`MainActivity.kt`).
4. Lecteurs Android : flux HLS relayé non reconnu (`ExoPlayerView.kt`, `ExoPlayerManager.java`).
5. Lecteur Capacitor : les playlists HLS en direct ne passent plus par le cache.
6. Application TV : vue non rattachée au nouveau lecteur et erreur persistante au zapping.
7. Films/séries : limite de 500 ignorée (48 éléments seulement).
8. Zapping et numéros de chaîne : ordre différent de la liste affichée.
9. Inscription : la clé de signature des sessions servait aussi de clé développeur.
10. Restauration de session : un jeton expiré le jour même pouvait être accepté.
11. Validation de la durée d'abonnement et du corps de la réinitialisation de mot de passe.
12. Application Capacitor : les deux adresses restent actives (VPS en premier, Railway en secours, Android 6+).
13. Ajout de `android-native-app/gradlew` (Linux/macOS).

## À faire de votre côté
- Définir `DEV_SECRET` si vous créez des comptes admin avec une clé développeur.
- `npm ci && npm run build`, puis `npx cap sync android`, puis compiler les deux APK.
- Tester : connexion, lecture en direct, film, zapping, coupure réseau.

## Non modifié (à décider)
- Le serveur est en HTTP : mots de passe et jetons circulent en clair. Mettre HTTPS.
- Aucune limite sur les tentatives de connexion.
- Un renouvellement d'abonnement repart d'aujourd'hui : les jours restants sont perdus.
- Le manifeste Android demande beaucoup de permissions (caméra, micro, position...).
- Les films/séries sont convertis en `.m3u8` : vérifier que votre fournisseur le permet.
- L'application TV charge au maximum 500 films et 500 séries.

## Vérification
Contrôle TypeScript avant/après sans dépendances installées : pas d'erreur de logique nouvelle visible.
Rien n'a été compilé (ni Next.js ni APK) ni testé sur un appareil.

## Ajout : adresse par client
Clients → chaînes d'un client → « Adresse utilisée par ce client », puis « Enregistrer la sélection ».
- Automatique : VPS, Railway en secours.
- VPS ou Railway : le site et l'application Capacitor redirigent le client après connexion. Il se reconnecte sur la nouvelle adresse.
- Les deux serveurs doivent utiliser la même base de données et cette version du code.
- L'application TV native (Compose) n'applique pas ce choix.
- En cas de panne de l'adresse choisie, l'application reste 10 minutes sur l'autre.

## Ajout : playlists par adresse
- Page Playlists : choisir « VPS », « Railway » ou « Les deux » (à l'ajout ou dans la liste).
- Les playlists existantes restent sur « Les deux » tant que vous ne les changez pas.
- Les clients ne voient que les chaînes, films et séries des playlists de l'adresse utilisée.
- Dans la sélection d'un client, la liste suit l'adresse choisie. Les chaînes déjà cochées de l'autre adresse restent enregistrées.

## Ajout : assistant IA
- « Mes programmes » → écrire la demande → « Proposer des dossiers » → « Enregistrer » ceux à garder.
- Un dossier enregistré s'applique ensuite à un client comme n'importe quel pack.
- Nécessite la variable `MISTRAL_API_KEY` sur chaque serveur (service Mistral, selon leurs tarifs).
- Seuls les noms de chaînes et de catégories sont envoyés à Mistral, jamais les URL.
- Le tri automatique existant utilise maintenant `mistral-small-latest` (ancien modèle `mistral-tiny` retiré).
