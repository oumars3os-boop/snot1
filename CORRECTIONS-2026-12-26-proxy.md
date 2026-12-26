# Passage par le VPS (Fournisseur → VPS → Railway → utilisateurs)

1. Sur le VPS : `sudo sh vps/installer-proxy.sh` (remplace la configuration Squid, l'ancienne est gardée).
2. Dans Railway, Variables : `PROVIDER_PROXY=...` (ligne affichée par le script).
3. Redéployer ce code.

- Listes, chaînes, films, séries, tests, images et conversion passent par le proxy.
- Proxy arrêté = lectures impossibles (pas de connexion directe de secours).
- Retour en arrière : supprimer PROVIDER_PROXY et redéployer.
- Testé avec un faux fournisseur et un Squid local ; pas avec le VPS, Railway ni le vrai fournisseur.
- La conversion ffmpeg par le proxy n'a pas été testée.
