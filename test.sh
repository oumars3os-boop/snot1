#!/usr/bin/env bash
set -e

echo "🚀 Lancement des tests de validation finale (SNOTV)..."

# 1. Installation propre
echo "1️⃣ Installation des dépendances..."
npm install

# 2. Build et vérification des types
echo "2️⃣ Build et vérification TypeScript..."
npm run build

echo "✅ Tous les tests de validation ont réussi avec succès !"
