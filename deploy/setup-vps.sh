#!/usr/bin/env bash
set -euo pipefail

APP_DIR=/root/classroom
DOMAIN=class-room24.ru

apt-get update
apt-get install -y nginx certbot python3-certbot-nginx

cat >/etc/systemd/system/classroom.service <<'EOF'
[Unit]
Description=Classroom LMS
After=network.target

[Service]
Type=simple
WorkingDirectory=/root/classroom
Environment=CLASSROOM_HOST=127.0.0.1
Environment=CLASSROOM_PORT=8127
Environment=CLASSROOM_SMS_MODE=demo
ExecStart=/usr/bin/python3 /root/classroom/school-app/server.py
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

cat >/etc/nginx/sites-available/classroom <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name class-room24.ru www.class-room24.ru;

    client_max_body_size 25m;

    location = / {
        return 302 /school-app/;
    }

    location / {
        proxy_pass http://127.0.0.1:8127;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF

ln -sf /etc/nginx/sites-available/classroom /etc/nginx/sites-enabled/classroom
rm -f /etc/nginx/sites-enabled/default

systemctl daemon-reload
systemctl enable --now classroom
nginx -t
systemctl enable --now nginx
systemctl restart nginx

if command -v ufw >/dev/null 2>&1; then
    ufw allow 80/tcp || true
    ufw allow 443/tcp || true
fi

echo
echo "Classroom is running: http://${DOMAIN}/school-app/"
