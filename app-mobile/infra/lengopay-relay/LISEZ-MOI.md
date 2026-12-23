# Relais à IP fixe — versements Lengopay v3

**Pourquoi.** En v3, Lengopay refuse tout versement qui ne vient pas d'une IP
déclarée dans son tableau de bord :
`403 « Payouts require an IP whitelist. Add your server IP addresses in your Lengo Pay dashboard (Developer mode). »`
(constaté le 2026-12-23 sur le premier versement v3). Les fonctions Supabase
n'ont pas d'IP de sortie fixe. Ce petit serveur en a une : les appels de
**versement** passent par lui ; les encaissements continuent en direct.

**Ce qu'il fait.** Il relaie `/api/v3/payouts`, `/api/v3/payouts/status` et
`/api/v3/payouts/transactions` vers `https://portal.lengopay.com`, tels quels,
pour qui présente le secret partagé. Rien d'autre (liste blanche de chemins,
destination figée). Aucune dépendance (Node 18+), HTTPS par Caddy.

## Mise en place (une fois)

1. **Un serveur à IP fixe** : le plus petit VPS Ubuntu 24.04 suffit (ex. Hetzner
   CX22, OVH VPS Starter). Noter son IPv4.
2. **DNS** : un enregistrement `A` `relay.linkygroup.com` → cette IPv4.
3. **Sur le serveur** (en root) :
   ```sh
   apt update && apt install -y nodejs caddy
   useradd --system --no-create-home relay
   mkdir -p /opt/lengopay-relay
   # copier relay.mjs dans /opt/lengopay-relay/
   # le secret : 48 caractères aléatoires, JAMAIS dans le dépôt
   echo "RELAY_SECRET=$(openssl rand -hex 24)" > /etc/lengopay-relay.env
   chmod 600 /etc/lengopay-relay.env
   cp lengopay-relay.service /etc/systemd/system/
   systemctl daemon-reload && systemctl enable --now lengopay-relay
   cp Caddyfile /etc/caddy/Caddyfile && systemctl reload caddy
   ufw allow 22,80,443/tcp && ufw --force enable
   # Sortir en IPv4 SEULEMENT : c'est elle qui est déclarée chez Lengopay.
   printf 'net.ipv6.conf.all.disable_ipv6=1\nnet.ipv6.conf.default.disable_ipv6=1\n' > /etc/sysctl.d/99-no-ipv6.conf
   sysctl --system
   ```
   Vérifier : `curl https://relay.linkygroup.com/health` → `{"ok":true}`, et
   `node -e "fetch('https://api64.ipify.org').then(r=>r.text()).then(console.log)"`
   doit afficher l'IPv4 (pas une IPv6).

   **Sans DNS** : `<ip-avec-tirets>.sslip.io` (ex. `178-104-204-250.sslip.io`)
   pointe sur l'IP et obtient son certificat Let's Encrypt — c'est ce qui sert
   en production depuis le 2026-12-24 (serveur `linky-relay`, Hetzner, projet du
   client, CX23 Nuremberg, IPv4 178.104.204.250).
4. **Lengopay** : tableau de bord → Mode Développeur → IP autorisées → ajouter
   l'IPv4 du serveur.
5. **Supabase** (secrets des fonctions) :
   - `LINKY_LENGOPAY_RELAY_URL` = `https://relay.linkygroup.com`
   - `LINKY_LENGOPAY_RELAY_SECRET` = la valeur de `/etc/lengopay-relay.env`
6. **Redéployer** les fonctions qui versent (elles embarquent `_shared/lengopay.ts`).

Retour arrière : supprimer `LINKY_LENGOPAY_RELAY_URL` → les versements repartent
en direct (et Lengopay les refusera tant que l'IP n'est pas déclarée).

## Exploitation

- Journal : `journalctl -u lengopay-relay -f` (méthode, chemin, statut, durée —
  jamais les corps ni les clés).
- Changer le secret : modifier `/etc/lengopay-relay.env`, `systemctl restart
  lengopay-relay`, puis mettre la même valeur dans Supabase.
