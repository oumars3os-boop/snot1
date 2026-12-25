# Réserve continue sur le serveur
- Le relais lit en avance jusqu'à 8 Mo par lecture, même pendant une pause.
- Film coupé : reprise à la position exacte (si le fournisseur accepte les reprises).
- Direct continu (.ts) coupé : reconnexion automatique. 5 échecs de suite au plus.
- Seul le flux regardé est mis en réserve : précharger les autres chaînes consommerait des connexions (code 458).
- Mémoire : jusqu'à 8 Mo par spectateur.
- Testé avec des flux simulés seulement.
