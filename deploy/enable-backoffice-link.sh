#!/bin/sh
# Turns on the Back Office -> PM Parts link on the VPS (run once, as root).
#  1. systemd timer: every 5 min, deploy/bo_export.py reads Back Office items/stock/shops/categories
#     using the Back Office DB connection in /opt/pm/secrets/db.env, inside a READ ONLY transaction,
#     and writes /opt/pm-parts/bo-sync/items.json (no buying prices). Nothing is written to the Back Office.
#  2. Mounts the Back Office photo folders read-only into the PM Parts app; it only serves the
#     exact photo files that a synced part uses.
set -e
cat > /etc/systemd/system/pm-parts-export.service <<'EOF'
[Unit]
Description=PM Parts: export laptop parts from Back Office (read-only)
[Service]
Type=oneshot
EnvironmentFile=/opt/pm/secrets/db.env
ExecStart=/opt/pm/venv/bin/python /opt/pm-parts/deploy/bo_export.py
EOF
cat > /etc/systemd/system/pm-parts-export.timer <<'EOF'
[Unit]
Description=PM Parts export every 5 minutes
[Timer]
OnBootSec=1min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now pm-parts-export.timer
systemctl start pm-parts-export.service

cat > /opt/pm-parts/docker-compose.override.yml <<'EOF'
services:
  app:
    volumes:
      - /opt/pm/pm-backoffice/data/uploads:/bo/uploads:ro
      - /opt/pm/pm-backoffice/static/img/items:/bo/items:ro
EOF
cd /opt/pm-parts && docker compose up -d
journalctl -u pm-parts-export.service -n 1 --no-pager -o cat
