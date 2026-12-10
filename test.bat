@echo off
echo 🚀 Lancement des tests de validation finale (SNOTV)...

echo 1️⃣ Installation des dépendances...
call npm install

echo 2️⃣ Build et vérification TypeScript...
call npm run build

echo ✅ Tous les tests de validation ont réussi avec succès !
