# Party Block Arena — Suivi de projet

> Dernière mise à jour : **29/11/2026** · Version **0.1.0** · Dépôt local : `D:\laragon\www\block`
> Application Android : `com.ycdesign.partyblockarena` · Domaine : `ycdesign.fr`

## 1. En bref

| Élément | État |
| --- | --- |
| Objectif | Puzzle de blocs mobile (8×8) FR/EN + mode 1v1 en ligne |
| Prototype jouable (navigateur) | ✅ Solo + 1v1 validés de bout en bout |
| APK Android debug | ✅ Construit (`app-debug.apk`, 25,7 Mo) |
| Test sur téléphone réel | ⬜ Aucun appareil connecté à ce jour |
| Monétisation | 🚫 Version sans pub (branche `sans-pub`, AdMob supprimé) |
| Déploiement VPS | ⬜ Phase 2 |
| Publication Play Store | ⬜ Phase 3 |

**Prochaine action recommandée :** installer l'APK sur un téléphone et jouer un duel réel (voir §8, phase A).

---

## 2. Périmètre

### Dans le MVP (v0.1)

- Solo : plateau 8×8, tray de 3 pièces, score, combos, meilleur score local.
- 1v1 : joueurs en ligne détectés automatiquement, défi direct, amis.
- Course de score 90 s sur une seed partagée (mêmes pièces pour les deux).
- FR / EN, bascule à chaud.
- Version 100 % sans publicité (seconde chance gratuite 1× par partie en solo).
- Android : APK debug installable.

### Hors périmètre v1 (plus tard)

- Compte Google / restauration multi-appareils.
- Chat, emotes, tournois, ligues.
- Classement mondial dans l'UI (l'API existe).
- iOS.
- Achat « sans pub ».

---

## 3. Stack et architecture

| Couche | Choix | Version |
| --- | --- | --- |
| Client | TypeScript + Phaser | 5.9 / 3.90 |
| Build client | Vite | 7.3 |
| Mobile | Capacitor | 8.6 (JDK 21) |
| Serveur | Node + Fastify | 24 / 5.12 |
| Temps réel | Socket.IO | 4.8 |
| Base | SQLite (`node:sqlite`) | built-in |
| Validation | Zod | 4.6 |
| Tests | Vitest | 5.1 |

```
apps/client
  src/scenes/      BootScene, MenuScene, VersusScene, GameScene (solo + duel)
  src/net/         api.ts (REST), store.ts (Socket.IO)
  src/           i18n.ts, audio.ts, haptics.ts, storage.ts, ui.ts, dom.ts, pieceThemes.ts
  android/       projet Capacitor (minSdk 24, compile/target 36)
  resources/     icône 1024 + splash 2732 pour capacitor-assets
apps/server
  src/index.ts     routes REST + attache Socket.IO
  src/realtime.ts  présence, amis, invitations, matchs, validation replay
  src/db.ts        schéma SQLite + requêtes
  src/auth.ts      JWT HS256 (jose)
packages/game-core  règles pures (board, pièces, score, replay)
packages/protocol   types + schémas Zod des messages
art/                concepts d'icône + sources Canvas
```

### Flux 1v1

```
auth device ──► JWT ──► socket (auth token)
     │
     ├─ presence:hello / presence:set ──► liste des joueurs en ligne
     ├─ friend:request / accept / list / remove
     ├─ invite:send ──► invite:received (TTL 60 s) ──► invite:accept
     │                                                   │
     │                                        match:start (seed, startAt, adversaire)
     │                                                   │
     ├─ match:progress ◄──────── relais ────────► match:progress
     └─ match:end (coups) ──► rejeu serveur ──► match:end (score officiel, gagnant)
```

Routes REST : `GET /health`, `GET /api/stats`, `POST /api/auth/device`, `GET /api/me`,
`POST /api/score`, `GET /api/leaderboard`, `GET /api/users/:code`,
`GET /api/friends`, `GET /api/matches`.

---

## 4. Règles du jeu (source de vérité : `packages/game-core`)

| Règle | Valeur |
| --- | --- |
| Plateau | 8×8 |
| Tray | 3 pièces, pas de rotation |
| Refill | après les 3 pièces, tirage solvable (24 essais standard + 12 compacts ≤ 4 cases) garantissant une séquence valide quand le plateau le permet |
| Points de pose | taille de la pièce |
| Lignes | `100 / 300 / 600 / 1000 / 1500+` × multiplicateurs (plafonnés à ×10) |
| Combo | enchaînement plafonné à 10, persiste jusqu'à 3 coups sans effacement (`1 + 0,5×(combo-1)`) |
| Bonus spéciaux | Croix `+150`, Sauvetage `×1,5` (≥ 75 % plein), Lot parfait 3/3 `+200`, Palier `+10 %` / 20 lignes |
| Plateau vidé | `+500 pts` + multiplicateur `×5` sur les 2 prochains effacements + thème aléatoire |
| Duel | 90 s, décompte 4 s, tolérance 8 s, seed partagée |
| Validation | le serveur rejoue les coups, le score client est ignoré |
| Abandon | déconnexion = match finalisé immédiatement |

---

## 5. Avancement détaillé

### 5.1 Game core — ✅ terminé

- [x] RNG déterministe (mulberry32) + seed sérialisable
- [x] Catalogue de pièces + couleurs
- [x] `createGame`, `place`, `canPlace`, `findHint`, `serialize`
- [x] Score, lignes, combos, game over
- [x] `replay(seed, moves)` pour la validation serveur
- [x] 21 tests unitaires verts

### 5.2 Client solo — ✅ jouable (reste du polish)

- [x] Menu, meilleur score, règles, réglages (langue, son, haptiques)
- [x] Plateau + tray + drag & drop + ghost de prévisualisation
- [x] Animations de pose, particules d'effacement, combo flottant
- [x] Pause, rejouer, retour menu, écran de fin + record
- [x] Sons et vibrations (désactivables)
- [x] Score local + envoi au serveur (`POST /api/score`)
- [x] Bouton « indice » dans l'UI (3 par partie en solo, `findHint`)
- [x] Écran classement (top 20 + rang du joueur via `GET /api/leaderboard`)
- [x] Tutoriel guidé au premier lancement (+ 1er coup guidé gratuit)
- [x] 10 thèmes de pièces distincts avec rotation aléatoire et explosion de cotillons au plateau vidé
- [ ] Pièces « spéciales » / objectifs (hors MVP)

### 5.3 Client 1v1 — ✅ fonctionnel (reste des finitions)

- [x] Carte profil : pseudo, avatar, code à copier
- [x] Onglets En ligne / Amis, liste scrollable masquée
- [x] Demande d'ami par code, acceptation, liste
- [x] Invitation, attente, refus, annulation, expiration
- [x] Badge de défis en attente sur le menu
- [x] Ouverture automatique du lobby si un défi arrive sur le menu
- [x] Duel : décompte, chrono, score adverse, barres de progression
- [x] Écran de résultat Victoire / Défaite / Égalité / « en attente »
- [x] Revanche
- [x] Suppression d'un ami depuis l'UI (bouton `×` + modale de confirmation)
- [x] Historique des matchs (onglet Historique via `GET /api/matches` enrichi)
- [ ] Reprise de partie après coupure réseau (aujourd'hui : match finalisé)

### 5.4 Serveur / temps réel — ✅ solide

- [x] Auth anonyme par `deviceId` + JWT
- [x] Présence et statuts (`idle`, `in_game`)
- [x] Amis (demande, acceptation, suppression, liste)
- [x] Invitations avec TTL 60 s et nettoyage
- [x] Matchs : seed, horaires, relais de progression, deadline
- [x] Validation par rejeu + calcul du gagnant
- [x] Finalisation sur timeout, abandon ou déconnexion
- [x] Tests d'intégration (dont tentative de triche au score)
- [ ] Rate limiting / anti-spam des invitations
- [ ] Reconnexion dans la fenêtre de grâce (8 s)

### 5.5 Comptes et données — 🟡 partiel

- [x] Compte anonyme par appareil, pseudo et code court (6 caractères)
- [x] Persistance SQLite (`users`, `friend_requests`, `friends`, `matches`)
- [ ] Liaison Google / Apple
- [ ] Sauvegarde et restauration du meilleur score côté compte
- [ ] Migration Drizzle/Postgres si montée en charge

### 5.6 Monétisation — 🚫 désactivée (`sans-pub`)

- [x] Branche `sans-pub` créée sans aucune publicité ni SDK AdMob
- [x] `@capacitor-community/admob`, `ads.ts`, `APPLICATION_ID` et permission `AD_ID` supprimés
- [x] Seconde chance (Revive 5 s, 1× par partie solo) convertie en bonus gratuit sans vidéo

### 5.7 Android / build — 🟡 APK debug OK

- [x] Projet Capacitor 8 généré (`apps/client/android`)
- [x] Icône + splash déclinés (`capacitor-assets`, 87 fichiers)
- [x] APK debug signé avec la clé de debug
- [x] JDK 21 installé (`C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot`)
- [ ] Test sur appareil physique (haptiques, clavier DOM, 1v1 Wi-Fi)
- [ ] Version release : keystore, `minifyEnabled`, R8, AAB
- [ ] Icône Play Store 512×512 + image de couverture

### 5.8 Art et branding — 🟡 direction à valider

- [x] Deux directions d'icône procédurales (`art/concepts/`)
  - `icon-a-pastel-neon.png` — blocs brillants sur bleu nuit (retenue pour l'APK)
  - `icon-b-sticker-pop.png` — sticker à gros contours sur fond crème
- [x] Sources Canvas sans dépendance (`art/icon.html`, `art/splash.html`)
- [x] Splash 2732×2732
- [ ] Choix définitif de la direction par le client
- [ ] Logo horizontal + bannière store
- [x] Nom définitif validé : **Party Block Arena** (`com.ycdesign.partyblockarena`, libre en nom exact sur le Play Store)

### 5.9 Qualité — 🟡 socle en place

- [x] `npm test` : 21 tests game-core + 2 tests d'intégration serveur
- [x] `npm run typecheck` sur tous les workspaces
- [x] `npm run build` OK
- [x] Deux commits Git propres
- [ ] CI (GitHub Actions : typecheck + tests + build)
- [ ] Tests E2E du parcours 1v1
- [ ] Tests de charge Socket.IO (nombre de matchs simultanés)

### 5.10 Déploiement VPS — 🟡 kit prêt (à déployer sur le VPS)

- [x] `partyblockarena.ycdesign.fr` en DNS (`A` → `51.210.8.230`, domaine unique Web + API + Socket.IO)
- [x] Dockerfile serveur (`Dockerfile`, `.dockerignore`) + `docker-compose.yml` (app + Caddy) + `docker-compose.proxy-externe.yml`
- [x] TLS automatique Caddy (`deploy/Caddyfile`) + modèle `.env.example` + guide `deploy/DEPLOY.md`
- [x] `JWT_SECRET` ≥ 16 caractères, `NODE_ENV=production` et CORS automatique (`APP_DOMAIN`)
- [x] Script de sauvegarde SQLite à chaud + rotation 14 jours (`deploy/backup-sqlite.sh`)
- [ ] Monitoring (`/health`, logs, alerte) et déploiement effectif sur le VPS (`51.210.8.230`)
- [x] Servir le build client depuis le serveur (`PUBLIC_DIR=/app/apps/client/dist`, `Cache-Control: no-cache` sur `index.html`)

### 5.11 Play Store — ⬜ à faire

- [ ] Compte développeur (25 $ une fois)
- [ ] Politique de confidentialité (sans identifiant publicitaire sur la branche `sans-pub`)
- [ ] Fiche store FR/EN : titre, description courte/longue, captures, icône
- [ ] Formulaire « Data safety »
- [ ] Test fermé : 12 testeurs pendant 14 jours (règle des comptes personnels récents)
- [ ] Build AAB signé, `targetSdk 36`
- [ ] Vérifier les règles du programme familles

---

## 6. Journal des décisions

| Date | Décision | Raison |
| --- | --- | --- |
| 29/11 | Phaser + Vite + Capacitor plutôt que Unity/Cocos | Prototypage rapide, tout en TypeScript, APK léger |
| 29/11 | Fastify + Socket.IO + SQLite | Un seul processus Node, pas d'infra à maintenir en phase 1 |
| 29/11 | Compte anonyme par appareil, code court | Zéro friction, pas de mot de passe à retenir |
| 29/11 | Duel = course de score sur seed partagée | Équitable sans synchronisation temps réel des plateaux |
| 29/11 | Validation par rejeu serveur | Empêche la triche au score sans faire confiance au client |
| 29/11 | Assets procéduraux (Canvas/Phaser) | Aucune dépendance artistique, style cohérent, poids minime |
| 29/11 | Saisie texte en overlay DOM | Évite le clavier virtuel Phaser sur mobile |
| 29/11 | `createLayer()` au lieu de `Container` pour les modales | Le hit-test `topOnly` de Phaser bloquait les boutons |
| 29/11 | Nom définitif : **Party Block Arena** (`com.ycdesign.partyblockarena`) | Nom exact disponible sur le Play Store, met en avant le 1v1 |
| 29/11 | Refill solvable (24 standard + 12 compacts ≤ 4 cases) | Évite les tirages injustes tout en gardant un game over naturel |

---

## 7. Bugs connus et limites

| Sujet | Détail | Impact |
| --- | --- | --- |
| Onglet navigateur en arrière-plan | Phaser met la boucle en pause (`visibilitychange`) | Uniquement gênant pour les tests à deux onglets ; sur mobile, pas de onglet |
| Coupure réseau en duel | Le match est finalisé immédiatement | Pas de reprise ; à améliorer avec la fenêtre de grâce serveur |
| Pseudo en doublon | Aucun contrôle d'unicité | Deux joueurs peuvent avoir le même pseudo (le code les distingue) |
| Crédits modèle d'image | Génération IA indisponible (solde) | Contourné par les icônes Canvas |

---

## 8. Reste à faire, dans l'ordre

### Phase A — Valider sur téléphone (½ journée)

1. `adb devices` puis installer `apps/client/android/app/build/outputs/apk/debug/app-debug.apk`.
2. Configurer l'API : `adb reverse tcp:3000 tcp:3000` (ou `VITE_API_URL` en LAN).
3. Tester : solo complet, clavier du pseudo, haptiques, son, bannière, UMP.
4. Jouer un duel avec un second appareil ou le navigateur.

**Critère de sortie :** un duel complet gagné/perdu sur deux appareils, sans erreur console.

### Phase B — Finitions solo (1 à 2 jours) — ✅ fait

- [x] Bouton indice (3 par partie, `findHint`).
- [x] Écran classement (top 20 + mon rang).
- [x] Tutoriel première partie.
- [x] Suppression d'ami (avec confirmation) + historique des matchs.
- [ ] Transitions et micro-animations supplémentaires (optionnel).

**Critère de sortie :** parcours complet sans texte mort ni impasse.

### Phase C — Monétisation — 🚫 ignorée sur `sans-pub`

Branche sans publicité : aucun compte AdMob ni bannière/interstitiel requis.

### Phase D — VPS (kit prêt — déploiement sur votre VPS)

- [x] Sous-domaine `partyblockarena.ycdesign.fr` configuré vers `51.210.8.230`.
- [x] `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `docker-compose.proxy-externe.yml`, `.env.example`.
- [x] `deploy/Caddyfile` (TLS automatique), `deploy/backup-sqlite.sh` (WAL-safe), `deploy/DEPLOY.md`.
- [x] Build client servi en same-origin depuis le serveur Node (`PUBLIC_DIR`).
- [ ] Exécuter `docker compose up -d --build` sur le VPS (`51.210.8.230`) et valider `/health`.
- [ ] Compiler l'APK pointant vers `https://partyblockarena.ycdesign.fr`.

**Critère de sortie :** duel entre deux téléphones en 4G (ou téléphone ↔ navigateur) sur `https://partyblockarena.ycdesign.fr`.

### Phase E — Play Store (1 à 2 semaines, dont 14 jours de test)

- Nom définitif, politique de confidentialité, captures, fiche.
- AAB signé + test fermé 12 testeurs.
- Publication.

**Critère de sortie :** application publiée et installable depuis le Play Store.

---

## 9. Commandes utiles

```bash
# Développement
npm run dev                  # client Vite      → http://localhost:5173
npm run dev:server           # API Fastify      → http://localhost:3000
npm test                     # game-core + serveur
npm run typecheck            # tous les workspaces
npm run build                # game-core + protocol + client

# Android (JDK 21 requis)
$env:JAVA_HOME="C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot"
npm run apk:debug            # → apps/client/android/app/build/outputs/apk/debug/app-debug.apk
npm run cap:android          # build web + sync + Android Studio

# Icônes et splash
cd apps/client
npx capacitor-assets generate --android

# Deux comptes en local
# onglet A : http://localhost:5173
# onglet B : http://localhost:5173/?device=test-device-bob-0001
```

## 10. Variables d'environnement

| Variable | Où | Défaut | Rôle |
| --- | --- | --- | --- |
| `PORT` | serveur | `3000` | Port HTTP/Socket.IO |
| `JWT_SECRET` | serveur | généré en dev | **Obligatoire en prod**, ≥ 16 caractères |
| `DATABASE_PATH` | serveur | `apps/server/data/blockparty.db` | Fichier SQLite |
| `INVITE_TTL_MS` | serveur | `60000` | Durée de vie d'un défi |
| `MATCH_DURATION_MS` | serveur | `90000` | Durée d'un duel |
| `MATCH_COUNTDOWN_MS` | serveur | `4000` | Décompte avant départ |
| `MATCH_GRACE_MS` | serveur | `8000` | Tolérance après la fin |
| `VITE_API_URL` | client | auto | URL de l'API |
| `CAP_LIVE_RELOAD` / `CAP_SERVER_URL` | client | — | Live reload sur appareil |

## 11. Checklist avant publication

- [x] Nom définitif et `appId` figés (`Party Block Arena` / `com.ycdesign.partyblockarena`)
- [x] SDK publicitaire retiré (version sans pub)
- [ ] Keystore de release sauvegardé hors du dépôt
- [ ] `JWT_SECRET` en variable d'environnement serveur
- [ ] HTTPS partout, CORS limité au domaine
- [ ] Politique de confidentialité publiée
- [ ] Captures d'écran FR et EN
- [ ] Tests sur au moins 2 tailles d'écran
- [ ] Vérification des règles Play (pubs, données, familles)
