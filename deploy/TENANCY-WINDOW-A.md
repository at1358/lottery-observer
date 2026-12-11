# 窗口A：旧版HTTPS、独立通知和真机验收（待确认，不执行）

只包含窗口A，**负责人确认后才登录执行**。不切current、不部署新业务版本、不停止/重启应用或业务tick、不改应用环境/数据库、不迁移、不写就绪标记。正常登录写会话仍属于旧版行为。

使用root的**Bash交互终端**，逐段执行，禁止一次粘贴整份清单。任何STOP都表示本段失败，停下处理，不执行下一段；函数返回失败不退出shell。禁止打开命令跟踪。跨段变量、时间戳备份目录、渲染/恢复函数保存在0600的`/root/private/window-a/env.sh`，不含Webhook。断线后重新登录先source它，沿用原备份，不重建A0。

## A0. 初始化可重连会话，保存原配置与功能清单

初始化只执行一次；env.sh已存在会STOP，请source已有文件，不覆盖：

```bash
a0_init() {
  set +e
  test "$(id -u)" = 0 || { printf 'STOP: 需要root Bash终端\n' >&2; return 1; }
  umask 077
  A_DIR=/root/private/window-a
  test ! -e "$A_DIR/env.sh" || { printf 'STOP: env.sh已存在，请source恢复原会话\n' >&2; return 1; }
  install -d -m 700 "$A_DIR" || { printf 'STOP: 创建私有目录失败\n' >&2; return 1; }
  NODE_BIN=/opt/period-observer-node/current/bin/node
  NGINX_SITE=/etc/nginx/conf.d/period-observer.conf
  MONITOR_ROOT=/opt/period-observer-cert-monitor
  MONITOR_COMMIT=REPLACE_WITH_REVIEWED_COMMIT
  MONITOR_SHA256=REPLACE_WITH_MONITOR_ARCHIVE_SHA256
  MONITOR_ARCHIVE="$A_DIR/cert-monitor.tar.gz"
  MONITOR_SOURCE="$A_DIR/monitor-source"
  BACKUP_DIR="$A_DIR/backup-$(date -u +%Y%m%dT%H%M%SZ)"
  WEBROOT=/var/www/letsencrypt
  PROBE=window-a-$(date +%s)
  MOBILE_MODE=unconfirmed
  TESTER_IPV4=unconfirmed
  APK_SHA256=c72f963e85dbaf2d871d477b261dcd8ed8120fe951d0b694736a47c1381b29a8
  local temporary name
  temporary=$(mktemp "$A_DIR/.env.XXXXXX") || { printf 'STOP: 无法创建会话文件\n' >&2; return 1; }
  {
    printf 'set +e\numask 077\n'
    for name in A_DIR NODE_BIN NGINX_SITE MONITOR_ROOT MONITOR_COMMIT MONITOR_SHA256 MONITOR_ARCHIVE MONITOR_SOURCE BACKUP_DIR WEBROOT PROBE MOBILE_MODE TESTER_IPV4 APK_SHA256; do
      printf '%s=%q\n' "$name" "${!name}"
    done
    cat <<'WINDOW_A_FUNCTIONS'
a_stop() { printf 'STOP: %s\n' "$1" >&2; return 1; }
a_check() { "$@" && return 0; a_stop '上一条命令失败，请停下处理'; }
a_ready() { test -f "$BACKUP_DIR/a0-complete" || a_stop '先完成A0备份检查'; }
a_confirm() {
  local answer
  test -t 0 && test -t 1 || { a_stop '需要负责人在交互终端确认'; return 1; }
  IFS= read -r -p "$1" answer || { a_stop '未取得终端确认'; return 1; }
  test "$answer" = "$2" || { a_stop '确认不匹配，未继续'; return 1; }
}
a_save() {
  local name="$1" value="$2" temporary
  case "$name" in MOBILE_MODE|TESTER_IPV4) ;; *) a_stop '不允许更改该会话变量'; return 1 ;; esac
  temporary=$(mktemp "$A_DIR/.env.XXXXXX") || { a_stop '无法保存会话'; return 1; }
  a_check cp "$A_DIR/env.sh" "$temporary" || return 1
  printf '\n%s=%q\n' "$name" "$value" >> "$temporary" || { a_stop '保存变量失败'; return 1; }
  a_check chmod 600 "$temporary" || return 1
  a_check mv -f "$temporary" "$A_DIR/env.sh" || return 1
  source "$A_DIR/env.sh" || { a_stop '恢复会话失败'; return 1; }
}
render_a() {
  case "$MOBILE_MODE" in
    inline) cat "$MONITOR_SOURCE/deploy/mobile-routing.conf" "$1" > "$2" ;;
    external) cp "$1" "$2" ;;
    *) a_stop '先确认mobile map位置并保存MOBILE_MODE'; return 1 ;;
  esac
}
a_replace_nginx() {
  local candidate="$1" before after code
  a_ready || return 1
  a_check test -s "$candidate" || return 1
  before=$(sha256sum "$NGINX_SITE") || { a_stop '读取现有摘要失败'; return 1; }
  after=$(sha256sum "$candidate") || { a_stop '读取候选摘要失败'; return 1; }
  if diff -u "$NGINX_SITE" "$candidate"; then :; else
    code=$?
    test "$code" = 1 || { a_stop 'diff检查失败，未安装'; return 1; }
  fi
  a_confirm '负责人确认 diff 后再继续，输入 APPLY-NGINX：' APPLY-NGINX || return 1
  test "$before" = "$(sha256sum "$NGINX_SITE")" && test "$after" = "$(sha256sum "$candidate")" || { a_stop '确认期间配置变化，请重新diff'; return 1; }
  a_check install -m 644 "$candidate" "$NGINX_SITE" || return 1
  a_check nginx -t || return 1
  a_check systemctl reload nginx || return 1
}
rollback_a() { a_replace_nginx "$BACKUP_DIR/period-observer.conf"; }
restore_a4() { a_replace_nginx "$A_DIR/nginx.https.conf"; }
WINDOW_A_FUNCTIONS
  } > "$temporary" || { printf 'STOP: 生成会话失败\n' >&2; return 1; }
  bash -n "$temporary" && chmod 600 "$temporary" && ln "$temporary" "$A_DIR/env.sh" && rm -f "$temporary" || { printf 'STOP: 保存会话失败，不覆盖已有文件\n' >&2; return 1; }
  source "$A_DIR/env.sh" || { printf 'STOP: 载入会话失败\n' >&2; return 1; }
  printf '会话已保存；备份目录：%s\n' "$BACKUP_DIR"
}
a0_init
```

检查点：env.sh为0600，BACKUP_DIR已固定。初始化及source会关闭可能遗留的自动退出选项，避免检查失败断开交互shell。每段第一项操作均source；断线恢复示例：

```bash
a0_resume() {
  source /root/private/window-a/env.sh || { printf 'STOP: 会话不可读\n' >&2; return 1; }
  a_check stat -c '%a %U:%G %n' "$A_DIR/env.sh" || return 1
  a_check test "$(stat -c '%a' "$A_DIR/env.sh")" = 600 || return 1
  a_check test "$(stat -c '%u:%g' "$A_DIR/env.sh")" = 0:0 || return 1
  printf '已恢复原备份目录：%s\n' "$BACKUP_DIR"
}
a0_resume
```

保存原站点与应用身份，列出**全部location、client_max_body_size和include**；结合nginx -T展开的引用文件核对，避免遗漏已有上传、下载、代理等功能：

```bash
a0_snapshot() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  if test -f "$BACKUP_DIR/a0-complete"; then printf '已有原快照，不重复覆盖\n'; return 0; fi
  a_check test -f "$NGINX_SITE" || return 1
  a_check test -x "$NODE_BIN" || return 1
  a_check systemctl is-active period-observer.service nginx.service period-observer-tick.timer || return 1
  a_check install -d -m 700 "$BACKUP_DIR" || return 1
  a_check readlink -f /opt/period-observer/current > "$BACKUP_DIR/current.before" || return 1
  a_check systemctl show period-observer.service -p MainPID --value > "$BACKUP_DIR/app-pid.before" || return 1
  a_check systemctl cat period-observer.service period-observer-tick.service > "$BACKUP_DIR/units.before" || return 1
  a_check cp -p "$NGINX_SITE" "$BACKUP_DIR/period-observer.conf" || return 1
  a_check nginx -T > "$BACKUP_DIR/nginx.before" 2>&1 || { a_stop 'nginx -T失败'; return 1; }
  a_check grep -nE '^[[:space:]]*(location[[:space:]]|client_max_body_size[[:space:]]|include[[:space:]])' "$NGINX_SITE" || return 1
  a_check grep -nE '^# configuration file|^[[:space:]]*(location[[:space:]]|client_max_body_size[[:space:]]|include[[:space:]])' "$BACKUP_DIR/nginx.before" || return 1
  a_confirm '已核对现有功能清单，输入 FEATURES-CHECKED：' FEATURES-CHECKED || return 1
  a_check touch "$BACKUP_DIR/a0-complete" || return 1
}
a0_snapshot
```

检查点：实际路径/上游与模板相符；模板client_max_body_size为2m，**现有值更大或有额外location，不可直接覆盖**，先保留到候选再审diff。未完成快照不能写站点。配置只放私有目录，不贴到聊天。

本机另开PowerShell上传监控包，不上传业务运行包：

```powershell
$sshKeyPath = Read-Host '本机SSH私钥完整路径（不是私钥正文）'
scp -i $sshKeyPath 'D:\aifx\lottery-observer-github\outputs\window-a-delivery\cert-monitor.tar.gz' root@8.134.37.202:/root/private/window-a/cert-monitor.tar.gz
```

回服务器校验摘要/版本并装到独立目录：

```bash
a0_tools() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  printf '%s  %s\n' "$MONITOR_SHA256" "$MONITOR_ARCHIVE" | sha256sum -c - || { a_stop '制品摘要不符'; return 1; }
  a_check test ! -e "$MONITOR_SOURCE" || return 1
  a_check install -d -m 700 "$MONITOR_SOURCE" || return 1
  a_check tar -xzf "$MONITOR_ARCHIVE" -C "$MONITOR_SOURCE" || return 1
  a_check test "$(cat "$MONITOR_SOURCE/REVISION")" = "$MONITOR_COMMIT" || return 1
  a_check test ! -e "$MONITOR_ROOT" || return 1
  a_check install -d -m 755 "$MONITOR_ROOT" || return 1
  a_check cp -a "$MONITOR_SOURCE/deploy" "$MONITOR_SOURCE/lib" "$MONITOR_ROOT/" || return 1
}
a0_tools
```

检查点：已有解压/监控目录则STOP人工核对，不覆盖。初始化中断仍沿用env.sh/原备份，不删除重建绕过检查。

## A1. snap Certbot≥5.4与Nginx版本

```bash
a1_check() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  a_check command -v snap || return 1
  if snap list certbot >/dev/null 2>&1; then a_check snap refresh certbot --channel=latest/stable || return 1
  else a_check snap install --classic certbot || return 1; fi
  a_check /snap/bin/certbot --version || return 1
  a_check nginx -v || return 1
  a_check ss -ltnp '( sport = :80 or sport = :443 )' || return 1
}
a1_check
```

检查点：Certbot≥5.4，Nginx≥1.19.3。snap缺失就STOP确认系统，不猜安装方式。负责人核对80/443安全组/防火墙，不清空规则、不停止Nginx。失败不改应用。

## A2. 保留HTTP业务，先开ACME路径

确认mobile map位于站点内还是其他http配置，只能定义一次。将inline改成实际值（inline/external），持久保存：

```bash
a2_prepare() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  a_save MOBILE_MODE inline || return 1
  ( umask 022; a_check install -d -m 755 "$WEBROOT" "$WEBROOT/.well-known" "$WEBROOT/.well-known/acme-challenge" ) || return 1
  a_check render_a "$MONITOR_SOURCE/deploy/tenancy-http-window-a.conf.example" "$A_DIR/nginx.http.conf" || return 1
}
a2_prepare
```

检查点：对照A0清单，把原location/大小限制保留到候选`$A_DIR/nginx.http.conf`。下一段**先diff，负责人确认 diff 后再继续**，才install、nginx -t、reload：

```bash
a2_apply() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_replace_nginx "$A_DIR/nginx.http.conf" || return 1
  ( umask 022; printf '%s\n' "$PROBE" > "$WEBROOT/.well-known/acme-challenge/$PROBE" && chmod 644 "$WEBROOT/.well-known/acme-challenge/$PROBE" ) || { a_stop '探针写入/权限设置失败'; return 1; }
  a_check curl --fail -H 'Host: 8.134.37.202' "http://127.0.0.1/.well-known/acme-challenge/$PROBE" || return 1
  printf '外网验证：http://8.134.37.202/.well-known/acme-challenge/%s\n' "$PROBE"
}
a2_apply
```

检查点：公开webroot的三个目录为755、探针为644，www-data可遍历/读取；022仅在子进程内临时使用，私有会话/备份继续077。外部设备看到原字符串，HTTP登录、/m和原功能正常。本机curl不能证明安全组开放。失败STOP，需整体恢复原HTTP时source后调用rollback_a（仍先diff确认）。外部检查完成，仅删本次探针：

```bash
a2_cleanup() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_check rm -f "$WEBROOT/.well-known/acme-challenge/$PROBE" || return 1
}
a2_cleanup
```

## A3. 独立试申请目录，再正式签发

```bash
a3_dry_run() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  a_check runuser -u www-data -- test -x "$WEBROOT/.well-known/acme-challenge" || return 1
  a_check /snap/bin/certbot certonly --dry-run --non-interactive --agree-tos \
    --register-unsafely-without-email --preferred-profile shortlived \
    --webroot --webroot-path "$WEBROOT" --ip-address 8.134.37.202 \
    --config-dir "$A_DIR/acme-test/config" --work-dir "$A_DIR/acme-test/work" --logs-dir "$A_DIR/acme-test/logs" || return 1
}
a3_dry_run
```

检查点：测试CA验证成功才继续；不安装测试证书，不抢80，不关闭校验。Certbot5.11.0的webroot插件在写验证文件时内部临时使用022和显式0644，之后还原，不把整个私有环境改为022。服务器已只读核对安装版本的插件源码，后续版本变化应重新核对。不要递归修改/etc/letsencrypt或私钥权限。失败STOP，撤回A时rollback_a。

```bash
a3_issue() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  a_check test ! -e "$BACKUP_DIR/initial-certificate-fingerprint" || return 1
  a_check runuser -u www-data -- test -x "$WEBROOT/.well-known/acme-challenge" || return 1
  a_check /snap/bin/certbot certonly --non-interactive --agree-tos \
    --register-unsafely-without-email --preferred-profile shortlived \
    --webroot --webroot-path "$WEBROOT" --ip-address 8.134.37.202 --cert-name 8.134.37.202 || return 1
  a_check openssl x509 -in /etc/letsencrypt/live/8.134.37.202/fullchain.pem -noout -dates -ext subjectAltName || return 1
  a_check openssl x509 -in /etc/letsencrypt/live/8.134.37.202/fullchain.pem -noout -fingerprint -sha256 > "$BACKUP_DIR/initial-certificate-fingerprint" || return 1
}
a3_issue
```

检查点：正式可信CA、SAN为8.134.37.202、约160小时。已有初始指纹时STOP核对进度，不覆盖。不登记邮箱，须完成独立机器人验收。

## A4. 443反代旧版，80业务保留

```bash
a4_prepare() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  a_check test ! -e "$A_DIR/nginx.https.conf" || return 1
  a_check render_a "$MONITOR_SOURCE/deploy/tenancy-https-window-a.conf.example" "$A_DIR/nginx.https.conf" || return 1
}
a4_prepare
```

检查点：把A2确认保留的原功能同样保留到HTTPS候选，核对全部location/client_max_body_size。A7以此已审阅A4文件为基线。下一段仍为**负责人确认 diff 后再继续**：

```bash
a4_apply() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_replace_nginx "$A_DIR/nginx.https.conf" || return 1
  a_check openssl s_client -brief -connect 8.134.37.202:443 -verify_ip 8.134.37.202 -verify_return_error </dev/null || return 1
  a_check curl --fail -I https://8.134.37.202/m || return 1
  a_check curl --fail -I http://8.134.37.202/m || return 1
  a_check test "$(readlink -f /opt/period-observer/current)" = "$(cat "$BACKUP_DIR/current.before")" || return 1
  a_check test "$(systemctl show period-observer.service -p MainPID --value)" = "$(cat "$BACKUP_DIR/app-pid.before")" || return 1
  a_check systemctl is-active period-observer.service period-observer-tick.timer || return 1
}
a4_apply
```

**外网必检：手机关闭Wi-Fi，走移动数据访问 https://8.134.37.202/m，证书无警告且页面正常，才算443与安全组通过。服务器本机curl/openssl不算。** 不用-k、不接受证书警告。验收登录、刷新、/m、CSV和退出；443补Secure/HttpOnly/Strict，HTTP/HTTPS可能需分别登录。失败STOP；整体撤掉HTTPS才rollback_a，不重启应用或清库。

## A5. 独立机器人配置与负责人确认的一次投递测试

```bash
a5_configure() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_check "$NODE_BIN" "$MONITOR_ROOT/deploy/configure-cert-alert.mjs" || return 1
  a_check systemd-run --wait --pipe --collect --unit=period-observer-cert-config-check \
    --property=Type=oneshot --property=EnvironmentFile=/etc/period-observer-cert-alert.env \
    "$NODE_BIN" "$MONITOR_ROOT/deploy/cert-alert.mjs" validate || return 1
}
a5_configure
```

检查点：负责人在服务器隐藏输入，只写0600的`/etc/period-observer-cert-alert.env`；不在env.sh、主业务环境、数据库、API、日志、审计、参数或聊天保存，不cat/env打印。validate不发送消息。错误重跑隐藏工具修正，不借租户Webhook。

**负责人确认后**执行一次测试。systemd提供PTY，程序再次要求输入`SEND-CERT-TEST`；只发一条固定测试内容，不计自动告警每日限额。取消/非交互会STOP。开发测试全部模拟，尚未执行此真实命令：

```bash
a5_test() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_check systemd-run --pty --wait --collect --unit=period-observer-cert-notification-test \
    --property=Type=oneshot --property=EnvironmentFile=/etc/period-observer-cert-alert.env \
    "$NODE_BIN" "$MONITOR_ROOT/deploy/cert-alert.mjs" test || return 1
}
a5_test
```

检查点：返回sent且**独立群确实收到固定测试消息**才继续，不能只看启动成功。失败STOP排查，不自动重发，不输出Webhook或提供商原始响应；不启用租户计划。

## A6. 每6小时续期、每日检查，保留snap备用

```bash
a6_install() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  a_check install -d -m 700 /var/lib/period-observer-cert-monitor || return 1
  a_check install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy || return 1
  a_check test ! -e /etc/letsencrypt/renewal-hooks/deploy/period-observer-ip-nginx.sh || return 1
  local unit
  for unit in period-observer-cert-renew.service period-observer-cert-renew.timer period-observer-cert-check.service period-observer-cert-check.timer period-observer-cert-alert@.service; do
    a_check test ! -e "/etc/systemd/system/$unit" || return 1
  done
  a_check install -m 755 "$MONITOR_SOURCE/deploy/reload-nginx-after-cert-renew.sh" /etc/letsencrypt/renewal-hooks/deploy/period-observer-ip-nginx.sh || return 1
  for unit in period-observer-cert-renew.service period-observer-cert-renew.timer period-observer-cert-check.service period-observer-cert-check.timer period-observer-cert-alert@.service; do
    a_check install -m 644 "$MONITOR_SOURCE/deploy/$unit" /etc/systemd/system/ || return 1
  done
  a_check systemctl daemon-reload || return 1
  a_check /snap/bin/certbot renew --cert-name 8.134.37.202 --dry-run || return 1
  a_check systemctl enable --now snap.certbot.renew.timer || return 1
  a_check systemctl enable --now period-observer-cert-renew.timer period-observer-cert-check.timer || return 1
  a_check systemctl start period-observer-cert-check.service || return 1
  a_check systemctl list-timers '*cert*' || return 1
  a_check journalctl -u period-observer-cert-check.service -u period-observer-cert-renew.service -u snap.certbot.renew.service --since today --no-pager || return 1
}
a6_install
```

检查点：已有文件STOP人工核对，不盲目覆盖。snap.certbot.renew.timer**不停止、不关闭**，保留备用。两者使用相同正式config/work/log目录，Certbot锁阻止同时修改；重叠时某次可能提示锁忙并失败，不会并行写坏证书，等待后续任务，不删锁。[官方锁说明](https://eff-certbot.readthedocs.io/en/stable/using.html#lock-files)。正式续期不能改目录绕过锁。

hook仅nginx -t通过后reload并记录公开指纹；续期/重载失败、证书缺失/不足3天触发独立通知，wall/journal保留。自动告警每问题北京时间每日最多2次尝试，失败计数；A5人工测试例外。dry-run不执行deploy hook，不加run-deploy-hooks/force-renewal，不算真实自动续期。失败STOP处理监控，不动业务。

## A7. 固定家庭Wi-Fi定向更新，结束/失败恢复A4

A4先用**关闭Wi-Fi的移动数据**查443；A7再让测试手机连接固定家庭Wi-Fi，查出该网络的**公网IPv4**作为TESTER_IPV4。另一位用户测试期间不在这个家庭网络，用移动数据/另一网络验证仍看到原清单。不能填192.168等局域网IP；如出口被其他用户共享而无法隔离，STOP不开始。按真实remote_addr判断，不能信任客户端X-Forwarded-For；先核对全局real_ip边界。真机测同签名覆盖安装、HTTPS登录/重开/指纹、CSV、退出，不关TLS校验。

本机上传既有APK，不发布公共清单：

```powershell
scp -i $sshKeyPath 'D:\aifx\lottery-observer-github\outputs\android-release\PeriodObserver-1.2.0.apk' root@8.134.37.202:/root/private/window-a/PeriodObserver-1.2.0.apk
```

服务器保存家庭公网IPv4（替换占位）。从**已保留原功能的A4文件**插入测试location，不重新套原模板：

```bash
a7_prepare() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_ready || return 1
  a_save TESTER_IPV4 REPLACE_WITH_TEST_HOME_PUBLIC_IPV4 || return 1
  a_check python3 - "$TESTER_IPV4" <<'PY'
import ipaddress,sys
assert ipaddress.ip_address(sys.argv[1]).version==4 and ipaddress.ip_address(sys.argv[1]).is_global
PY
  test "$?" = 0 || return 1
  a_check test -s "$A_DIR/nginx.https.conf" || return 1
  a_check sha256sum /var/www/period-observer-app/latest.json > "$BACKUP_DIR/public-latest.before.sha256" || return 1
  printf '%s  %s\n' "$APK_SHA256" "$A_DIR/PeriodObserver-1.2.0.apk" | sha256sum -c - || { a_stop 'APK摘要不符'; return 1; }
  a_check install -d -m 755 /var/www/period-observer-apk-test || return 1
  a_check install -m 644 "$A_DIR/PeriodObserver-1.2.0.apk" /var/www/period-observer-apk-test/ || return 1
  a_check python3 - /var/www/period-observer-apk-test "$A_DIR/nginx.https.conf" "$MONITOR_SOURCE" "$TESTER_IPV4" "$A_DIR/nginx.test.conf" <<'PY'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1]); package=root/'PeriodObserver-1.2.0.apk'
value={'versionCode':3,'versionName':'1.2.0','packageName':'com.aifx.observer','url':'https://8.134.37.202/app-downloads/PeriodObserver-1.2.0.apk','sha256':hashlib.sha256(package.read_bytes()).hexdigest(),'size':package.stat().st_size,'notes':'仅测试设备验收，未向全部用户发布'}
(root/'latest.json').write_text(json.dumps(value,ensure_ascii=False),encoding='utf-8')
text=pathlib.Path(sys.argv[2]).read_text(); snippet=(pathlib.Path(sys.argv[3])/'deploy/window-a-apk-test-locations.conf.example').read_text().replace('TESTER_IPV4',sys.argv[4])
marker='# Optional per-tester APK locations belong here; public latest.json stays unchanged.'
assert text.count(marker)==2
pathlib.Path(sys.argv[5]).write_text(text.replace(marker,snippet))
PY
  test "$?" = 0 || return 1
}
a7_prepare
```

检查点：任一步STOP不继续；按本节末restore_a4恢复正常HTTPS，不调用整体rollback。安装仍需**负责人确认 diff 后再继续**：

```bash
a7_apply() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  if ! a_replace_nginx "$A_DIR/nginx.test.conf"; then
    restore_a4 || { a_stop '恢复A4失败，请人工处理Nginx；勿动应用/数据库'; return 1; }
    a_stop 'A7安装失败，已恢复A4，停止测试'; return 1
  fi
  if ! a_check sha256sum -c "$BACKUP_DIR/public-latest.before.sha256"; then
    restore_a4 || { a_stop '恢复A4失败，请人工处理Nginx'; return 1; }
    a_stop '公共摘要核验失败，已恢复A4'; return 1
  fi
}
a7_apply
```

检查点：家庭Wi-Fi拿code3/下载HTTPS包；另一网络仍拿原公共清单，测试包403；公共摘要不变。旧1.1.0在线下载并同签名覆盖1.2.0，再检查应显示最新版，不伪造更高code。

**测试结束或任何失败都执行下面恢复A4；断线后也可source再恢复。** 先diff，负责人确认后重新安装正常HTTPS配置、nginx -t、reload，保留443：

```bash
a7_finish() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  restore_a4 || return 1
  a_check sha256sum -c "$BACKUP_DIR/public-latest.before.sha256" || return 1
  a_check curl --fail -I https://8.134.37.202/m || return 1
}
a7_finish
```

检查点：定向映射移除，正常HTTPS/HTTP旧业务仍可用，公共清单未改。测试文件留独立目录但不映射，不动业务/数据库。真机未通过不发布、不进入B。

## A8. 正式自动续期与两种恢复场景

```bash
a8_observe() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  a_check systemctl show period-observer-cert-renew.timer snap.certbot.renew.timer -p LastTriggerUSec -p NextElapseUSecRealtime || return 1
  a_check journalctl -u period-observer-cert-renew.service -u snap.certbot.renew.service --since today --no-pager || return 1
  a_check cat /var/lib/period-observer-cert-monitor/reload-receipt.json || return 1
  a_check openssl x509 -in /etc/letsencrypt/live/8.134.37.202/fullchain.pem -noout -fingerprint -sha256 || return 1
  a_check "$NODE_BIN" "$MONITOR_ROOT/deploy/check-ip-certificate.mjs" || return 1
}
a8_observe
```

检查点：任一正常timer正式续期后，新指纹不同于A3初始值，加载回执匹配新指纹，时间对应timer/journal，有效期延长；未到期退出0/dry-run不算。通常观察数天，不强制续期。真机和真实自动续期通过后另批B；A结束仍旧版，不迁移、不就绪、不关HTTP。

- **restore_a4**：A7结束/失败、移除定向测试或恢复已审阅的正常HTTPS，保留443及HTTP业务，日常恢复用它。
- **rollback_a**：负责人决定**整体撤掉本窗口HTTPS**，才恢复A0最初Nginx；不是A7常规恢复。

整体回滚需负责人确认；重连沿用原env.sh/原时间戳备份：

```bash
a_rollback_original() {
  source /root/private/window-a/env.sh || { printf 'STOP: source失败\n' >&2; return 1; }
  rollback_a || return 1
  a_check test "$(readlink -f /opt/period-observer/current)" = "$(cat "$BACKUP_DIR/current.before")" || return 1
  a_check systemctl is-active period-observer.service period-observer-tick.timer || return 1
}
a_rollback_original
```

两函数每次替换站点都先diff并交互确认；失败只STOP，不退出shell，不停止/重启业务或恢复数据库。证书、独立监控/私有环境保留。整体撤回443后HTTPS新APK暂不可用，暂用旧客户端/浏览器；必要时仅客户端清除此站点Secure Cookie再登HTTP，不清库/改密码。
