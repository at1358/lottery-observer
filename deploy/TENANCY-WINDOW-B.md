# 窗口B逐条命令清单：tenancy-v1.0.6 / 2026-12-16（新版本待确认，未迁移）


版本模板，绑定不可变标签 tenancy-v1.0.6，提交 __APPROVED_COMMIT__。本次仅为准备，需审阅已填值清单并另行明确批准。原 v1.0.4 批准不适用本包，原 v1.0.5 不移动。

新版本待批准与开工门禁分别记录：

- [x] 12月15日12:03:00 正式定时续期，12:07:53.658 取得匹配的 Nginx 回执。12月16日09:34核验，15:29复查 443 和 8443 均已加载新指纹 69:34:63:3D…BC:2E:DF:81。
- [x] 原签名Android 1.1.0→1.2.0真机覆盖安装、HTTPS登录、导出、退出及在线更新已由用户确认通过；上线当天复核签名包摘要。
- [ ] 审阅本新标签/制品/清单后明确回复“同意部署”；负责人本人在自己的SSH终端执行第10节P1–P4，遇STOP立即停报。
- [ ] 开始前复核定时器、有效证书和匹配回执，8443 独立配置及管理页正常。
- [ ] 当天最新生产一致性副本precheck为readyForMigration=true。任一开工门禁不满足就不开始；本次准备预检不代替上线当天结果。

A7真机已由用户确认通过，34号记录确认A4恢复；公共清单仍1.1.0/code2。真实自动正式续期以本次证据及上线当天复核为准，不用手动续期/未到期检查退出0凑门禁。本轮仅准备，不发布APK或迁移。

待新标签完整验证的制品：

| 内容 | 固定值 |
| --- | --- |
| 业务包 | `period-observer-tenancy-v1.0.6.tar.gz`，__ARTIFACT_BYTES__字节 |
| 业务包SHA-256 | `__APPROVED_ARTIFACT_SHA256__` |
| 原签名APK | `PeriodObserver-1.2.0.apk`，versionCode=3 |
| APK SHA-256 | `c72f963e85dbaf2d871d477b261dcd8ed8120fe951d0b694736a47c1381b29a8` |

业务包本机位置：`D:\aifx\lottery-observer-github\outputs\tenancy-release-v101\outputs\period-observer-tenancy-v1.0.6.tar.gz`。APK本机位置：`D:\aifx\lottery-observer-github\outputs\android-release\PeriodObserver-1.2.0.apk`。真机验收与正式发布只使用原签名包，CI的未签名APK不能代替。

所有服务器段在本人root SSH的**交互Bash**逐段执行，不把整个文档一次粘贴执行，不开启命令跟踪。除第0节首次创建环境文件外，每个执行段第一行都重新source同一份env.sh；失败只打印STOP并从本段函数return，交互终端保留。source失败时整个命令组短路，不执行该段。遇到输入口令/确认文本就由负责人接管TTY。每一检查点不符先停报；20:00尚未验收完成按第7节，20:30前恢复正常业务。

**拟执行窗口为北京时间 2026-12-16（周三）17:30–19:00，19:00 起禁止启动升级阶段，P1 必须在 19:00 前启动。** 19:00 仍需下一升级阶段时停止升级，按第7节处理。不得强杀正在提交的数据库事务。20:00 前未验收即转回滚，20:30 前全部结束。21:30 前后不维护。若 17:30 前准备未完成，停报并改约 12月17日14:00，当前守卫不会在次日放行，需重新确认。

执行前负责人须确认本清单、Android 1.1.0→1.2.0真机覆盖安装/登录/导出/退出/更新全部通过，并取得至少一次**timer触发的正式自动续期**证据。12月12日的手动force-renewal及dry-run均不计入该门禁。缺项保持旧版运行，不开始维护。

正式操作由负责人在线协同。新版本须在审阅新清单后另行明确“同意部署”，到窗口开始前再次报告真实自动续期和当天最新副本readyForMigration=true，缺项不开始。迁移口令、enable-tenancy现有admin密码和确认内容均由负责人本人TTY输入；代理到这些关口停止，不收聊天口令、不代填、不把秘密写文件或参数。副本临时身份和随机口令不是生产凭证。

资料截止按各来源实际配置，开奖按已确认的每天21:35验收。晚间只读观察。回滚不受升级时间守卫限制。

```sh
# 时间守卫、错误处理及恢复函数统一保存在第0节创建的env.sh；不在这里单独执行命令。
```

**本文件不是窗口A命令清单。** 进入前必须取得窗口A两份验收：①timer触发的正式证书续期至少成功一次，指纹变化、Nginx加载回执与日志相符；②负责人确认Android真机登录/导出/覆盖安装/在线更新通过。dry-run、未到期检查退出0都不算正式续期。本计划尚待重新批准，批准后到已约定窗口且门禁通过才执行；本轮仅合并/测试/获准的隔离副本演练，不迁移、不写生产就绪标记。口令只在交互终端输入，不开启命令跟踪。

## 冻结与部署批准（所有生产操作前）

北京时间2026-12-15（周二）20:00冻结代码；之后仅修bug。任何修复必须说明故障、最小范围、回归验证，用新标签与新摘要，不移动已验证标签。新增功能改到本次窗口之外另行计划。

tenancy-v1.0.6 待单独批准。必须先交提交、业务包和 APK 摘要、验证结果及本清单，等待负责人明确回复“同意部署”。遇 STOP 立即停报。回滚全程保持 503，旧库数据、登录、开奖均正常后才恢复 Window A。

## 0. 维护窗口前准备

1. 固定发布分支`release/tenancy-v1.0.0`和标签`tenancy-v1.0.6`，只从该标签构建；标签后的修复另行审阅，用新标签，不移动原标签。不要在停机期间npm安装或编译。
2. 窗口A已完成IP HTTPS、每6小时续期、每日检查及独立机器人告警。监控固定在`/opt/period-observer-cert-monitor`，不跟随current、不重装，也不把CERT_ALERT_WEBHOOK搬进应用环境/备份。Android必须先取得真机验收；推广公共APK清单需负责人确认，窗口A的定向测试不代表全站发布。
3. 服务器本机root终端执行；`systemctl show`确认真实EnvironmentFile和WorkingDirectory，仅读DATA_DIR，不显示整份含令牌的环境文件。

```sh
# 唯一例外：首次初始化时env.sh尚不存在。只执行一次；重连用下面的source段。
set +e
set +u
set +o pipefail
umask 077
b_stop() { printf 'STOP: %s\n' "$*" >&2; return 1; }
b_check() {
  "$@"
  local rc=$?
  if test "$rc" -ne 0; then b_stop "上一条命令失败（状态 $rc）；本段停止，不继续下一段"; return 1; fi
}
b_check_window() {
  b_check python3 -I - <<'PY' || return 1
import datetime
now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
if now.strftime('%Y-%m-%d')!='2026-12-16' or not ('17:30'<=now.strftime('%H:%M')<'19:00'): raise ValueError('不在本次升级时段，停止升级，已进入维护时按第7节处理')
print('WINDOW_B_TIME_OK',now.isoformat())
PY
}
b_check_8443() {
  b_check systemctl is-active aws-quick2api.service || return 1
  b_check python3 -I - <<'PY' || return 1
import ssl,socket,hashlib,http.client,pathlib,json,re
from pathlib import Path as P
site=P('/etc/nginx/conf.d/period-observer.conf')
other=P('/etc/nginx/conf.d/aws-quick2api.conf')
assert hashlib.sha256(other.read_bytes()).hexdigest()=='4b6a2b5f61d2cf68f093322cb06511d8f954737cb9a35eae5745dec7bcca42e2'
assert other.is_file() and not other.samefile(site)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert not re.search(r'(?m)^\s*listen\s+[^;]*\b8443\b',site.read_text())
assert re.search(r'(?m)^\s*listen\s+[^;]*\b8443\b',other.read_text())
def cert(port):
 with socket.create_connection(('127.0.0.1',port),timeout=7) as s,ssl.create_default_context().wrap_socket(s,server_hostname='8.134.37.202') as t:
  if port==8443:
   t.sendall(b'GET /dashboard HTTP/1.1\r\nHost: 8.134.37.202:8443\r\nConnection: close\r\n\r\n')
   res=http.client.HTTPResponse(t);res.begin();assert res.status==200, res.status
   html=res.read(1048576);assert b'<html' in html.lower()
  return hashlib.sha256(t.getpeercert(True)).digest().hex(':').upper()
a,b=cert(443),cert(8443)
receipt=json.loads(P('/var/lib/period-observer-cert-monitor/reload-receipt.json').read_text())
assert a==b==receipt['fingerprint']
print('HTTPS_8443_OK',json.dumps(dict(file=str(other),sha256=sha(other),dashboard=200,main=str(site),mainSHA=sha(site),sameCertificate=True,fingerprint=a,receipt=receipt['at'])))
PY
}
b_save() {
  case "$1" in SNAPSHOT_ARCHIVE|TICK_CHECK_FROM|TICK_CHECK_EPOCH) ;; *) b_stop '不允许持久化该变量'; return 1;; esac
  printf '%s=%q\n' "$1" "${!1}" >> "$B_STATE_DIR/env.sh" || { b_stop '保存续接状态失败'; return 1; }
  b_check chmod 600 "$B_STATE_DIR/env.sh" || return 1
}
b_wait_tick() {
  local state round
  for round in {1..36}; do
    state=$(systemctl show period-observer-tick.service -p ActiveState --value) || { b_stop '无法读取巡检状态'; return 1; }
    case "$state" in inactive|failed) return 0;; active|activating|deactivating) b_check sleep 5 || return 1;; *) b_stop '巡检状态不明确'; return 1;; esac
  done
  b_stop '巡检尚未完全结束；不强杀、不继续停应用或迁移'; return 1
}
b_assert_stopped() {
  local unit state
  for unit in period-observer.service period-observer-tick.service period-observer-tick.timer; do
    state=$(systemctl show "$unit" -p ActiveState --value) || { b_stop '无法核对停机状态'; return 1; }
    case "$state" in inactive|failed) ;; *) b_stop "$unit 尚未完全停止"; return 1;; esac
  done
}
b_nginx_diff() {
  local candidate=$1 label=$2 rc log
  log="$BACKUP_DIR/$label-$(date -u +%Y%m%dT%H%M%SZ)-$$.diff"
  b_check test -f "$NGINX_SITE" || return 1
  b_check test -f "$candidate" || return 1
  B_NGINX_BEFORE=$(sha256sum "$NGINX_SITE") || { b_stop '读取现网配置摘要失败'; return 1; }
  B_NGINX_CANDIDATE=$(sha256sum "$candidate") || { b_stop '读取候选配置摘要失败'; return 1; }
  diff -u -- "$NGINX_SITE" "$candidate" > "$log"
  rc=$?
  if test "$rc" -gt 1; then b_stop 'diff执行失败，未安装配置'; return 1; fi
  b_check cat "$log" || return 1
  printf 'DIFF_ARCHIVE %s\n%s\n%s\n' "$log" "$B_NGINX_BEFORE" "$B_NGINX_CANDIDATE"
  # diff状态1表示存在差异，属预期；负责人和执行人先核对输出，再执行安装。
}
b_restore_window_a() {
  b_check test -f "$BACKUP_DIR/window-a.nginx.conf" || return 1
  b_check install -m 644 "$BACKUP_DIR/window-a.nginx.conf" "$NGINX_SITE" || return 1
  b_check nginx -t || return 1
  b_check systemctl reload nginx || return 1
  printf '%s\n' 'WINDOW_A_NGINX_RESTORED'
}
b_install_nginx() {
  local candidate=$1 actual
  actual=$(sha256sum "$NGINX_SITE") || { b_stop '无法核对现网配置'; return 1; }
  b_check test "$actual" = "$B_NGINX_BEFORE" || return 1
  actual=$(sha256sum "$candidate") || { b_stop '无法核对候选配置'; return 1; }
  b_check test "$actual" = "$B_NGINX_CANDIDATE" || return 1
  if ! install -m 644 "$candidate" "$NGINX_SITE"; then
    b_restore_window_a || { b_stop '安装失败且窗口A配置未完全恢复；立即报告'; return 1; }
    b_stop '配置安装失败，已恢复窗口A并reload'; return 1
  fi
  if ! nginx -t; then
    b_restore_window_a || { b_stop '语法失败且窗口A配置未完全恢复；立即报告'; return 1; }
    b_stop 'nginx -t失败，已恢复window-a.nginx.conf并reload；不得继续'; return 1
  fi
  if ! systemctl reload nginx; then
    b_restore_window_a || { b_stop 'reload失败且窗口A配置未完全恢复；立即报告'; return 1; }
    b_stop 'reload失败，已恢复窗口A并reload'; return 1
  fi
}
b_stop_tick() {
  b_check systemctl stop period-observer-tick.timer || return 1
  b_stop 'tick验收失败，已停timer；保留日志，不强杀正在执行的原子步骤'; return 1
}
b0_initialize() {
  b_check test "$(id -u)" = 0 || return 1
  b_check_window || return 1
  b_check_8443 || return 1
  NODE_BIN=/opt/period-observer-node/current/bin/node
  CURRENT=/opt/period-observer/current
  # 8443 只读核验。只允许本清单替换 period-observer.conf。
  NGINX_SITE=/etc/nginx/conf.d/period-observer.conf
  OLD_RELEASE=$(readlink -f "$CURRENT") || { b_stop 'current解析失败'; return 1; }
  b_check test "$(cat "$OLD_RELEASE/RELEASE_COMMIT")" = 319a6bbe6ed76ae380a5dd3fc51d583e8e9b7bad || return 1
  RELEASE_TAG=tenancy-v1.0.6
  RELEASE_COMMIT=__APPROVED_COMMIT__
  ARTIFACT_SHA256=__APPROVED_ARTIFACT_SHA256__
  TARGET_RELEASE=/opt/period-observer/releases/$RELEASE_TAG
  DATA_DIR=/var/lib/period-observer
  BACKUP_DIR=/var/backups/period-observer/tenancy-$(date -u +%Y%m%dT%H%M%SZ)
  B_STATE_DIR=/root/private/window-b-tenancy-v1.0.6
  b_check test ! -e "$B_STATE_DIR/env.sh" || return 1
  b_check test ! -e "$BACKUP_DIR" || return 1
  b_check test "$OLD_RELEASE" != "$TARGET_RELEASE" || return 1
  b_check test -f "$DATA_DIR/observer.sqlite" || return 1
  b_check test -d "$OLD_RELEASE" || return 1
  APP_USER=$(systemctl show period-observer.service -p User --value) || { b_stop '读取User失败'; return 1; }
  APP_USER=${APP_USER:-root}
  APP_GROUP=$(systemctl show period-observer.service -p Group --value) || { b_stop '读取Group失败'; return 1; }
  if test -z "$APP_GROUP"; then APP_GROUP=$(id -gn "$APP_USER") || { b_stop '读取用户组失败'; return 1; }; fi
  b_check systemctl show period-observer -p EnvironmentFiles -p WorkingDirectory -p User -p Group || return 1
  b_check "$NODE_BIN" --version || return 1
  b_check install -d -m 700 "$BACKUP_DIR" "$B_STATE_DIR" || return 1
  printf '%s\n' 'set +e' 'set +u' 'set +o pipefail' 'umask 077' > "$B_STATE_DIR/env.sh" || { b_stop '创建env.sh失败'; return 1; }
  local name fn
  for name in NODE_BIN CURRENT NGINX_SITE OLD_RELEASE RELEASE_TAG RELEASE_COMMIT ARTIFACT_SHA256 TARGET_RELEASE DATA_DIR BACKUP_DIR B_STATE_DIR APP_USER APP_GROUP; do
    printf '%s=%q\n' "$name" "${!name}" >> "$B_STATE_DIR/env.sh" || { b_stop '保存变量失败'; return 1; }
  done
  for fn in b_stop b_check b_check_window b_check_8443 b_save b_wait_tick b_assert_stopped b_nginx_diff b_restore_window_a b_install_nginx b_stop_tick; do
    declare -f "$fn" >> "$B_STATE_DIR/env.sh" || { b_stop '保存函数失败'; return 1; }
  done
  b_check chmod 600 "$B_STATE_DIR/env.sh" || return 1
  b_check source "$B_STATE_DIR/env.sh" || return 1
  b_check df -h "$DATA_DIR" "$BACKUP_DIR" || return 1
}
b0_initialize || printf '%s\n' 'STOP: 初始化未完成；停下报告，不继续'
```

检查点：本人确认有效EnvironmentFile的DATA_DIR一致（只读取对应路径，不展示整份含令牌文件）；Node24，OLD_RELEASE为真实当前旧版。2倍逻辑库+64MiB为最低迁移备份余量，另留WAL/增长；全库恢复预留6倍。APP_USER/APP_GROUP此时已保存，迁移后提前失败也可回滚。任一不符停止，不猜路径。初始化不会自动批准维护：仍须先取得真实timer续期证据及本版本“同意部署”。第0节前先核对真实DATA_DIR；不能用此填值代替现场确认。

8443 服务独立配置 /etc/nginx/conf.d/aws-quick2api.conf。只读检查其摘要、服务、/dashboard 返回 200 及证书链、IP、443 与 8443 指纹和加载回执。不得编辑、替换或删除该文件，不重启该应用。第0、2、5、6、7节按照检查点复核，并从外部确认 https://8.134.37.202:8443/dashboard 可访问，不输入密码。

**SSH断线重连：不要重跑上面的初始化，不重新生成BACKUP_DIR、不覆盖旧环境备份。** env.sh保存本轮全部公共变量（含时间戳备份目录）、错误/恢复函数；仅追加实际快照路径和观察时间，不保存口令。本人进入交互Bash：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b0_reconnect() {
b_check test -O /root/private/window-b-tenancy-v1.0.6/env.sh || return 1
b_check test "$(stat -c %a /root/private/window-b-tenancy-v1.0.6/env.sh)" = 600 || return 1
printf 'B_STATE %s %s %s\n' "$BACKUP_DIR" "$OLD_RELEASE" "$RELEASE_TAG"
# 先核对current、维护标记、服务和migration.json，确定上次停在哪；未查明前不重跑迁移。
}
b0_reconnect
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

本次直接使用已测试的固定业务包，停机期间不安装依赖/重新构建。门禁通过且获准开始后，先新建0700的`/root/private/window-b`，使用既有SSH方式将上述业务包和原签名APK传到该目录；不传签名私钥。核验摘要后才展开到**全新目录**，不切current：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b0_unpack() {
b_check_window || return 1
ARTIFACT_INPUT=/root/private/window-b/period-observer-tenancy-v1.0.6.tar.gz
b_check test -f "$ARTIFACT_INPUT" || return 1
actual=$(sha256sum "$ARTIFACT_INPUT") || { b_stop '计算业务包摘要失败'; return 1; }
b_check test "${actual%% *}" = "$ARTIFACT_SHA256" || return 1
b_check test ! -e "$TARGET_RELEASE" || return 1
b_check install -d -m 755 "$TARGET_RELEASE" || return 1
b_check tar --no-same-owner -xzf "$ARTIFACT_INPUT" -C "$TARGET_RELEASE" || return 1
b_check test -f "$TARGET_RELEASE/server.js" || return 1
b_check test "$(cat "$TARGET_RELEASE/RELEASE_TAG")" = "$RELEASE_TAG" || return 1
b_check test "$(cat "$TARGET_RELEASE/RELEASE_COMMIT")" = "$RELEASE_COMMIT" || return 1
}
b0_unpack
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

如必须重新构建，需从固定标签在隔离构建机重新运行全部受影响验证，生成新摘要交负责人核对；不能沿用本次已测试制品的摘要。TARGET_RELEASE已存在则停下核验，不覆盖，不盲删。

## 1. 在线一致性副本与只读预检

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b1_precheck() {
b_check_window || return 1
b_check test ! -e "$BACKUP_DIR/precheck.sqlite" || return 1
b_check test ! -e "$BACKUP_DIR/precheck.json" || return 1
b_check "$NODE_BIN" -e 'const{DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1],{readOnly:true});try{d.prepare("VACUUM INTO ?").run(process.argv[2])}finally{d.close()}' "$DATA_DIR/observer.sqlite" "$BACKUP_DIR/precheck.sqlite" || return 1
b_check "$NODE_BIN" "$TARGET_RELEASE/deploy/migrate-linux-tenancy.mjs" --database "$BACKUP_DIR/precheck.sqlite" --promote-user admin --precheck > "$BACKUP_DIR/precheck.json" || return 1
}
b1_precheck
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

上一段完全结束且返回0后，另段验证报告，不只看退出码：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b1_verify_report() {
b_check python3 - "$BACKUP_DIR/precheck.json" <<'PY' || return 1
import json,sys
r=json.load(open(sys.argv[1]))
assert r['readyForMigration'] is True and not r['errors']
print('PRECHECK_READY',r['databaseBytes'],r['counts']['sources'],r['counts']['predictions'])
PY
}
b1_verify_report
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

检查点：退出码0且readyForMigration=true。退出码2是发现问题，不修改数据凑通过；联系负责人确认。只读预检不会替代升级快照。副本演练的命令见`deploy/rehearse-tenancy.mjs`，仅允许新建`/root/private/stage6-<32位hex>`目录，不能传生产路径。部署前用最新生产副本再演练，数据量增长时重新测维护时间。

失败回滚：此步不改生产，无需切换或重启。确认副本路径后清理副本，保留脱敏报告。

## 1.1 正式窗口内先发布公共APK清单，再关闭HTTP业务

此步骤现在不执行。先确认上面的自动续期/真机/清单门禁，再核验本地原签名1.2.0 APK并上传到下面的服务器私有路径。**必须在第2节维护和第5节关闭HTTP业务之前完成**，让旧1.1.0 APK仍能通过HTTP清单和下载地址升级；安装需要手机用户确认，不把清单发布当作所有手机均已升级。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b1_publish_apk() {
b_check_window || return 1
APK_INPUT=/root/private/window-b/PeriodObserver-1.2.0.apk
APK_SHA256=c72f963e85dbaf2d871d477b261dcd8ed8120fe951d0b694736a47c1381b29a8
b_check test -f "$APK_INPUT" || return 1
b_check test ! -e "$BACKUP_DIR/latest.before.json" || return 1
actual=$(sha256sum "$APK_INPUT") || { b_stop 'APK摘要计算失败'; return 1; }
b_check test "${actual%% *}" = "$APK_SHA256" || return 1
b_check cp -p /var/www/period-observer-app/latest.json "$BACKUP_DIR/latest.before.json" || return 1
# 只用核验过的原签名包，不上传签名私钥。当前A4已有下载location；发布器不得改站点。
b_check sha256sum "$NGINX_SITE" > "$BACKUP_DIR/nginx.before-apk.sha256" || return 1
b_check bash "$TARGET_RELEASE/deploy/publish-android-apk.sh" "$APK_INPUT" "$APK_SHA256" 1.2.0 3 || return 1
b_check sha256sum -c "$BACKUP_DIR/nginx.before-apk.sha256" || return 1
b_check python3 - "$APK_SHA256" <<'PY' || return 1
import hashlib,json,urllib.request,sys
for scheme in ['http','https']:
 with urllib.request.urlopen(scheme+'://8.134.37.202/app-downloads/latest.json',timeout=30) as r:
  assert r.status==200
  manifest=json.load(r)
 assert manifest['versionName']=='1.2.0' and manifest['versionCode']==3
 assert manifest['packageName']=='com.aifx.observer' and manifest['sha256']==sys.argv[1]
 # 旧APK使用的HTTP下载必须保留；HTTPS下载也逐字验证。
 digest=hashlib.sha256()
 with urllib.request.urlopen(scheme+'://8.134.37.202/app-downloads/PeriodObserver-1.2.0.apk',timeout=30) as r:
  assert r.status==200
  while chunk:=r.read(65536):digest.update(chunk)
 assert digest.hexdigest()==sys.argv[1]
 print('PUBLIC_ANDROID_READY',scheme,'1.2.0',3)
PY
b_check touch "$BACKUP_DIR/public-apk-verified" || return 1
}
b1_publish_apk
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

检查点：HTTP和HTTPS清单均直接200、版本1.2.0/code3、包名与摘要一致，两种协议下载的APK均与原签名包逐字一致，Nginx摘要未变。任何失败停止，不开始维护。不要关闭证书验证，也不要为消除报错把用户的旧签名替换掉。

## 2. 进入维护并停止写入

通知用户暂停操作，确认没有手动采集、重算、推送在执行。HTTPS最终配置需包含维护标记判断。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b2_maintenance() {
b_check_window || return 1
b_check_8443 || return 1
b_check test -f "$BACKUP_DIR/public-apk-verified" || return 1
b_check test ! -e "$BACKUP_DIR/window-a.nginx.conf" || return 1
b_check cp -p "$NGINX_SITE" "$BACKUP_DIR/window-a.nginx.conf" || return 1
b_check python3 - "$NGINX_SITE" "$BACKUP_DIR/nginx.maintenance.conf" <<'PY' || return 1
import pathlib,sys
text=pathlib.Path(sys.argv[1]).read_text()
marker='server_name 8.134.37.202;'
assert text.count(marker)==2
# 只为两个业务location加维护判断，保持ACME/清单/APK在HTTP和HTTPS可取。
business='    location / {'
assert text.count(business)==2
text=text.replace(business,business+'\n        if (-f /run/period-observer-maintenance) { return 503; }')
pathlib.Path(sys.argv[2]).write_text(text)
PY

b_nginx_diff "$BACKUP_DIR/nginx.maintenance.conf" 'nginx-maintenance' || return 1
# 检查点：核对并留档上面的diff，仅两个业务location增加维护判断，其余不变。
b_check touch /run/period-observer-maintenance || return 1
if ! b_install_nginx "$BACKUP_DIR/nginx.maintenance.conf"; then
  # helper已先尝试恢复window-a.nginx.conf、nginx -t、reload，然后返回失败。
  b_stop '维护配置未生效；已停止本段，不停止应用、不继续迁移'; return 1
fi
b_check_8443 || return 1
b_check systemctl stop period-observer-tick.timer || return 1
}
b2_maintenance
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

轮询`systemctl show period-observer-tick.service -p ActiveState --value`，直到既不是active、activating，也不是deactivating；不能仅凭oneshot没有active就判断结束。再等待最后的HTTP原子同步完成，检查近期tick日志和任务租约。若仍有任务，延后维护，不强杀正在写入的任务。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b2_stop_application() {
b_wait_tick || return 1
b_check systemctl show period-observer-tick.service -p ActiveState || return 1
b_check env TZ=Asia/Shanghai journalctl -u period-observer-tick.service -n 20 --no-pager || return 1
b_check systemctl stop period-observer.service || return 1
b_assert_stopped || return 1
}
b2_stop_application
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

检查点：应用已停止，计时器停止，无其他进程持有写连接。不能在服务仍运行时对生产执行升级工具。

失败回滚：尚未迁移时，保持旧current，启动原应用和timer，移除维护标记；若任务仍在执行则继续等待，不开启迁移。

## 3. 备份环境与执行迁移

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b3_prepare_migration() {
b_check_window || return 1
b_assert_stopped || return 1
b_check test ! -e "$BACKUP_DIR/environment.before" || return 1
b_check cp -p /etc/period-observer.env "$BACKUP_DIR/environment.before" || return 1
b_check chmod 600 "$BACKUP_DIR/environment.before" || return 1
printf '%s\n' "$OLD_RELEASE" > "$BACKUP_DIR/release.before" || { b_stop '保存旧版本路径失败'; return 1; }
printf '%s\n' '停在这里：负责人在自己的SSH终端执行第10节P1；验证通过后才继续第4节'
}
b3_prepare_migration
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

口令由工具在TTY交互输入两次，至少12字符；重定向仅保存JSON报告，不会保存口令。环境备份是独立的服务器私有恢复材料，**不属于产品全库归档**，不能分享或放Git。主密钥如存在仍按既有密钥保管流程单独备份。

迁移工具在事务内逐表检查源数据与迁移后哈希及原账号字段，任何不等自动回滚。本人完成第10节P1的TTY输入后，该段验证10表报告并保存实际快照路径供回滚；不要手工猜UUID：

```sh
# 此处不重复执行迁移或猜快照路径。负责人按第10节P1完成迁移、校验报告并保存SNAPSHOT_ARCHIVE后，执行人重新source env.sh，再继续。
```

检查点：退出码0，10张业务表及原账号字段哈希匹配，materializedDefaults仅包含原先缺失键，sessionsRevoked=true。当前只应用Linux0009/0010，不改已应用迁移，不执行D1升级。记录报告中的pre-tenancy-*.obsenc路径，并把口令交由负责人安全保管。

失败回滚：工具事务失败应回到旧结构。先检查结构，不启动新程序猜测；若已回滚旧结构，恢复旧环境和旧应用。若结构损坏或升级已提交但后续检查失败，执行第7节解密快照恢复，不用旧程序直接打开升级库。

## 4. 环境、权限、代码和就绪确认

用sudoedit修改真实EnvironmentFile，保留所有原有秘密，仅配置HOST=127.0.0.1、PORT=3000、TENANCY_PUBLIC_ORIGIN=https://8.134.37.202、TENANCY_TRUST_PROXY=1、TENANCY_BACKEND_ENABLED=1。不得先开放HTTP租户登录。

**切换current前**必须读取两个单元及所有drop-in，并检查有效参数（已按第2节停服务并等待原子任务结束）：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b4_units_before() {
b_check_window || return 1
b_check systemctl cat period-observer.service period-observer-tick.service || return 1
b_check systemctl cat period-observer.service period-observer-tick.service > "$BACKUP_DIR/units.before.txt" || return 1
b_check systemctl show period-observer.service period-observer-tick.service -p ExecStart -p WorkingDirectory || return 1
}
b4_units_before
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

两个ExecStart的脚本必须分别为`/opt/period-observer/current/server.js`和`/opt/period-observer/current/tick.mjs`；Node为`/opt/period-observer-node/current/bin/node`，WorkingDirectory都为`/opt/period-observer/current`。不能指向平铺旧目录或具体旧release。完整单元输出仅保存在服务器私有目录，不分享可能含Environment的内容。

仅在不符合时添加以下最小drop-in；保留原User、EnvironmentFile及权限加固，不替换整份单元：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b4_fix_units_if_needed() {
b_check_window || return 1
b_assert_stopped || return 1
for unit in period-observer period-observer-tick; do
  override="/etc/systemd/system/$unit.service.d/90-tenancy-release-path.conf"
  b_check test ! -e "$BACKUP_DIR/$unit.override.before" || return 1
  b_check test ! -e "$BACKUP_DIR/$unit.override.absent" || return 1
  if test -f "$override"; then b_check cp -p "$override" "$BACKUP_DIR/$unit.override.before" || return 1; else b_check touch "$BACKUP_DIR/$unit.override.absent" || return 1; fi
  b_check install -d -m 755 "/etc/systemd/system/$unit.service.d" || return 1
done
cat > /etc/systemd/system/period-observer.service.d/90-tenancy-release-path.conf <<'UNIT' || { b_stop '写入路径drop-in失败'; return 1; }
[Service]
WorkingDirectory=/opt/period-observer/current
ExecStart=
ExecStart=/opt/period-observer-node/current/bin/node /opt/period-observer/current/server.js
UNIT
cat > /etc/systemd/system/period-observer-tick.service.d/90-tenancy-release-path.conf <<'UNIT' || { b_stop '写入路径drop-in失败'; return 1; }
[Service]
WorkingDirectory=/opt/period-observer/current
ExecStart=
ExecStart=/opt/period-observer-node/current/bin/node /opt/period-observer/current/tick.mjs
UNIT
b_check systemctl daemon-reload || return 1
b_check systemctl cat period-observer.service period-observer-tick.service || return 1
b_check systemctl show period-observer.service period-observer-tick.service -p ExecStart -p WorkingDirectory || return 1
}
b4_fix_units_if_needed
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

daemon-reload不会启动服务。若更晚drop-in仍覆盖路径则停止人工核对，不删除不明配置。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b4_switch_current() {
b_check_window || return 1
b_assert_stopped || return 1
b_check sudoedit /etc/period-observer.env || return 1
b_check chown "$APP_USER:$APP_GROUP" "$DATA_DIR/observer.sqlite" || return 1
b_check chmod 600 "$DATA_DIR/observer.sqlite" || return 1
b_check test ! -e /opt/period-observer/current.tenancy-new || return 1
b_check ln -s "$TARGET_RELEASE" /opt/period-observer/current.tenancy-new || return 1
b_check mv -Tf /opt/period-observer/current.tenancy-new "$CURRENT" || return 1
}
b4_switch_current
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

**切换current后再次核对：**

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b4_units_after() {
b_check systemctl cat period-observer.service period-observer-tick.service || return 1
b_check systemctl show period-observer.service period-observer-tick.service -p ExecStart -p WorkingDirectory || return 1
b_check test "$(readlink -f "$CURRENT")" = "$TARGET_RELEASE" || return 1
printf '%s\n' '停在这里：负责人依次执行第10节P2、核对预览，再执行P3；不要把两项一次粘贴'
}
b4_units_after
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

检查点：两个有效ExecStart仍指向current下的server.js/tick.mjs，新软链接指向标签构建目录，原release保留。不要递归chown整个磁盘或删除旧release。即使设置了环境变量，缺少就绪标记仍应503。

负责人先执行第10节P2预览，核对通过后才另段执行P3正式启用；两步都需本人输入现有超级管理员admin的密码，并逐字输入工具显示的主机名、数据库绝对路径、HTTPS origin、六阶段验收确认内容：

```sh
# 由负责人本人依次执行第10节P2（dry-run）和P3（正式）。此处不另列重复命令，避免误执行两次。
```

只接受Linux本机root交互终端和本地数据库；拒绝管道、网络文件系统、无效/停用/租户管理员身份、密码错误和确认不匹配。dry-run不改库；正式执行写平台审计。没有API能设置此标记。SSH登录后的服务器TTY可用，不能从浏览器调用此命令；不要为了自动化把密码塞入参数或环境。

失败回滚：就绪确认失败保持503，检查HTTPS/身份/确认内容，不跳过认证。需要恢复业务时执行第7节。

## 5. 启动应用并验证，暂不启动timer

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b5_start_application() {
b_check_window || return 1
b_check systemctl start period-observer.service || return 1
b_check systemctl is-active period-observer.service || return 1
b_check ss -ltnp || return 1
# 检查点：3000仅监听127.0.0.1；按下文完成HTTPS/错误代理头的隔离验证，未通过不执行下一段。
}
b5_start_application
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

检查点：仅127.0.0.1:3000监听。按HTTPS文档执行后端直连HTTP、错proto、错host负向检查，均403；使用正确的HTTPS代理身份验证登录（不要把有效Cookie写入共享日志）。维护标记尚在，公网仍503；可在仅本机临时测试代理中核验，不向公网开放测试端口。

离线就绪已写入、应用已启动并通过本机隔离验证后，才把A配置替换成B模板关闭HTTP业务代理。保留原http作用域map前缀；确认公共APK清单/下载已按负责人批准准备，不能把定向测试误当作已全站发布：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b5_apply_window_b_nginx() {
b_check_window || return 1
b_check_8443 || return 1
b_check test -f "$BACKUP_DIR/window-a.nginx.conf" || return 1
b_check python3 - "$NGINX_SITE" "$TARGET_RELEASE/deploy/tenancy-https.conf.example" "$BACKUP_DIR/nginx.window-b.conf" <<'PY' || return 1
import pathlib,sys
old=pathlib.Path(sys.argv[1]).read_text(); first=old.index('server {')
pathlib.Path(sys.argv[3]).write_text(old[:first]+pathlib.Path(sys.argv[2]).read_text())
PY

b_nginx_diff "$BACKUP_DIR/nginx.window-b.conf" 'nginx-window-b' || return 1
# 检查点：先核对diff并留档，确认仅HTTP业务关闭、HTTPS权限代理/备份路由等预期变化；不明差异STOP。
# 此处应用已切换，安装失败只恢复维护配置并保持 503，禁止提前开放 Window A。
b_check touch /run/period-observer-maintenance || return 1
b_check cmp -s "$BACKUP_DIR/nginx.maintenance.conf" "$NGINX_SITE" || return 1
b_check test "$(sha256sum "$BACKUP_DIR/nginx.window-b.conf")" = "$B_NGINX_CANDIDATE" || return 1
if ! install -m 644 "$BACKUP_DIR/nginx.window-b.conf" "$NGINX_SITE" || ! nginx -t || ! systemctl reload nginx; then
  b_check install -m 644 "$BACKUP_DIR/nginx.maintenance.conf" "$NGINX_SITE" || return 1
  b_check nginx -t || return 1
  b_check systemctl reload nginx || return 1
  b_stop 'B 配置未生效，已恢复维护配置并保留 503，停报'; return 1
fi
b_check_8443 || return 1
}
b5_apply_window_b_nginx
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

检查点：80不再代理业务和登录，只保留ACME及旧APK更新下载，其他跳HTTPS；443仍因维护标记503。随后移除维护标记，用真实HTTPS登录核对默认租户来源/资料/目录/开奖/自建/组合/账本数量、首次原文、最新期数及权限。现有admin成为平台身份，其余用户仍属默认租户，密码不变。**所有旧会话包括Android重新登录。** 不创建预设密码账号。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b5_open_https() {
b_check_window || return 1
b_check_8443 || return 1
b_check rm -f /run/period-observer-maintenance || return 1
}
b5_open_https
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

失败回滚：重新touch维护标记，停止应用；执行第7节。没有核验前不启动调度，不手工发送企业微信测试消息。

## 6. 恢复调度与全库恢复专用操作

普通0010升级保留原enabled和计划，**不要**执行全库恢复清单命令；它会拒绝没有清单的数据库。核验后：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b6_start_and_observe() {
b_check_window || return 1
TICK_CHECK_FROM=$(date -u '+%Y-%m-%d %H:%M:%S UTC') || { b_stop '记录观察时间失败'; return 1; }
TICK_CHECK_EPOCH=$(date +%s) || { b_stop '记录观察时间失败'; return 1; }
b_save TICK_CHECK_FROM || return 1
b_save TICK_CHECK_EPOCH || return 1
b_check systemctl start period-observer-tick.timer || return 1
b_check systemctl list-timers period-observer-tick.timer || { b_stop_tick; return 1; }
# 观察完整2分钟，不手动额外触发tick；每30秒汇报一次。
for round in 1 2 3 4; do
  b_check sleep 30 || { b_stop_tick; return 1; }
  b_check systemctl show period-observer-tick.service -p ActiveState -p Result -p ExecMainStatus || { b_stop_tick; return 1; }
  b_check env TZ=Asia/Shanghai journalctl -u period-observer-tick.service --since "$TICK_CHECK_FROM" --no-pager || { b_stop_tick; return 1; }
done
b_check env TZ=Asia/Shanghai journalctl -u period-observer-tick.service --since "$TICK_CHECK_FROM" --no-pager > "$BACKUP_DIR/tick-first-two-minutes.log" || { b_stop_tick; return 1; }
grep -E '(^|[^0-9])(403|503)([^0-9]|$)|Local scheduled request failed|Failed with result' "$BACKUP_DIR/tick-first-two-minutes.log"
grep_result=$?
if test "$grep_result" -ne 1; then b_stop_tick; return 1; fi
tick_result=$(systemctl show period-observer-tick.service -p Result --value) || { b_stop_tick; return 1; }
tick_status=$(systemctl show period-observer-tick.service -p ExecMainStatus --value) || { b_stop_tick; return 1; }
if test "$tick_result" != success || test "$tick_status" != 0; then b_stop_tick; return 1; fi
printf '%s\n' 'TICK_JOURNAL_AND_RESULT_OK；还须执行下一段默认租户状态检查'
}
b6_start_and_observe
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

日志可能只有通用Local scheduled request failed，还必须确认Result=success、ExecMainStatus=0；不能只搜不到403/503就通过。再只读检查默认租户状态，不触发额外业务：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b6_verify_tenant_state() {
b_check test -n "${TICK_CHECK_EPOCH:-}" || { b_stop_tick; return 1; }
if ! "$NODE_BIN" --input-type=module - "$DATA_DIR/observer.sqlite" "$TICK_CHECK_EPOCH" <<'NODE'
import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(process.argv[2],{readOnly:true});
try {
 const since=Number(process.argv[3])*1000;
 const rows=db.prepare("SELECT key,value FROM settings WHERE tenant_id='default' AND key IN ('tenantTickState','tenantTickState:deadline','tenantTickState:critical','tenantTickState:normal')").all();
 const states=rows.map(r=>{const v=JSON.parse(r.value);return {key:r.key,status:v.status,lastRun:v.lastRun,finishedAt:v.finishedAt,fresh:Date.parse(v.lastRun)>=since};});
 console.log(JSON.stringify(states,null,2));
 if(!['deadline','critical','normal'].every(p=>states.some(s=>s.key==='tenantTickState:'+p&&s.fresh&&['success','partial','yielded'].includes(s.status))))throw Error('默认租户三阶段状态未完整刷新');
} finally {db.close();}
NODE
then
  b_stop_tick; return 1
fi
b_check_8443 || return 1
}
b6_verify_tenant_state
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

新调度实际写tenantTickState:deadline/critical/normal，旧无后缀键可能不更新。三项lastRun须晚于启用timer；partial表示业务失败，须核对原因。未更新、门禁错误或进程失败时先停timer并保留日志，核对令牌、HTTPS、就绪和release，必要时按第7节回滚；不能直接强杀未结束的开奖原子任务。

如果走的是阶段5“全库导入独立新库”的灾备流程，先停应用和timer、验证新文件、安装到DATA_DIR、按前文就绪/HTTPS步骤验证；全库恢复默认仍暂停。随后才使用以下专用命令。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b6_disaster_restore_only() {
# 仅“全库灾备导入”才执行，普通0009/0010升级跳过本段；负责人本人操作TTY。
b_assert_stopped || return 1
b_check "$NODE_BIN" "$TARGET_RELEASE/deploy/restore-automation.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --all-tenants --dry-run || return 1
printf '%s\n' '停下核对预览；正式恢复命令另段执行，不把预览与正式动作一次粘贴'
}
b6_disaster_restore_only
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'

```

仅确属全库恢复且逐租户预览核对通过后，负责人另段执行；普通本次升级不执行：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b6_disaster_restore_confirmed() {
b_assert_stopped || return 1
b_check "$NODE_BIN" "$TARGET_RELEASE/deploy/restore-automation.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --all-tenants || return 1
}
b6_disaster_restore_confirmed
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

预览完整逐来源enabled/next_run和逐计划enabled路径，不截断；口令和WebHook不输出。需要输入超级管理员密码及绑定主机/数据库/清单摘要/目标的确认文本。每租户独立事务，成功后写审计并标已恢复；重复运行跳过已完成租户。配置若在恢复后被改过，会拒绝覆盖，不提供强制跳过开关。清单保存原始JSON文本，防止格式或其他配置被改写；该表含私有配置，只允许本机工具读取，按数据库同等保密保护。

此命令不会启用停用租户本身，也不会启动timer。next_run按原值恢复，过去的时间可能导致追赶采集或推送，先预览再确认。单租户导入永远没有此清单，全部暂停且不可执行该命令。

恢复完成核对后才启动timer。若个别租户冲突，保留已完成租户状态和审计，其余保持暂停，先人工核对，不修改其他租户凑成功。

## 7. 回滚

回滚会丢失加密快照之后新增/更正的数据。若已经恢复外部写入，先取得当前失败库的加密备份并保留，以便后续人工恢复增量；不能用旧库覆盖后声称数据无损。

回滚先安装本轮保存的nginx.maintenance.conf并reload，实际确认HTTP/HTTPS的/m均为503，然后停timer并等待巡检结束，再停应用。不能只touch维护标记：Window A配置不读取该标记。旧库、登录、开奖未核验通过前，一直保留维护配置和标记，不装回window-a.nginx.conf、不启动timer。回滚不调用b_check_window，仍需20:30前完成。重连先按第0节加载原env.sh。若迁移中断导致SNAPSHOT_ARCHIVE尚未写入env.sh，先本人核对该BACKUP_DIR内实际归档、迁移日志和结构，不任意选其他轮次归档、不重跑迁移。尚未迁移时无需解密覆盖，但仍按维护→核验旧业务→恢复Window A的顺序收尾。

解密到**新私有文件**，不能覆盖当前库：

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b7_prepare_rollback() {
# 回滚不调用升级时间守卫。
b_check touch /run/period-observer-maintenance || return 1
b_check test -f "$BACKUP_DIR/nginx.maintenance.conf" || return 1
b_nginx_diff "$BACKUP_DIR/nginx.maintenance.conf" 'nginx-rollback-maintenance' || return 1
# 回滚不用b_install_nginx：该helper失败会装回Window A，违反此处持续维护的要求。
b_check install -m 644 "$BACKUP_DIR/nginx.maintenance.conf" "$NGINX_SITE" || return 1
b_check nginx -t || return 1
b_check systemctl reload nginx || return 1
http_status=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' -H 'Host: 8.134.37.202' http://127.0.0.1/m) || { b_stop 'HTTP维护探针失败'; return 1; }
b_check test "$http_status" = 503 || return 1
https_status=$(curl -sS --max-time 15 --resolve '8.134.37.202:443:127.0.0.1' -o /dev/null -w '%{http_code}' https://8.134.37.202/m) || { b_stop 'HTTPS维护探针失败'; return 1; }
b_check test "$https_status" = 503 || return 1
b_check_8443 || return 1
b_check systemctl stop period-observer-tick.timer || return 1
b_wait_tick || return 1
b_check systemctl stop period-observer.service || return 1
b_assert_stopped || return 1
b_check test -n "${SNAPSHOT_ARCHIVE:-}" || return 1
b_check test -f "$SNAPSHOT_ARCHIVE" || return 1
printf '%s\n' '停在这里：负责人执行第10节P4，核对解密报告后再继续替换数据库'
}
b7_prepare_rollback
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

交互输入快照口令并确认主机与新文件。工具验证GCM、旧库结构/关联、逐表哈希清单，清空会话/限流后输出结果；错误口令、篡改、截断、非旧库和已有输出文件都拒绝。将hashVerification与迁移报告迁移前数据核对；只恢复通过验证的文件。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b7_restore_old_pair() {
b_assert_stopped || return 1
b_check test -f "$BACKUP_DIR/rollback-verified.sqlite" || return 1
b_check test -f "$BACKUP_DIR/rollback-verification.json" || return 1
b_check python3 - "$BACKUP_DIR/migration.json" "$BACKUP_DIR/rollback-verification.json" <<'PY' || return 1
import json,sys
m=json.load(open(sys.argv[1]));r=json.load(open(sys.argv[2]))
assert r['restored'] is True and r['sessionsRevoked'] is True
assert set(m['hashVerification'])==set(r['hashVerification'])
for table,before in m['hashVerification'].items():
 after=r['hashVerification'][table]
 assert (before['count'],before['sha256'])==(after['count'],after['sha256']), table
print('ROLLBACK_TEN_TABLE_HASHES_OK')
PY
FAILED_DIR="$BACKUP_DIR/failed-upgrade"
b_check test ! -e "$FAILED_DIR" || return 1
b_check install -d -m 700 "$FAILED_DIR" || return 1
b_check mv "$DATA_DIR/observer.sqlite" "$FAILED_DIR/observer.sqlite" || return 1
for suffix in -wal -shm -journal; do
  if test -f "$DATA_DIR/observer.sqlite$suffix"; then b_check mv "$DATA_DIR/observer.sqlite$suffix" "$FAILED_DIR/observer.sqlite$suffix" || return 1; fi
done
b_check install -m 600 -o "$APP_USER" -g "$APP_GROUP" "$BACKUP_DIR/rollback-verified.sqlite" "$DATA_DIR/observer.sqlite" || return 1
b_check cp -p "$BACKUP_DIR/environment.before" /etc/period-observer.env || return 1
# 仅恢复本轮记录的路径drop-in；其他单元和drop-in不动。
for unit in period-observer period-observer-tick; do
  override="/etc/systemd/system/$unit.service.d/90-tenancy-release-path.conf"
  if test -f "$BACKUP_DIR/$unit.override.before"; then b_check cp -p "$BACKUP_DIR/$unit.override.before" "$override" || return 1
  elif test -f "$BACKUP_DIR/$unit.override.absent"; then b_check rm -f "$override" || return 1; fi
done
b_check systemctl daemon-reload || return 1
b_check test ! -e /opt/period-observer/current.rollback-new || return 1
b_check ln -s "$OLD_RELEASE" /opt/period-observer/current.rollback-new || return 1
b_check mv -Tf /opt/period-observer/current.rollback-new "$CURRENT" || return 1
b_check systemctl start period-observer.service || return 1
b_check systemctl is-active period-observer.service || return 1
b_check cmp -s "$BACKUP_DIR/nginx.maintenance.conf" "$NGINX_SITE" || return 1
b_check test -f /run/period-observer-maintenance || return 1
printf '%s\n' '旧代码/旧库已成对恢复；继续保持维护503，先核对旧库数据、登录和开奖'
}
b7_restore_old_pair
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

检查点：旧代码+旧库成对恢复，HTTPS仍保留，不降低为HTTP；旧会话为0。失败库及其WAL一起保留，不能与恢复库混用。此时公网持续503，通过仅本机隔离入口或SSH隧道核对旧版登录、旧库来源/资料/目录/账本及首次原文、最新开奖与生肖完整性；Cookie及密码不记录到共享日志。核对期间不启动采集、重算、推送或timer。任何校验失败保持维护，STOP并报告。

**只有上述旧库数据、登录、开奖三项实际核验都正常，才另段执行下面的恢复开放命令。** 保存核验结果后再装回Window A；不能把“服务active”或哈希一致当作登录和开奖验收。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b7_reopen_verified_legacy() {
# 前置检查点：旧库数据、登录、开奖三项实测均通过，结果已留档；否则不要调用本函数。
b_check_8443 || return 1
b_check cmp -s "$BACKUP_DIR/nginx.maintenance.conf" "$NGINX_SITE" || return 1
b_check test -f /run/period-observer-maintenance || return 1
b_nginx_diff "$BACKUP_DIR/window-a.nginx.conf" 'nginx-rollback-open' || return 1
b_check install -m 644 "$BACKUP_DIR/window-a.nginx.conf" "$NGINX_SITE" || return 1
if ! nginx -t || ! systemctl reload nginx || ! b_check_8443; then
  # 重新保持维护配置，不开放未通过验证的Nginx；任何恢复失败都立即STOP。
  b_check install -m 644 "$BACKUP_DIR/nginx.maintenance.conf" "$NGINX_SITE" || return 1
  b_check nginx -t || return 1
  b_check systemctl reload nginx || return 1
  b_stop '恢复Window A失败，已重新加载维护配置；不移除维护标记、不启动timer'; return 1
fi
b_check rm -f /run/period-observer-maintenance || return 1
b_check systemctl start period-observer-tick.timer || return 1
printf '%s\n' '已核验旧业务后恢复Window A及原巡检'
}
b7_reopen_verified_legacy
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

## 8. 七天观察与维护窗口

每天检查：

- `journalctl -u period-observer.service`：503门禁异常、401/403、SQLITE_BUSY/外键错误、worker异常；不把Cookie/请求体/带参URL复制到报告。
- `journalctl -u period-observer-tick.service` 和timer：是否持续每分钟运行；租户轮转、超时退让、失败重试和延期是否合理。
- 平台审计：离线就绪/恢复动作、切换及写入确认、拒绝的跨租户请求、用户状态变化。
- 业务：21:30/21:35截止、21:35开奖、21:45自建、21:50模拟；推送去重和失败重试；缺失资料不进入正确率分母。
- 默认租户历史资料数量/首次原文、账本余额、最新错误/正确期号；新租户仍不包含其他租户数据。
- WebHook、提醒和采集计划状态，尤其灾备全库恢复后哪些租户已明确恢复；只用真实业务计划，不发送“测试”群消息。
- IP短期证书剩余天数：每天运行`"$NODE_BIN" /opt/period-observer-cert-monitor/deploy/check-ip-certificate.mjs`，不少于3天；检查每日独立机器人告警和每6小时续期timer/日志。少于3天立即处理，不等观察结束；80挑战路由一直保留。CERT_ALERT_WEBHOOK始终只在独立服务器环境文件，不进入业务备份/API/审计。
- 磁盘、WAL、备份。七天内保留旧release、迁移前加密快照和失败库；不要自动清理原文/版本/快照。

可选jobs复合索引与运行日志保留期限，放在7天观察期结束后作为独立迁移提案另行审阅。本标签不包含这些迁移，不自动删除运行日志或原文/历史证据。

以本次新标签的副本预检、完整迁移和回滚哈希、评分实算、排行实测为准。

评分方案在默认租户中核对 51 项条件，算法为 score15，禁止为验收改动原计划或触发真实采集与推送。

建议在制品、IP证书、续期/告警和副本预检都提前完成的前提下预留 **10–15分钟维护窗口**，包含人工登录/权限/资料核对和回滚余量；这是本次数据规模的估算，不把模拟网络耗时当作实际外站响应保证。上线当天数据量或版本变化后重新演练。每阶段实测详见阶段6交付与生产副本JSON报告。


## 9. 当日21:35开奖及各来源截止的只读验收

迁移或回滚须在20:30前完成。先报告技术验收及两分钟巡检观察，晚间业务另行只读验收，不得提前宣称成功。

核对各来源实际截止及每天21:35开奖同步计划后，当晚仅只读观察：默认租户deadline/critical/normal状态持续刷新；当期collection_periods按配置截止落定；开奖job成功且draws最新期及6个平码/特码/生肖完整，复核及自建/组合/账本按各自计划更新。只报告实际成功和真实业务等待/失败原因，不为了凑通过修改资料或补发群测试。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b9_evening_readonly() {
# 当天21:41后只读取该时间段日志；不要手工触发tick/crawl/push。
b_check env TZ=Asia/Shanghai journalctl -u period-observer-tick.service --since '2026-12-16 21:30:00' --until '2026-12-16 21:41:00' --no-pager || return 1
}
b9_evening_readonly
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

配合HTTPS页面只读核对当期期号、开奖结果、截止记录和实际计划；分享报告时去掉秘密/会话/带参URL。21:30前后不执行维护、迁移、重启或未经确认的回滚；晚间若发现问题保留证据立即报告并商定非高峰处理。两项实际验收完成后才发窗口B最终业务报告。


## 10. 负责人本人在自己SSH终端执行（四个独立交接点）

以下完整命令已展开工具和参数，不依赖另一个SSH会话里的临时变量。每段第一行先加载原env.sh；本节不是连续执行脚本。代理到交接点停下，负责人在线完成该项、返回结果后，代理再检查报告。本人输入密码/口令/确认内容，不经聊天，不录屏记录输入，不放URL、文件或环境变量。

### P1：第3节的正式迁移 --confirm-upgrade

执行前：已获本版本“同意部署”，处于12月16日17:30–19:00；真实timer续期及APK门禁已通过；当天最新副本precheck为readyForMigration=true；第2节维护与应用/timer完全停止；环境备份、旧release、Window A配置齐全。此命令会迁移生产；仅在获本新版本批准后执行。P1 启动须严格早于 19:00，临近截止无法完成交互时不启动。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b_personal_migrate() {
b_check_window || return 1
b_assert_stopped || return 1
b_check test -f "$BACKUP_DIR/precheck.json" || return 1
b_check python3 - "$BACKUP_DIR/precheck.json" <<'PY' || return 1
import json,sys
r=json.load(open(sys.argv[1]));assert r['readyForMigration'] is True and not r['errors']
PY
b_check test -f "$BACKUP_DIR/environment.before" || return 1
b_check test ! -e "$BACKUP_DIR/migration.json" || return 1
# 口令只由本人在TTY输入两次；stdout只保存报告，stderr保留交互提示。
b_check_window || return 1
b_check "$NODE_BIN" "$TARGET_RELEASE/deploy/migrate-linux-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --backup-directory "$BACKUP_DIR" --promote-user admin --confirm-upgrade > "$BACKUP_DIR/migration.json" || return 1
SNAPSHOT_ARCHIVE=$(python3 - "$BACKUP_DIR/migration.json" "$BACKUP_DIR" <<'PY'
import json,pathlib,re,sys
r=json.load(open(sys.argv[1]));p=pathlib.Path(r['backupPath']).resolve()
assert r['dryRun'] is False and r['sessionsRevoked'] is True and r['promotedUser']=='admin'
assert r['defaultTenant']=='default' and len(r['hashVerification'])==10
for table,h in r['hashVerification'].items():
 assert re.fullmatch('[a-f0-9]{64}',h['sha256']) and h['count']==r['counts'][table],table
assert p.parent==pathlib.Path(sys.argv[2]).resolve() and p.is_file() and p.suffix=='.obsenc'
assert p.stat().st_mode & 0o777 == 0o600
print(p)
PY
) || { b_stop '迁移报告/快照路径校验失败；不继续，不重跑迁移'; return 1; }
b_save SNAPSHOT_ARCHIVE || return 1
printf 'MIGRATION_REPORT_OK SNAPSHOT_ARCHIVE=%s\n' "$SNAPSHOT_ARCHIVE"
}
b_personal_migrate
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

执行后：命令必须返回0；代理核对migration.json的10张业务表计数/哈希（工具内部前后不一致即回滚）、账号原字段校验、materializedDefaults仅新增原先缺失键、sessionsRevoked=true，以及真实加密归档存在且权限0600；确认env.sh中的SNAPSHOT_ARCHIVE等于报告值。负责人自行保管归档口令。报告失败或断线先查实际结构/报告，不能再次盲跑迁移。

### P2：第4节 enable-tenancy 只读预览

执行前：迁移已通过；current已指向固定v1.0.6；环境为HTTPS IP origin，应用/timer仍停止；两个systemd有效路径核对通过。本人输入现有admin密码及工具显示的确认内容。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b_personal_enable_preview() {
b_check_window || return 1
b_assert_stopped || return 1
b_check "$NODE_BIN" "$TARGET_RELEASE/deploy/enable-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --environment-file /etc/period-observer.env --accept-stages 1,2,3,4,5,6 --dry-run || return 1
}
b_personal_enable_preview
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

执行后：返回0；代理与负责人核对预览中的主机、生产数据库绝对路径、origin为https://8.134.37.202、六阶段验收完整、身份为平台超级管理员admin。dry-run不写就绪标记。任何不符STOP，不执行P3。

### P3：第4节 enable-tenancy 正式执行

执行前：P2预览完全通过且负责人确认，参数/数据库/版本/环境未变。本人再次输入admin密码及完整确认文本。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b_personal_enable_confirm() {
b_check_window || return 1
b_assert_stopped || return 1
b_check "$NODE_BIN" "$TARGET_RELEASE/deploy/enable-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --environment-file /etc/period-observer.env --accept-stages 1,2,3,4,5,6 || return 1
}
b_personal_enable_confirm
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

执行后：返回0；代理仅只读核对tenancyReleaseReadiness六阶段全部通过且有对应离线启用审计；不得通过API写入。随后才按第5节启动应用、负向验证HTTPS策略、替换Nginx；不跳过账号校验。

### P4：第7节回滚解密 restore-legacy-snapshot

执行前：已按第7节决定回滚并停应用/timer，巡检完全结束；确认SNAPSHOT_ARCHIVE来自本轮实际迁移，失败库及后续增量保留策略已核对；新输出文件不存在。此步骤只解密到备份目录中的新文件，不直接覆盖生产。

```sh
source /root/private/window-b-tenancy-v1.0.6/env.sh && {
b_personal_restore_snapshot() {
# 只在已决定按第7节回滚时执行；不受继续升级的时间守卫阻挡。
b_assert_stopped || return 1
b_check test -n "${SNAPSHOT_ARCHIVE:-}" || return 1
b_check test -f "$SNAPSHOT_ARCHIVE" || return 1
b_check test ! -e "$BACKUP_DIR/rollback-verified.sqlite" || return 1
b_check test ! -e "$BACKUP_DIR/rollback-verification.json" || return 1
# 必须保持stdout为TTY，不重定向、不经tee，口令由本人输入。
b_check "$NODE_BIN" "$TARGET_RELEASE/deploy/restore-legacy-snapshot.mjs" --archive "$SNAPSHOT_ARCHIVE" --output "$BACKUP_DIR/rollback-verified.sqlite" --promote-user admin --report "$BACKUP_DIR/rollback-verification.json" || return 1
}
b_personal_restore_snapshot
} || printf '%s\n' 'STOP: 本段未完成；保留当前终端，停下报告，不执行下一段'
```

执行后：返回0；工具确认GCM/旧结构/关联/哈希及会话清空。代理先对rollback-verification.json和migration.json逐表比对10项计数/哈希，确认无差异后，才执行第7节成对恢复旧库/旧代码/旧环境，持续保持nginx.maintenance.conf和维护503。旧库数据、登录、开奖实测全部正常后才另段恢复Window A并移除维护标记。恢复不会保留快照之后的新增数据，失败库及WAL必须保留。20:30前完成；任何STOP停下报告，不重复解密或覆盖现有文件。

## 11. 来源51与生产评分15码版本的证据说明

2026-12-13 03:00–03:17（北京时间）通过既有可信主机记录、StrictHostKeyChecking=yes，只读查询当前生产及既存备份；没有复制/修改生产库、配置或服务，没有采集/推送。

- 减少的是 **901.com【经典24码】作者：小辣椒**，source id为`6b24fc49-9a5a-486b-9d4a-f4da531c1394`。
- **2026-12-02 03:37:59.601（北京时间）**：移入回收站，批次`7cc90a3c-155c-4a83-8095-4ddaec724658`；原UTC时间`2026-12-01T19:37:59.601Z`。12月9日既存备份里物理总数52、未删除有效来源51，这1条已带deleted_batch。
- **2026-12-11 12:12:02.399（北京时间）**：资料管理记录“已彻底删除9项回收站记录”，日志的对象名称包含该来源，清除了该来源；12月12日02:01前的既存备份已是物理总数51、有效51，来源ID集合与现在一致、无其他新增/丢失。目前回收站仅1条已恢复的组合记录。旧日志没有记录操作者账号，无法据此指认某个人；能确认是回收站彻底删除业务操作，不是本次迁移或12月13日发布删除来源。
- 证据：`/var/backups/period-observer/20261208T191414Z-1269438/observer.sqlite`、`collector-repair-4a166423bc503a772d29ee9df78c6583d1907054.sqlite`两份只读备份均有同一删除批次；`before-collector-recapture-20261211T180108Z.sqlite`及当前均为51。只分享名称/ID/时间/计数，不输出网址参数或私有设置。

当前生产由 /opt/period-observer/current/RELEASE_COMMIT 和 .deployed-commit 双重确认，实际为 319a6bbe6ed76ae380a5dd3fc51d583e8e9b7bad，目录 collector-repair-319a6bb-20261215。GitHub main 与服务器源码目录仍为 bc73633，不能用它们替代 current。回滚目标取现场 OLD_RELEASE。

原评分方案自动计算、刷新和推送关闭，保留现网设置。已合入评分 d8c26a3 / bc73633 与采集修复 db38b02 / 319a6bb。

本次准备不改变生产服务、数据库、公开 APK 或就绪状态。新制品待确认。
