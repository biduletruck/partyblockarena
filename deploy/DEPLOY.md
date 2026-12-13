# Guide de déploiement VPS — Party Block Arena (`sans-pub`)

Ce guide permet de déployer **Party Block Arena** (client Web jouable dans le navigateur + API REST + duels 1v1 Socket.IO + base SQLite persistante + HTTPS automatique) sur un VPS Linux (Debian / Ubuntu).

---

## 1. Prérequis réseau et DNS

1. **DNS** : chez votre registrar, créez un ou deux enregistrements `A` (et `AAAA` si IPv6) pointant vers l'IP publique de votre VPS :
   - `partyblockarena.ycdesign.fr` → IP du VPS
   - `api.ycdesign.fr` → IP du VPS *(optionnel si vous utilisez un seul domaine)*
2. **Pare-feu (UFW)** sur le VPS :
   ```bash
   sudo ufw allow 22/tcp
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 443/udp
   sudo ufw enable
   ```

---

## 2. Installer Docker et Docker Compose sur le VPS

Sur Ubuntu / Debian :

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"
```

*(Reconnectez-vous en SSH pour activer le groupe `docker`.)*

---

## 3. Déployer l'application (avec Caddy HTTPS automatique)

```bash
git clone -b sans-pub <URL_DU_DEPOT> party-block-arena
cd party-block-arena

cp .env.example .env
```

Générez un secret JWT fort et configurez `.env` :

```bash
openssl rand -hex 32
nano .env
```

Renseignez a minima :

```dotenv
APP_DOMAIN=partyblockarena.ycdesign.fr
API_DOMAIN=api.ycdesign.fr
JWT_SECRET=<la-chaine-generee-par-openssl>
```

Lancez les conteneurs :

```bash
docker compose up -d --build
```

Caddy obtient automatiquement les certificats Let's Encrypt pour `APP_DOMAIN` et `API_DOMAIN`, et proxifie HTTP + WebSockets (`/socket.io/`) vers le serveur Node.

---

## 4. Variante : VPS avec reverse proxy déjà installé (Nginx / Caddy / Traefik)

Si les ports `80` et `443` sont déjà occupés sur le VPS, démarrez uniquement le serveur applicatif sur `127.0.0.1:3000` (configurable via `HOST_PORT` dans `.env`) :

```bash
docker compose -f docker-compose.yml -f docker-compose.proxy-externe.yml up -d --build
```

Exemple de bloc serveur Nginx (`/etc/nginx/sites-available/partyblockarena`) avec support WebSocket Socket.IO :

```nginx
server {
    listen 80;
    server_name partyblockarena.ycdesign.fr api.ycdesign.fr;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}
```

Puis activez HTTPS avec Certbot :

```bash
sudo certbot --nginx -d partyblockarena.ycdesign.fr -d api.ycdesign.fr
```

---

## 5. Vérifier le déploiement

```bash
docker compose ps
docker compose logs -f app
curl -fsS https://api.ycdesign.fr/health
```

Réponse attendue de `/health` :

```json
{"ok":true,"uptime":12,"version":"0.1.0","now":1700000000000}
```

Vous pouvez aussi ouvrir directement `https://partyblockarena.ycdesign.fr` dans un navigateur : la version Web se connecte en HTTPS/WSS sur le même domaine et permet de jouer en solo ou en 1v1 (même entre un téléphone et un navigateur).

---

## 6. Sauvegardes quotidiennes SQLite et restauration

Rendez le script exécutable puis testez une sauvegarde à chaud :

```bash
chmod +x deploy/backup-sqlite.sh
./deploy/backup-sqlite.sh
```

Ajoutez une tâche `crontab -e` pour sauvegarder chaque jour à 03h30 (conservation 14 jours) :

```cron
30 3 * * * /chemin/vers/party-block-arena/deploy/backup-sqlite.sh >> /var/log/blockarena-backup.log 2>&1
```

Pour restaurer une sauvegarde :

```bash
docker compose stop app
docker compose cp ./backups/blockparty-YYYYMMDD-HHMMSS.db app:/data/blockparty.db
docker compose start app
```

---

## 7. Mettre à jour le serveur

```bash
cd party-block-arena
git pull
docker compose up -d --build
```

Si vous utilisez `docker-compose.proxy-externe.yml` :

```bash
docker compose -f docker-compose.yml -f docker-compose.proxy-externe.yml up -d --build
```

---

## 8. Compiler l'APK Android pointant vers votre VPS

Sur votre poste Windows (PowerShell), définissez `VITE_API_URL` **en variable d'environnement du shell** (elle est prioritaire sur `apps/client/.env.local`, ou supprimez/renommez temporairement `.env.local`) afin que Vite et Capacitor utilisent tous les deux le mode HTTPS strict :

```powershell
$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot"
$env:VITE_API_URL = "https://api.ycdesign.fr"
npm run apk:debug
```

L'APK généré se trouve dans :
`apps/client/android/app/build/outputs/apk/debug/app-debug.apk`

> **Test en 4G** : installez cet APK sur deux téléphones (en coupant le Wi-Fi local si besoin pour valider la 4G), lancez un duel 1v1 et vérifiez l'historique + le classement.
