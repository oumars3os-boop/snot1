#!/bin/sh
# À lancer sur le VPS (Ubuntu ou Debian) : sudo sh installer-proxy.sh
set -e
apt-get update
apt-get install -y squid openssl
MDP=$(openssl rand -hex 16)
printf 'snotv:%s\n' "$(openssl passwd -apr1 "$MDP")" > /etc/squid/passwd
chown root:proxy /etc/squid/passwd
chmod 640 /etc/squid/passwd
[ -f /etc/squid/squid.conf.origine ] || cp /etc/squid/squid.conf /etc/squid/squid.conf.origine
cat > /etc/squid/squid.conf <<'CONF'
http_port 3128
auth_param basic program /usr/lib/squid/basic_ncsa_auth /etc/squid/passwd
auth_param basic realm snotv
acl snotv proxy_auth REQUIRED
acl reseau_prive dst 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16
http_access deny to_localhost
http_access deny reseau_prive
http_access allow snotv
http_access deny all
# Pas de copie sur disque, et le proxy ne s'annonce pas au fournisseur
cache deny all
forwarded_for delete
via off
CONF
squid -k parse
systemctl restart squid
if command -v ufw >/dev/null; then ufw allow 3128/tcp; fi
echo
echo "Ajoutez cette variable dans Railway (Variables), et gardez-la secrète :"
echo "PROVIDER_PROXY=http://snotv:$MDP@135.126.194.109:3128"
