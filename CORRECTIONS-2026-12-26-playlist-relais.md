# Playlist et relais

- Playlists Xtream et URL M3U actualisées toutes les 6 h (variable PLAYLIST_SYNC_HOURS, 0 = désactivé).
- Une liste vide ne remplace plus l'ancienne ; en automatique, une liste amputée de plus de moitié non plus.
- M3U : les catégories #EXTGRP sont lues.
- Relais (déjà actif) : abandon après 15 s sans réponse, puis bascule sur une autre version de la même chaîne en direct.

## Limites
- Non compilé, non testé avec le fournisseur.
- L'actualisation automatique demande un serveur qui reste allumé (pas Vercel/Netlify).
- Réserve adaptée au nombre de lectures en cours (STREAM_BUFFER_TOTAL_MB, 128 par défaut).
