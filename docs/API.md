# Documentation API Native & Points d'accroche SNOTV (v1)

Cette documentation décrit l'ensemble des endpoints REST versionnés `/api/v1/...`, l'authentification par jeton `Bearer`, la connexion Temps Réel Server-Sent Events (SSE) et les points d'accroche `window.NativeBridge` pour la création d'applications natives (Android TV, iOS, Capacitor).

---

## 🔑 1. Authentification & Jetons Bearer

### POST `/api/v1/auth/login`
Connexion et génération d'un jeton d'accès natif sécurisé.

**Headers :**
- `Content-Type: application/json`

**Body JSON :**
```json
{
  "mac": "00:1A:79:AA:BB:CC",
  "password": "votre_mot_de_passe",
  "deviceId": "android-tv-box-123",
  "deviceName": "Nvidia Shield TV"
}
```

**Réponse 200 OK :**
```json
{
  "ok": true,
  "role": "client",
  "token": "snot_app_token_a1b2c3d4...",
  "expiresAt": "2027-01-01T00:00:00.000Z"
}
```

---

## 📺 2. Catalogue de Chaînes Client

### GET `/api/v1/channels`
Récupère uniquement la liste des chaînes autorisées pour l'utilisateur connecté.

**Headers :**
- `Authorization: Bearer snot_app_token_a1b2c3d4...`

**Réponse 200 OK :**
```json
{
  "total": 5,
  "channels": [
    {
      "id": "1::0",
      "name": "Canal+ Sport HD",
      "logo": "https://snot.tv/logos/canal_sport.png",
      "group": "Sport"
    }
  ]
}
```

---

## 🎥 3. Lecture Vidéo & Tickets de Streaming

### GET `/api/v1/stream/ticket?id=1::0`
Génère une URL de streaming signée HMAC pour la chaîne spécifiée.

**Headers :**
- `Authorization: Bearer snot_app_token_a1b2c3d4...`

**Réponse 200 OK :**
```json
{
  "id": "1::0",
  "title": "Canal+ Sport HD",
  "playbackUrl": "/api/stream?u=...&e=...&s=..."
}
```

---

## 📡 4. Connexion Temps Réel (SSE)

### GET `/api/v1/realtime`
Ouverture d'un canal Server-Sent Events (SSE).

**Headers :**
- `Authorization: Bearer snot_app_token_a1b2c3d4...`

**Événements diffusés :**
- `channel_update` : Mise à jour de la liste des chaînes assignées.
- `session_revoked` : Déconnexion immédiate (session ouverte ailleurs).
- `account_suspended` : Suspension ou expiration du compte.

---

## 📱 5. Points d'accroche NativeBridge (`window.NativeBridge`)

Lorsque l'application web s'exécute dans une coque native (WebView / Capacitor), elle vérifie l'existence de l'objet `window.NativeBridge` :

```javascript
if (window.NativeBridge && typeof window.NativeBridge.play === 'function') {
  window.NativeBridge.play(streamUrl, title);
}
```
Si présent, le lecteur natif (ExoPlayer ou libVLC) prend le relais de la vidéo.
