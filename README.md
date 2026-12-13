# Party Block Arena

Jeu de puzzle mobile inspiré du genre « block puzzle », avec un mode 1v1 en ligne.

> 📋 Avancement détaillé, décisions et reste à faire : **[SUIVI.md](SUIVI.md)**

- **Client** : TypeScript + Phaser 3 + Vite, empaqueté pour Android avec Capacitor.
- **Serveur** : Node.js + Fastify + Socket.IO + SQLite.
- **Cœur de jeu partagé** : `packages/game-core` (plateau 8×8, pièces, score, combos, PRNG déterministe).
- **Langues** : FR / EN.
- **Pubs** : AdMob (bannière + interstitial) avec consentement UMP, test IDs par défaut.

## Démarrage

```bash
npm install
npm run dev          # client sur http://localhost:5173
npm run dev:server   # API sur http://localhost:3000
npm test             # tests game-core + intégration serveur
npm run typecheck    # tous les workspaces
npm run build        # game-core + protocol + client
```

### Tester le 1v1 en local

Deux comptes sont nécessaires : en développement, `?device=<id>` force une
identité par onglet (le jeton est stocké par identifiant).

1. Onglet A : `http://localhost:5173`
2. Onglet B : `http://localhost:5173/?device=test-device-bob-0001`
3. `1 VS 1` dans les deux, puis « Inviter » sur la ligne de l'autre joueur.
4. Le défi se joue en course de score : 90 s, même seed, mêmes pièces.
   Le serveur rejoue les coups et ignore le score annoncé par le client.

Les URLs de l'API sont résolues automatiquement :

| Contexte | Base API |
| --- | --- |
| Navigateur | `http://localhost:3000` |
| Émulateur Android | `http://10.0.2.2:3000` |
| Appareil USB | `adb reverse tcp:3000 tcp:3000` puis `http://localhost:3000` |
| Appareil Wi-Fi | `VITE_API_URL=http://192.168.x.x:3000` (cleartext en debug) |

## Android

Capacitor 8 demande **JDK 21** (le JDK 17 ne suffit plus depuis
`@capacitor/android` 8).

```bash
npm run build:client
npm run cap:android  # build web + sync + ouverture Android Studio
npm run apk:debug    # APK debug via Gradle
```

L'APK est produit dans
`apps/client/android/app/build/outputs/apk/debug/app-debug.apk`.

Le SDK Android doit être installé (API 36) et `ANDROID_HOME` défini.

### Icône et splash

Les sources sont dans `resources/` (1024×1024 pour l'icône, 2732×2732 pour le
splash) et les concepts dans `art/concepts/`. Pour régénérer les déclinaisons
Android :

```bash
cd apps/client
npx capacitor-assets generate --android
```

Les visuels sont dessinés par `art/icon.html` et `art/splash.html`
(Canvas 2D, aucune dépendance).

## Publicité (AdMob)

`apps/client/src/ads.ts` :

- bannière adaptative en bas de l'écran, uniquement sur le menu ;
- interstitial tous les 3 game over, jamais en duel, avec un délai minimum de
  2 minutes ;
- vidéo récompensée en fin de partie solo (seconde chance avec timer de 5 s,
  limitée à 1 fois par partie) ;
- consentement UMP demandé au premier lancement.

Les identifiants Google de test sont utilisés par défaut :

- `VITE_ADMOB_BANNER`
- `VITE_ADMOB_INTERSTITIAL`
- `VITE_ADMOB_REWARDED`

Avant publication, remplacer ces variables **et** le `APPLICATION_ID` dans
`apps/client/android/app/src/main/AndroidManifest.xml`, puis créer les
unités de pub dans la console AdMob.

## Structure

```
apps/client        # Phaser + Vite + Capacitor
apps/server        # Fastify + Socket.IO + SQLite
packages/game-core # règles pures, testables, partagées client/serveur
packages/protocol  # types et schémas des messages réseau
art/               # concepts d'icône + sources Canvas
origin/            # APK de référence (non versionné)
```

## Roadmap

1. ~~Solo jouable + tests du game-core.~~
2. ~~Comptes anonymes, présence, lobby, amis.~~
3. ~~Défi direct par ID, match 1v1 validé côté serveur, revanche.~~
4. ~~APK Android debug + AdMob test + consentement UMP.~~
5. Déploiement VPS (`ycdesign.fr`) + TLS + backups.
6. Play Store (compte, testeurs, fiche store, politique de confidentialité).
