# 窗口B逐条命令清单：tenancy-v1.0.3 / 2026-12-17（待负责人确认）


版本模板（待填入经批准的提交及制品摘要），绑定不可变标签`tenancy-v1.0.3`、提交`__APPROVED_COMMIT__`。正式操作只使用交付时填写完整SHA和制品摘要的本地逐条清单。本模板含__APPROVED_*占位符，不能直接执行；原标签不移动。**现在仅供审阅，不执行下列生产写入命令。** 12月12日已授权的服务器操作仅为只读VACUUM副本和0700独立副本演练，生产数据库、current、业务配置和服务未更改。

待负责人逐项确认：

- [ ] 证书timer至少一次真正正式自动续期；记录timer触发时间、续期日志、新指纹与Nginx加载回执。仅定时检查退出0、手动续期或dry-run不算。
- [x] 原签名Android 1.1.0→1.2.0真机覆盖安装、HTTPS登录、导出、退出及在线更新已由用户确认通过；上线当天复核签名包摘要。
- [ ] 确认此清单及维护时间，收到本版本计划后明确回复“同意部署”；12月17日14:00在线确认开始。

A7真机已由用户确认通过，34号记录确认A4恢复；公共清单仍1.1.0/code2。真实自动正式续期以本次证据及上线当天复核为准，不用手动续期/未到期检查退出0凑门禁。本轮仅准备，不发布APK或迁移。

已验收制品：

| 内容 | 固定值 |
| --- | --- |
| 业务包 | `period-observer-tenancy-v1.0.3.tar.gz`，大小见批准的制品清单 |
| 业务包SHA-256 | `__APPROVED_ARTIFACT_SHA256__` |
| 原签名APK | `PeriodObserver-1.2.0.apk`，versionCode=3 |
| APK SHA-256 | `c72f963e85dbaf2d871d477b261dcd8ed8120fe951d0b694736a47c1381b29a8` |

业务包本机位置：`D:\aifx\lottery-observer-github\outputs\tenancy-release-v101\outputs\period-observer-tenancy-v1.0.3.tar.gz`。APK本机位置：`D:\aifx\lottery-observer-github\outputs\android-release\PeriodObserver-1.2.0.apk`。真机验收与正式发布只使用原签名包，CI的未签名APK不能代替。

所有服务器段在本人root SSH的**交互Bash**逐段执行，不把整个文档一次粘贴执行，不使用set -x。遇到输入口令/确认文本就由负责人接管TTY。每一检查点不符先停报；20:00尚未验收完成按第7节，20:30前恢复正常业务。

**本次待确认执行日期：2026-12-17（周四）14:00，北京时间。这里只交付上线准备，不代表已获正式开工确认。** 发布分支仍为`release/tenancy-v1.0.0`，新固定标签为`tenancy-v1.0.3`，已合入生产热修复78c1004/f7eadd1、杀肖统计11477d5/3cbe1fc及头部N栏a8436f6/f8e67a4。原`tenancy-v1.0.0`不移动。当天须重新从最新生产库取得一致性副本并预检；12月13日准备报告不能替代当天预检。

执行前负责人须确认本清单、Android 1.1.0→1.2.0真机覆盖安装/登录/导出/退出/更新全部通过，并取得至少一次**timer触发的正式自动续期**证据。12月12日的手动force-renewal及dry-run均不计入该门禁。缺项保持旧版运行，不开始维护。

正式操作由负责人在线协同，先收到绑定本版本及计划的“同意部署”，到窗口开始时再确认开始执行。迁移加密口令、enable-tenancy现有admin密码及主机/数据库/origin确认内容，均由负责人本人在服务器TTY输入；代理到这些关口停止，不接收聊天口令、不代填、不把真实口令写参数/文件。副本演练里的临时身份和随机口令不是生产凭证。

维护及回滚须20:30前完成，预留回滚时间，20:00仍未核验完成就进入第7节；不在21:30前后维护。回滚阶段不受下面的“继续升级”时间守卫阻挡。21:35截止和21:38开奖的当晚观察仅做只读核对，不能提前宣称实际执行成功。

```sh
# 仅正式窗口开始及每个继续升级阶段前调用；现在不要执行维护命令。
b_check_window() {
  python3 - <<'PY'
import datetime
now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
if now.strftime('%Y-%m-%d')!='2026-12-17' or not ('14:00'<=now.strftime('%H:%M')<'20:00'):
 raise SystemExit('STOP: 不在已确认的升级时段；已迁移时按第7节准备回滚')
print('WINDOW_B_TIME_OK',now.isoformat())
PY
}
```

**本文件不是窗口A命令清单。** 进入前必须取得窗口A两份验收：①timer触发的正式证书续期至少成功一次，指纹变化、Nginx加载回执与日志相符；②负责人确认Android真机登录/导出/覆盖安装/在线更新通过。dry-run、未到期检查退出0都不算正式续期。负责人确认本计划并明确回复“同意部署”后，到已约定窗口才执行；本轮不迁移、不写生产就绪标记，仅完成获准的独立副本演练。口令只在交互终端输入，不开启set -x。

## 冻结与部署批准（所有生产操作前）

北京时间2026-12-15（周二）20:00冻结代码；之后仅修bug。任何修复必须说明故障、最小范围、回归验证，用新标签与新摘要，不移动已验证标签。新增功能改到本次窗口之外另行计划。

所有生产部署，包括热修复和新功能，都先发送具体计划（版本/摘要、范围、步骤、验证、失败回退、维护时间），等待用户明确回复“同意部署”。旧授权、清单确认或单独“开始B”不能替代本次批准。本次准备不等于批准；没有批准不运行下面的生产写入命令。批准的计划应明确包含失败按第7节回滚，触发后按计划立即恢复旧代码/旧库，避免停机期间再等临时授权。

## 0. 维护窗口前准备

1. 固定发布分支`release/tenancy-v1.0.0`和标签`tenancy-v1.0.3`，只从该标签构建；标签后的修复另行审阅，用新标签，不移动原标签。不要在停机期间npm安装或编译。
2. 窗口A已完成IP HTTPS、每6小时续期、每日检查及独立机器人告警。监控固定在`/opt/period-observer-cert-monitor`，不跟随current、不重装，也不把CERT_ALERT_WEBHOOK搬进应用环境/备份。Android必须先取得真机验收；推广公共APK清单需负责人确认，窗口A的定向测试不代表全站发布。
3. 服务器本机root终端执行；`systemctl show`确认真实EnvironmentFile和WorkingDirectory，仅读DATA_DIR，不显示整份含令牌的环境文件。

```sh
set -euo pipefail
umask 077
b_check_window
NODE_BIN=/opt/period-observer-node/current/bin/node
CURRENT=/opt/period-observer/current
NGINX_SITE=/etc/nginx/conf.d/period-observer.conf
OLD_RELEASE=$(readlink -f "$CURRENT")
RELEASE_TAG=tenancy-v1.0.3
RELEASE_COMMIT=__APPROVED_COMMIT__
ARTIFACT_SHA256=__APPROVED_ARTIFACT_SHA256__
TARGET_RELEASE=/opt/period-observer/releases/$RELEASE_TAG
DATA_DIR=/var/lib/period-observer
BACKUP_DIR=/var/backups/period-observer/tenancy-$(date -u +%Y%m%dT%H%M%SZ)
B_STATE_DIR=/root/private/window-b-tenancy-v1.0.3
test ! -e "$B_STATE_DIR/env.sh"
test "$OLD_RELEASE" != "$TARGET_RELEASE"
test -f "$DATA_DIR/observer.sqlite"
test -d "$OLD_RELEASE"
APP_USER=$(systemctl show period-observer.service -p User --value)
APP_USER=${APP_USER:-root}
APP_GROUP=$(systemctl show period-observer.service -p Group --value)
APP_GROUP=${APP_GROUP:-$(id -gn "$APP_USER")}
systemctl show period-observer -p EnvironmentFiles -p WorkingDirectory -p User -p Group
"$NODE_BIN" --version
install -d -m 700 "$BACKUP_DIR" "$B_STATE_DIR"
for name in NODE_BIN CURRENT NGINX_SITE OLD_RELEASE RELEASE_TAG RELEASE_COMMIT ARTIFACT_SHA256 TARGET_RELEASE DATA_DIR BACKUP_DIR B_STATE_DIR APP_USER APP_GROUP; do
  printf '%s=%q\n' "$name" "${!name}" >> "$B_STATE_DIR/env.sh"
done
declare -f b_check_window >> "$B_STATE_DIR/env.sh"
chmod 600 "$B_STATE_DIR/env.sh"
df -h "$DATA_DIR" "$BACKUP_DIR"
```

检查点：本人确认有效EnvironmentFile的DATA_DIR一致（只读取对应路径，不展示整份含令牌文件）；Node24，OLD_RELEASE为真实当前旧版。2倍逻辑库+64MiB为最低迁移备份余量，另留WAL/增长；全库恢复预留6倍。APP_USER/APP_GROUP此时已保存，迁移后提前失败也可回滚。任一不符停止，不猜路径。

**SSH断线重连：不要重跑上面的初始化，不重新生成BACKUP_DIR、不覆盖旧环境备份。** 本人进入交互Bash：

```sh
set -euo pipefail
umask 077
test -O /root/private/window-b-tenancy-v1.0.3/env.sh
test "$(stat -c %a /root/private/window-b-tenancy-v1.0.3/env.sh)" = 600
. /root/private/window-b-tenancy-v1.0.3/env.sh
printf 'B_STATE %s %s %s\n' "$BACKUP_DIR" "$OLD_RELEASE" "$RELEASE_TAG"
# 先核对current、维护标记、服务和migration.json，确定上次停在哪；未查明前不重跑迁移。
```

本次直接使用已测试的固定业务包，停机期间不安装依赖/重新构建。门禁通过且获准开始后，先新建0700的`/root/private/window-b`，使用既有SSH方式将上述业务包和原签名APK传到该目录；不传签名私钥。核验摘要后才展开到**全新目录**，不切current：

```sh
b_check_window
ARTIFACT_INPUT=/root/private/window-b/period-observer-tenancy-v1.0.3.tar.gz
test -f "$ARTIFACT_INPUT"
printf '%s  %s\n' "$ARTIFACT_SHA256" "$ARTIFACT_INPUT" | sha256sum -c -
test ! -e "$TARGET_RELEASE"
install -d -m 755 "$TARGET_RELEASE"
tar --no-same-owner -xzf "$ARTIFACT_INPUT" -C "$TARGET_RELEASE"
test -f "$TARGET_RELEASE/server.js"
test "$(cat "$TARGET_RELEASE/RELEASE_TAG")" = "$RELEASE_TAG"
test "$(cat "$TARGET_RELEASE/RELEASE_COMMIT")" = "$RELEASE_COMMIT"
```

如必须重新构建，需从固定标签在隔离构建机重新运行全部受影响验证，生成新摘要交负责人核对；不能沿用本次已测试制品的摘要。TARGET_RELEASE已存在则停下核验，不覆盖，不盲删。

## 1. 在线一致性副本与只读预检

```sh
"$NODE_BIN" -e 'const{DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1],{readOnly:true});d.prepare("VACUUM INTO ?").run(process.argv[2]);d.close()' "$DATA_DIR/observer.sqlite" "$BACKUP_DIR/precheck.sqlite"
"$NODE_BIN" "$TARGET_RELEASE/deploy/migrate-linux-tenancy.mjs" --database "$BACKUP_DIR/precheck.sqlite" --promote-user admin --precheck > "$BACKUP_DIR/precheck.json"
```

立即验证报告，不只看退出码：

```sh
python3 - "$BACKUP_DIR/precheck.json" <<'PY'
import json,sys
r=json.load(open(sys.argv[1]))
assert r['readyForMigration'] is True and not r['errors']
print('PRECHECK_READY',r['databaseBytes'],r['counts']['sources'],r['counts']['predictions'])
PY
```

检查点：退出码0且readyForMigration=true。退出码2是发现问题，不修改数据凑通过；联系负责人确认。只读预检不会替代升级快照。副本演练的命令见`deploy/rehearse-tenancy.mjs`，仅允许新建`/root/private/stage6-<32位hex>`目录，不能传生产路径。部署前用最新生产副本再演练，数据量增长时重新测维护时间。

失败回滚：此步不改生产，无需切换或重启。确认副本路径后清理副本，保留脱敏报告。

## 1.1 正式窗口内先发布公共APK清单，再关闭HTTP业务

此步骤现在不执行。先确认上面的自动续期/真机/清单门禁，再核验本地原签名1.2.0 APK并上传到下面的服务器私有路径。**必须在第2节维护和第5节关闭HTTP业务之前完成**，让旧1.1.0 APK仍能通过HTTP清单和下载地址升级；安装需要手机用户确认，不把清单发布当作所有手机均已升级。

```sh
b_check_window
APK_INPUT=/root/private/window-b/PeriodObserver-1.2.0.apk
APK_SHA256=c72f963e85dbaf2d871d477b261dcd8ed8120fe951d0b694736a47c1381b29a8
test -f "$APK_INPUT"
printf '%s  %s\n' "$APK_SHA256" "$APK_INPUT" | sha256sum -c -
cp -p /var/www/period-observer-app/latest.json "$BACKUP_DIR/latest.before.json"
# 只用核验过的原签名包，不上传签名私钥。当前A4已有下载location；发布器不得改站点。
sha256sum "$NGINX_SITE" > "$BACKUP_DIR/nginx.before-apk.sha256"
bash "$TARGET_RELEASE/deploy/publish-android-apk.sh" "$APK_INPUT" "$APK_SHA256" 1.2.0 3
sha256sum -c "$BACKUP_DIR/nginx.before-apk.sha256"
python3 - "$APK_SHA256" <<'PY'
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
touch "$BACKUP_DIR/public-apk-verified"
```

检查点：HTTP和HTTPS清单均直接200、版本1.2.0/code3、包名与摘要一致，两种协议下载的APK均与原签名包逐字一致，Nginx摘要未变。任何失败停止，不开始维护。不要关闭证书验证，也不要为消除报错把用户的旧签名替换掉。

## 2. 进入维护并停止写入

通知用户暂停操作，确认没有手动采集、重算、推送在执行。HTTPS最终配置需包含维护标记判断。

```sh
b_check_window
test -f "$BACKUP_DIR/public-apk-verified"
touch /run/period-observer-maintenance
cp -p "$NGINX_SITE" "$BACKUP_DIR/window-a.nginx.conf"
# 当前A模板尚不读取维护标记：仅业务路径维护，暂不关闭HTTP业务配置
python3 - "$NGINX_SITE" "$BACKUP_DIR/nginx.maintenance.conf" <<'PY'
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
install -m 644 "$BACKUP_DIR/nginx.maintenance.conf" "$NGINX_SITE"
if ! nginx -t; then
  cp -p "$BACKUP_DIR/window-a.nginx.conf" "$NGINX_SITE"
  rm -f /run/period-observer-maintenance
  nginx -t && systemctl reload nginx
  exit 1
fi
systemctl reload nginx
systemctl stop period-observer-tick.timer
```

轮询`systemctl show period-observer-tick.service -p ActiveState --value`，直到既不是active、activating，也不是deactivating；不能仅凭oneshot没有active就判断结束。再等待最后的HTTP原子同步完成，检查近期tick日志和任务租约。若仍有任务，延后维护，不强杀正在写入的任务。

```sh
systemctl show period-observer-tick.service -p ActiveState
journalctl -u period-observer-tick.service -n 20 --no-pager
systemctl stop period-observer.service
systemctl is-active period-observer.service || true
```

检查点：应用已停止，计时器停止，无其他进程持有写连接。不能在服务仍运行时对生产执行升级工具。

失败回滚：尚未迁移时，保持旧current，启动原应用和timer，移除维护标记；若任务仍在执行则继续等待，不开启迁移。

## 3. 备份环境与执行迁移

```sh
b_check_window
cp -p /etc/period-observer.env "$BACKUP_DIR/environment.before"
chmod 600 "$BACKUP_DIR/environment.before"
printf '%s\n' "$OLD_RELEASE" > "$BACKUP_DIR/release.before"
"$NODE_BIN" "$TARGET_RELEASE/deploy/migrate-linux-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --backup-directory "$BACKUP_DIR" --promote-user admin --confirm-upgrade > "$BACKUP_DIR/migration.json"
```

口令由工具在TTY交互输入两次，至少12字符；重定向仅保存JSON报告，不会保存口令。环境备份是独立的服务器私有恢复材料，**不属于产品全库归档**，不能分享或放Git。主密钥如存在仍按既有密钥保管流程单独备份。

迁移工具在事务内逐表检查源数据与迁移后哈希及原账号字段，任何不等自动回滚。本人完成TTY口令输入并返回0后，保存实际快照路径供回滚；不要手工猜UUID：

```sh
SNAPSHOT_ARCHIVE=$(python3 - "$BACKUP_DIR/migration.json" "$BACKUP_DIR" <<'PY'
import json,pathlib,sys
r=json.load(open(sys.argv[1]));p=pathlib.Path(r['backupPath']).resolve()
assert r['dryRun'] is False and r['sessionsRevoked'] is True
assert len(r['hashVerification'])==10
assert p.parent==pathlib.Path(sys.argv[2]).resolve() and p.is_file() and p.suffix=='.obsenc'
print(p)
PY
)
printf 'SNAPSHOT_ARCHIVE=%q\n' "$SNAPSHOT_ARCHIVE" >> "$B_STATE_DIR/env.sh"
```

检查点：退出码0，10张业务表及原账号字段哈希匹配，materializedDefaults仅包含原先缺失键，sessionsRevoked=true。当前只应用Linux0009/0010，不改已应用迁移，不执行D1升级。记录报告中的pre-tenancy-*.obsenc路径，并把口令交由负责人安全保管。

失败回滚：工具事务失败应回到旧结构。先检查结构，不启动新程序猜测；若已回滚旧结构，恢复旧环境和旧应用。若结构损坏或升级已提交但后续检查失败，执行第7节解密快照恢复，不用旧程序直接打开升级库。

## 4. 环境、权限、代码和就绪确认

用sudoedit修改真实EnvironmentFile，保留所有原有秘密，仅配置HOST=127.0.0.1、PORT=3000、TENANCY_PUBLIC_ORIGIN=https://8.134.37.202、TENANCY_TRUST_PROXY=1、TENANCY_BACKEND_ENABLED=1。不得先开放HTTP租户登录。

**切换current前**必须读取两个单元及所有drop-in，并检查有效参数（已按第2节停服务并等待原子任务结束）：

```sh
b_check_window
systemctl cat period-observer.service period-observer-tick.service
systemctl cat period-observer.service period-observer-tick.service > "$BACKUP_DIR/units.before.txt"
systemctl show period-observer.service period-observer-tick.service -p ExecStart -p WorkingDirectory
```

两个ExecStart的脚本必须分别为`/opt/period-observer/current/server.js`和`/opt/period-observer/current/tick.mjs`；Node为`/opt/period-observer-node/current/bin/node`，WorkingDirectory都为`/opt/period-observer/current`。不能指向平铺旧目录或具体旧release。完整单元输出仅保存在服务器私有目录，不分享可能含Environment的内容。

仅在不符合时添加以下最小drop-in；保留原User、EnvironmentFile及权限加固，不替换整份单元：

```sh
for unit in period-observer period-observer-tick; do
  override="/etc/systemd/system/$unit.service.d/90-tenancy-release-path.conf"
  if test -f "$override"; then cp -p "$override" "$BACKUP_DIR/$unit.override.before"; else touch "$BACKUP_DIR/$unit.override.absent"; fi
  install -d -m 755 "/etc/systemd/system/$unit.service.d"
done
cat > /etc/systemd/system/period-observer.service.d/90-tenancy-release-path.conf <<'UNIT'
[Service]
WorkingDirectory=/opt/period-observer/current
ExecStart=
ExecStart=/opt/period-observer-node/current/bin/node /opt/period-observer/current/server.js
UNIT
cat > /etc/systemd/system/period-observer-tick.service.d/90-tenancy-release-path.conf <<'UNIT'
[Service]
WorkingDirectory=/opt/period-observer/current
ExecStart=
ExecStart=/opt/period-observer-node/current/bin/node /opt/period-observer/current/tick.mjs
UNIT
systemctl daemon-reload
systemctl cat period-observer.service period-observer-tick.service
systemctl show period-observer.service period-observer-tick.service -p ExecStart -p WorkingDirectory
```

daemon-reload不会启动服务。若更晚drop-in仍覆盖路径则停止人工核对，不删除不明配置。

```sh
sudoedit /etc/period-observer.env
APP_USER=$(systemctl show period-observer.service -p User --value)
APP_USER=${APP_USER:-root}
APP_GROUP=$(systemctl show period-observer.service -p Group --value)
APP_GROUP=${APP_GROUP:-$(id -gn "$APP_USER")}
chown "$APP_USER:$APP_GROUP" "$DATA_DIR/observer.sqlite"
chmod 600 "$DATA_DIR/observer.sqlite"
ln -s "$TARGET_RELEASE" /opt/period-observer/current.tenancy-new
mv -Tf /opt/period-observer/current.tenancy-new "$CURRENT"
```

**切换current后再次核对：**

```sh
systemctl cat period-observer.service period-observer-tick.service
systemctl show period-observer.service period-observer-tick.service -p ExecStart -p WorkingDirectory
readlink -f /opt/period-observer/current
```

检查点：两个有效ExecStart仍指向current下的server.js/tick.mjs，新软链接指向标签构建目录，原release保留。不要递归chown整个磁盘或删除旧release。即使设置了环境变量，缺少就绪标记仍应503。

先预览再启用，两个命令都需输入现有超级管理员admin的密码，并逐字输入工具显示的主机名、数据库绝对路径、HTTPS origin、六阶段验收确认内容：

```sh
"$NODE_BIN" "$TARGET_RELEASE/deploy/enable-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --environment-file /etc/period-observer.env --accept-stages 1,2,3,4,5,6 --dry-run
"$NODE_BIN" "$TARGET_RELEASE/deploy/enable-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --environment-file /etc/period-observer.env --accept-stages 1,2,3,4,5,6
```

只接受Linux本机root交互终端和本地数据库；拒绝管道、网络文件系统、无效/停用/租户管理员身份、密码错误和确认不匹配。dry-run不改库；正式执行写平台审计。没有API能设置此标记。SSH登录后的服务器TTY可用，不能从浏览器调用此命令；不要为了自动化把密码塞入参数或环境。

失败回滚：就绪确认失败保持503，检查HTTPS/身份/确认内容，不跳过认证。需要恢复业务时执行第7节。

## 5. 启动应用并验证，暂不启动timer

```sh
b_check_window
systemctl start period-observer.service
systemctl is-active period-observer.service
ss -ltnp | grep ':3000'
```

检查点：仅127.0.0.1:3000监听。按HTTPS文档执行后端直连HTTP、错proto、错host负向检查，均403；使用正确的HTTPS代理身份验证登录（不要把有效Cookie写入共享日志）。维护标记尚在，公网仍503；可在仅本机临时测试代理中核验，不向公网开放测试端口。

离线就绪已写入、应用已启动并通过本机隔离验证后，才把A配置替换成B模板关闭HTTP业务代理。保留原http作用域map前缀；确认公共APK清单/下载已按负责人批准准备，不能把定向测试误当作已全站发布：

```sh
python3 - "$NGINX_SITE" "$TARGET_RELEASE/deploy/tenancy-https.conf.example" "$BACKUP_DIR/nginx.window-b.conf" <<'PY'
import pathlib,sys
old=pathlib.Path(sys.argv[1]).read_text(); first=old.index('server {')
pathlib.Path(sys.argv[3]).write_text(old[:first]+pathlib.Path(sys.argv[2]).read_text())
PY
install -m 644 "$BACKUP_DIR/nginx.window-b.conf" "$NGINX_SITE"
nginx -t
systemctl reload nginx
```

检查点：80不再代理业务和登录，只保留ACME及旧APK更新下载，其他跳HTTPS；443仍因维护标记503。随后移除维护标记，用真实HTTPS登录核对默认租户来源/资料/目录/开奖/自建/组合/账本数量、首次原文、最新期数及权限。现有admin成为平台身份，其余用户仍属默认租户，密码不变。**所有旧会话包括Android重新登录。** 不创建预设密码账号。

```sh
rm -f /run/period-observer-maintenance
```

失败回滚：重新touch维护标记，停止应用；执行第7节。没有核验前不启动调度，不手工发送企业微信测试消息。

## 6. 恢复调度与全库恢复专用操作

普通0010升级保留原enabled和计划，**不要**执行全库恢复清单命令；它会拒绝没有清单的数据库。核验后：

```sh
b_check_window
TICK_CHECK_FROM=$(date -u '+%Y-%m-%d %H:%M:%S UTC')
TICK_CHECK_EPOCH=$(date +%s)
systemctl start period-observer-tick.timer
systemctl list-timers period-observer-tick.timer
# 观察完整2分钟，不手动额外触发tick
for round in 1 2 3 4; do
  sleep 30
  systemctl show period-observer-tick.service -p ActiveState -p Result -p ExecMainStatus
  journalctl -u period-observer-tick.service --since "$TICK_CHECK_FROM" --no-pager
done
journalctl -u period-observer-tick.service --since "$TICK_CHECK_FROM" --no-pager > "$BACKUP_DIR/tick-first-two-minutes.log"
if grep -E '(^|[^0-9])(403|503)([^0-9]|$)|Local scheduled request failed|Failed with result' "$BACKUP_DIR/tick-first-two-minutes.log"; then
  echo 'STOP: investigate tick authorization/readiness or scheduling failure'
  systemctl stop period-observer-tick.timer
  exit 1
fi
```

日志可能只有通用Local scheduled request failed，还必须确认Result=success、ExecMainStatus=0；不能只搜不到403/503就通过。再只读检查默认租户状态，不触发额外业务：

```sh
"$NODE_BIN" --input-type=module - "$DATA_DIR/observer.sqlite" "$TICK_CHECK_EPOCH" <<'NODE'
import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(process.argv[2],{readOnly:true});
try {
 const since=Number(process.argv[3])*1000;
 const rows=db.prepare("SELECT key,value FROM settings WHERE tenant_id='default' AND key IN ('tenantTickState','tenantTickState:deadline','tenantTickState:critical','tenantTickState:normal')").all();
 const states=rows.map(r=>{const v=JSON.parse(r.value);return {key:r.key,status:v.status,lastRun:v.lastRun,finishedAt:v.finishedAt,fresh:Date.parse(v.lastRun)>=since};});
 console.log(JSON.stringify(states,null,2));
 if(!['deadline','critical','normal'].every(p=>states.some(s=>s.key==='tenantTickState:'+p&&s.fresh&&['success','partial','yielded'].includes(s.status))))process.exitCode=2;
} finally {db.close();}
NODE
```

新调度实际写tenantTickState:deadline/critical/normal，旧无后缀键可能不更新。三项lastRun须晚于启用timer；partial表示业务失败，须核对原因。未更新、门禁错误或进程失败时先停timer并保留日志，核对令牌、HTTPS、就绪和release，必要时按第7节回滚；不能直接强杀未结束的开奖原子任务。

如果走的是阶段5“全库导入独立新库”的灾备流程，先停应用和timer、验证新文件、安装到DATA_DIR、按前文就绪/HTTPS步骤验证；全库恢复默认仍暂停。随后才使用以下专用命令。

```sh
"$NODE_BIN" "$TARGET_RELEASE/deploy/restore-automation.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --all-tenants --dry-run
# 或只选择一个租户：--tenant <实际租户UUID>，不能与--all-tenants同时使用
"$NODE_BIN" "$TARGET_RELEASE/deploy/restore-automation.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --all-tenants
```

预览完整逐来源enabled/next_run和逐计划enabled路径，不截断；口令和WebHook不输出。需要输入超级管理员密码及绑定主机/数据库/清单摘要/目标的确认文本。每租户独立事务，成功后写审计并标已恢复；重复运行跳过已完成租户。配置若在恢复后被改过，会拒绝覆盖，不提供强制跳过开关。清单保存原始JSON文本，防止格式或其他配置被改写；该表含私有配置，只允许本机工具读取，按数据库同等保密保护。

此命令不会启用停用租户本身，也不会启动timer。next_run按原值恢复，过去的时间可能导致追赶采集或推送，先预览再确认。单租户导入永远没有此清单，全部暂停且不可执行该命令。

恢复完成核对后才启动timer。若个别租户冲突，保留已完成租户状态和审计，其余保持暂停，先人工核对，不修改其他租户凑成功。

## 7. 回滚

回滚会丢失加密快照之后新增/更正的数据。若已经恢复外部写入，先取得当前失败库的加密备份并保留，以便后续人工恢复增量；不能用旧库覆盖后声称数据无损。

进入维护，停timer并等待巡检结束，再停应用。回滚不调用b_check_window；需在20:30前完成。重连先按第0节加载原env.sh。若迁移中断导致SNAPSHOT_ARCHIVE尚未写入env.sh，先本人核对该BACKUP_DIR内的实际归档与迁移日志、结构；不得任意选其他轮次归档或重跑迁移。尚未迁移时只恢复旧配置/服务；确认旧结构后无需解密覆盖。

解密到**新私有文件**，不能覆盖当前库：

```sh
touch /run/period-observer-maintenance
systemctl stop period-observer-tick.timer
# 按第2节等待正在执行的任务完全结束，再执行：
systemctl stop period-observer.service
test -n "${SNAPSHOT_ARCHIVE:-}"
test -f "$SNAPSHOT_ARCHIVE"
"$NODE_BIN" "$TARGET_RELEASE/deploy/restore-legacy-snapshot.mjs" --archive "$SNAPSHOT_ARCHIVE" --output "$BACKUP_DIR/rollback-verified.sqlite" --promote-user admin --report "$BACKUP_DIR/rollback-verification.json"
```

交互输入快照口令并确认主机与新文件。工具验证GCM、旧库结构/关联、逐表哈希清单，清空会话/限流后输出结果；错误口令、篡改、截断、非旧库和已有输出文件都拒绝。将hashVerification与迁移报告迁移前数据核对；只恢复通过验证的文件。

```sh
FAILED_DIR="$BACKUP_DIR/failed-upgrade"
install -d -m 700 "$FAILED_DIR"
mv "$DATA_DIR/observer.sqlite" "$FAILED_DIR/observer.sqlite"
for suffix in -wal -shm -journal; do
  if test -f "$DATA_DIR/observer.sqlite$suffix"; then mv "$DATA_DIR/observer.sqlite$suffix" "$FAILED_DIR/observer.sqlite$suffix"; fi
done
install -m 600 -o "$APP_USER" -g "$APP_GROUP" "$BACKUP_DIR/rollback-verified.sqlite" "$DATA_DIR/observer.sqlite"
cp -p "$BACKUP_DIR/environment.before" /etc/period-observer.env
# 仅恢复本轮记录的路径drop-in；其他单元和drop-in不动
for unit in period-observer period-observer-tick; do
  override="/etc/systemd/system/$unit.service.d/90-tenancy-release-path.conf"
  if test -f "$BACKUP_DIR/$unit.override.before"; then cp -p "$BACKUP_DIR/$unit.override.before" "$override";
  elif test -f "$BACKUP_DIR/$unit.override.absent"; then rm -f "$override"; fi
done
systemctl daemon-reload
ln -s "$OLD_RELEASE" /opt/period-observer/current.rollback-new
mv -Tf /opt/period-observer/current.rollback-new "$CURRENT"
systemctl start period-observer.service
cp -p "$BACKUP_DIR/window-a.nginx.conf" "$NGINX_SITE"
nginx -t && systemctl reload nginx
```

检查点：旧代码+旧库成对恢复，HTTPS仍保留，不降低为HTTP；旧会话为0。登录、数量、原文和开奖核对通过后移除维护标记并启动timer。失败库及其WAL一起保留，不能与恢复库混用。任何校验失败保持维护状态，不强制启动。

## 8. 七天观察与维护窗口

每天检查：

- `journalctl -u period-observer.service`：503门禁异常、401/403、SQLITE_BUSY/外键错误、worker异常；不把Cookie/请求体/带参URL复制到报告。
- `journalctl -u period-observer-tick.service` 和timer：是否持续每分钟运行；租户轮转、超时退让、失败重试和延期是否合理。
- 平台审计：离线就绪/恢复动作、切换及写入确认、拒绝的跨租户请求、用户状态变化。
- 业务：21:30/21:35截止、配置的21:38或21:40开奖、21:45自建、21:50模拟；推送去重和失败重试；缺失资料不进入正确率分母。
- 默认租户历史资料数量/首次原文、账本余额、最新错误/正确期号；新租户仍不包含其他租户数据。
- WebHook、提醒和采集计划状态，尤其灾备全库恢复后哪些租户已明确恢复；只用真实业务计划，不发送“测试”群消息。
- IP短期证书剩余天数：每天运行`"$NODE_BIN" /opt/period-observer-cert-monitor/deploy/check-ip-certificate.mjs`，不少于3天；检查每日独立机器人告警和每6小时续期timer/日志。少于3天立即处理，不等观察结束；80挑战路由一直保留。CERT_ALERT_WEBHOOK始终只在独立服务器环境文件，不进入业务备份/API/审计。
- 磁盘、WAL、备份。七天内保留旧release、迁移前加密快照和失败库；不要自动清理原文/版本/快照。

可选jobs复合索引与运行日志保留期限，放在7天观察期结束后作为独立迁移提案另行审阅。本标签不包含这些迁移，不自动删除运行日志或原文/历史证据。

以下为原版阶段6历史性能快照，不算本次结果；最新40,927,232字节副本以本次新标签验收报告和JSON为准。原版41MB实测：VACUUM 0.272秒，初始哈希2.022秒，迁移+加密快照5.185秒，新应用启动0.714秒，隔离HTTPS0.565秒，新巡检41.078秒，回滚解密核对3.933秒。旧程序7批合计6.107秒与新程序1轮均成功72、失败51、剩余0；两边186次外部访问全部模拟503，51个失败是测试情景，不是生产故障。新请求限频造成额外等待，仍在两分钟验收范围内。

建议在制品、IP证书、续期/告警和副本预检都提前完成的前提下预留 **10–15分钟维护窗口**，包含人工登录/权限/资料核对和回滚余量；这是本次数据规模的估算，不把模拟网络耗时当作实际外站响应保证。上线当天数据量或版本变化后重新演练。每阶段实测详见阶段6交付与生产副本JSON报告。


## 9. 当日21:35 / 21:38只读业务验收与最终报告

迁移及必要回滚必须20:30前完成。先报告技术验收与2分钟tick结果为“已完成、晚间业务观察待验收”；不能在14点拿模拟演练冒充当天21:35/21:38实际执行。

本人确认服务器计划确为21:35截止、21:38开奖同步后，当晚仅只读观察：默认租户deadline/critical/normal状态持续刷新；当期collection_periods按配置截止落定；开奖job成功且draws最新期及6个平码/特码/生肖完整，复核及自建/组合/账本按各自计划更新。只报告实际成功和真实业务等待/失败原因，不为了凑通过修改资料或补发群测试。

```sh
# 当天21:40后只读取该时间段日志；不要手工触发tick/crawl/push。
journalctl -u period-observer-tick.service --since '2026-12-17 21:30:00 Asia/Shanghai' --until '2026-12-17 21:41:00 Asia/Shanghai' --no-pager
```

配合HTTPS页面只读核对当期期号、开奖结果、截止记录和实际计划；分享报告时去掉秘密/会话/带参URL。21:30前后不执行维护、迁移、重启或未经确认的回滚；晚间若发现问题保留证据立即报告并商定非高峰处理。两项实际验收完成后才发窗口B最终业务报告。
