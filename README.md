# SNOT — lecteur IPTV privé (v1.8.0)

Application web privée pour regarder **uniquement vos propres flux autorisés** :
chaînes, films et séries issus de vos playlists (Xtream Codes API, URL M3U ou texte M3U).

## Fonctionnalités

- Connexion par **numéro de téléphone + mot de passe** (JWT en cookie, 30 jours).
- **Un seul appareil actif par compte** (les autres sessions sont révoquées à la connexion ;
  révocation vérifiée en base à chaque requête).
- Rôles : `admin` (créé via `/register` tant qu'aucun compte n'existe) et `client` (créés par l'admin).
- **Playlists** : API Xtream (`player_api.php`), URL M3U ou texte M3U ; synchronisation et rafraîchissement.
- **Chaînes** : lecture HLS (hls.js) avec zapping précédent/suivant.
- **Films et séries** : catalogue Xtream (`get_vod_streams`, `get_series`, `get_series_info`).
- **Curation par client** (v1.7.0) : l'admin choisit quelles chaînes chaque client peut regarder
  (page Clients → « Chaînes (n) »). La sélection est enregistrée **par URL de flux**, donc stable
  même après un rafraîchissement de la playlist. Un client qui ouvre une chaîne non autorisée obtient 404.
  Films et séries restent visibles par tous les clients.
- **Deux URL (v1.8.0)** : définissez `ADMIN_HOST` (ex. `admin.votredomaine.com`) et `CLIENT_HOST`
  (ex. `tv.votredomaine.com`) ; deux sous-domaines pointent vers la même appli Vercel et le middleware
  sépare administration et lecture (redirections automatiques selon l'URL et le rôle).
  Sans ces variables, l'appli fonctionne sur une seule URL.

## Déploiement (Vercel)

1. `git init && git add -A && git commit -m "SNOT v1.8.0"` puis push sur GitHub.
2. Sur [vercel.com](https://vercel.com), importez le dépôt.
3. Ajoutez **Storage → Postgres** (crée `POSTGRES_URL` automatiquement).
4. Variables d'environnement : `AUTH_SECRET` (générez : `openssl rand -base64 32`),
   et éventuellement `ADMIN_HOST` / `CLIENT_HOST`.
5. Déployez. Le **premier compte créé** sur `/register` devient administrateur.
6. Pour les deux URL : chez votre registrar (DNS), créez les deux sous-domaines en
   CNAME vers `cname.vercel-dns.com`, puis ajoutez-les dans Vercel (Settings → Domains).

## Développement local

```bash
cp .env.example .env.local   # renseignez POSTGRES_URL et AUTH_SECRET
npm install
npm run dev
```

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS · Vercel Postgres · jose (JWT) ·
bcryptjs · hls.js · lucide-react.
