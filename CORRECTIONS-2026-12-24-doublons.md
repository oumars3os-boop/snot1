# Doublons et chaînes qui bloquent

- Une seule entrée par chaîne (TF1 4K, FR: TF1 HD, TF1 SD = TF1). Les préfixes étrangers (AR:, UK:) restent séparés.
- Page Playlists → « Tester les chaînes » : la version fluide est retenue (test valable tel quel ; retestée au clic après 6 h).
- Un client autorisé pour une version reçoit la meilleure version.
- Corrigés : favoris et zapping sur une version masquée, « AFRICA » classé comme « FR ».

## Limites
- Le test part du serveur, pas de l'appareil du client.
- Une chaîne dont toutes les versions échouent reste affichée.
- `npm run build` et les APK n'ont PAS été exécutés ici.

## Adresses
- Comptes clients déjà créés sans adresse : fixés sur Railway (une seule fois, au démarrage).
- Nouveaux comptes clients : VPS (port 3000).
- L'administrateur peut changer l'adresse dans la fiche du client. Une adresse déjà choisie n'est pas modifiée.
- Si l'adresse choisie est en panne, l'application passe temporairement sur l'autre.
- L'application TV native reste sur le VPS.

## Choix de l'adresse sur l'écran de connexion
- Les listes affichent « Adresse 1 » (Railway) et « Adresse 2 » (port 3000).
- « Automatique » (l'adresse du compte), VPS ou Railway.
- Un choix manuel reste sur l'appareil et passe avant l'adresse du compte.
- Nécessite un nouvel APK. Pas disponible dans l'application TV native.

## Liste des chaînes
- Se ferme seule 3 secondes après le dernier appui ; OK la ferme tout de suite.

## Bouton Retour
- Le compte à rebours de l'accueil ne se lance plus qu'une fois : Retour n'est plus renvoyé vers la TV.
- Retour remonte : lecture -> liste (films, séries) ou accueil (chaînes) ; rubriques -> accueil.

## Adresse 2 fermée
- Seule l’adresse 1 (Railway) est utilisée ; l’adresse 2 est masquée, pas supprimée.
- Les pages ouvertes par l’adresse 2 sont renvoyées vers l’adresse 1.
- Les adresses enregistrées sur les comptes sont conservées.
- Installer les nouveaux APK.

## Blocages de vidéo
- Réserve plus grande avant l’affichage (démarrage un peu plus long).
- Image figée environ 10 s : reconnexion, puis autre version de la même chaîne (5 essais au plus).
- Les blocages venant du fournisseur ou d’Internet ne peuvent pas tous être évités.
- Non compilé et non testé sur appareil.
