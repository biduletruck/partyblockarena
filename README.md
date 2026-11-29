# Block Party

Jeu de puzzle mobile inspiré du genre « block puzzle », avec un mode 1v1 en ligne.

- **Client** : TypeScript + Phaser 3 + Vite, empaqueté pour Android avec Capacitor.
- **Serveur** : Node.js + Fastify + Socket.IO + SQLite.
- **Cœur de jeu partagé** : `packages/game-core` (plateau 8×8, pièces, score, combos, PRNG déterministe).
- **Langues** : FR / EN.
- **Pubs** : AdMob (bannière, interstitial, rewarded) — phase 2.

## Démarrage

```bash
npm install
npm run dev          # client sur http://localhost:5173
npm run dev:server   # API sur http://localhost:3000
npm test             # tests du game-core
```

## Android

```bash
npm run build:client
npm run cap:android  # build web + sync + ouverture Android Studio
npm run apk:debug    # APK debug via Gradle
```

Le SDK Android doit être installé (API 36 recommandée) et `ANDROID_HOME` défini.

## Structure

```
apps/client       # Phaser + Vite + Capacitor
apps/server       # Fastify + Socket.IO + SQLite
packages/game-core# règles pures, testables, partagées client/serveur
packages/protocol # types et schémas des messages réseau
deploy/           # Docker, Caddy, variables d'environnement
origin/           # APK de référence (non versionné)
```

## Roadmap

1. Solo jouable + tests du game-core.
2. APK Android + AdMob test + consentement UMP.
3. Comptes, présence, lobby.
4. Défi direct par ID + favoris.
5. Match 1v1 + validation serveur + revanche.
6. Déploiement VPS (`ycdesign.fr`) + TLS + backups.
7. Play Store.
