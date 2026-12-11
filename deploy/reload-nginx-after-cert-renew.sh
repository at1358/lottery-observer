#!/bin/sh
set -eu
failed() {
    /usr/bin/systemctl start --no-block period-observer-cert-alert@period-observer-cert-renew.service.service || true
    exit 1
}
/usr/sbin/nginx -t || failed
/usr/bin/systemctl reload nginx || failed
if [ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/8.134.37.202 ]; then
    /opt/period-observer-node/current/bin/node /opt/period-observer-cert-monitor/deploy/record-ip-certificate-reload.mjs || failed
fi
