# Films et chaînes qui ne jouent pas

- Films/épisodes : un `.mkv` ou `.avi` était renommé en `.mp4` sans conversion.
- Lecteur web : la vidéo redémarrait à chaque rafraîchissement de l'écran.
- Lecteur web : la moindre mise en mémoire tampon changeait la version de la chaîne (maintenant après 10 s).
- Chaîne en `.ts` continu : lecture de secours avec mpegts.js.
- Erreurs : message au lieu d'un chargement sans fin.
- Télécommande : pendant un film, les flèches ne passent plus à une chaîne.

Non compilé (`npm run build`) et non testé avec votre fournisseur.
Un film en AVI/WMV, ou avec un son AC3/DTS, peut rester illisible ou muet dans un navigateur.
