# Corrections du 24 décembre 2026

## Plein écran unique
- L'écran web derrière le lecteur reste noir : plus de bouton, de liste, d'en-tête ni de texte.
- Changer de chaîne ne recharge plus la page (le second écran n'apparaît plus entre deux chaînes).
- Une erreur de flux s'affiche sur le plein écran, sans le fermer, avec son code.

## Liste des chaînes
- Ouverte au lancement, reste ouverte après la sélection. Seule la touche Retour la masque ; ↑/↓ la rouvre.
- Curseur visible, boutons ▲ en haut et ▼ en bas, mise à jour dès l'arrivée des chaînes.
- Correction : la sélection ne faisait plus rien après l'envoi de la liste (écouteur effacé).

## Bandeau du bas
- Supprimé (« Réservoir Vidéo / Sortie vidéo »). Barres Android remasquées.

## Compilation
- Import `androidx.media3.common.C` manquant (l'APK ne pouvait pas compiler).
- Type `Channel.address` manquant (`npm run build` échouait).
- `package-lock.json` désynchronisé (`npm ci` et Docker échouaient).

## Vérification
- Site : `npm run build` réussi.
- Android : NON compilé et NON testé sur appareil.

## À faire
1. Redéployer le site sur le VPS et Railway (`npm ci && npm run build`, puis redémarrer).
2. `npx cap sync android`, puis compiler et installer le nouvel APK.

## IA : premier plan
- Ordre des chaînes : africaines, puis foot en français, puis le reste (site, application et TVCI).
- Bouton « Lancer le tri IA Mistral » (page Playlists), aussi lancé après l'ajout ou l'actualisation d'une playlist.
- Deux dossiers créés : « Afrique » et « Foot en français » (remplis à nouveau à chaque tri).
- Sans MISTRAL_API_KEY : tri par mots-clés seulement.
- Les numéros de chaîne changent avec le nouvel ordre.
- Testé avec des chaînes d'exemple et sans clé Mistral ; l'appel à Mistral n'est pas testé.
