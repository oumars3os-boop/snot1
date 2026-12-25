# Réserve de vidéo (lecteur du site)
- 10 s accumulées avant l'image (15 s d'attente au plus), 8 s après une coupure.
- Direct : lecture un peu plus en retard sur le direct.
- Réglage : START_RESERVE, RESUME_RESERVE, MAX_WAIT_MS dans src/components/VideoPlayer.tsx.
- Ne concerne pas le lecteur de l'application Android.
- Non testé dans un navigateur.
