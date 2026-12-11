# Linux多租户上线与回滚手册

**这是未来维护窗口的操作步骤，本轮没有在生产执行迁移、部署、服务停止/重启、Nginx重载或就绪标记。阶段6交付仍须审阅。** 所有口令在交互终端输入，不放在命令行、环境变量、日志、工单或文件。不要开启`set -x`。生产源代码/数据库不能用于直接跑测试。

## 0. 维护窗口前准备

1. 审阅全部六阶段；选定已验收提交，提前构建Linux运行包、上传至新的release目录。不要在停机期间npm安装或编译。
2. 按[TENANCY-HTTPS.md](TENANCY-HTTPS.md)准备正式域名、有效证书、Nginx配置与续期；提前准备同签名HTTPS新版Android安装包。
3. 服务器本机root终端执行；`systemctl show`确认真实EnvironmentFile和WorkingDirectory，仅读DATA_DIR，不显示整份含令牌的环境文件。

```sh
set -eu
umask 077
NODE_BIN=/opt/period-observer-node/current/bin/node
SOURCE_DIR=/opt/lottery-observer-source
CURRENT=/opt/period-observer/current
OLD_RELEASE=$(readlink -f "$CURRENT")
TARGET_RELEASE=/opt/period-observer/releases/REPLACE_WITH_APPROVED_RELEASE
DATA_DIR=/var/lib/period-observer
BACKUP_DIR=/var/backups/period-observer/tenancy-$(date -u +%Y%m%dT%H%M%SZ)
systemctl show period-observer -p EnvironmentFiles -p WorkingDirectory -p User -p Group
test -f "$TARGET_RELEASE/server.js"
test -f "$DATA_DIR/observer.sqlite"
"$NODE_BIN" --version
install -d -m 700 "$BACKUP_DIR"
df -h "$DATA_DIR" "$BACKUP_DIR"
```

检查点：替换TARGET_RELEASE，确认它不是旧current；DATA_DIR必须与服务环境一致。记录OLD_RELEASE和实际部署提交。备份目录至少有2倍逻辑库大小+64MiB空闲，另留WAL和日常增长空间；完整恢复按阶段5预留6倍文件大小。路径不一致、空间不足就停止，不猜路径。

## 1. 在线一致性副本与只读预检

```sh
"$NODE_BIN" -e 'const{DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1],{readOnly:true});d.prepare("VACUUM INTO ?").run(process.argv[2]);d.close()' "$DATA_DIR/observer.sqlite" "$BACKUP_DIR/precheck.sqlite"
"$NODE_BIN" "$TARGET_RELEASE/deploy/migrate-linux-tenancy.mjs" --database "$BACKUP_DIR/precheck.sqlite" --promote-user admin --precheck > "$BACKUP_DIR/precheck.json"
```

检查点：退出码0且readyForMigration=true。退出码2是发现问题，不修改数据凑通过；联系负责人确认。只读预检不会替代升级快照。副本演练的命令见`deploy/rehearse-tenancy.mjs`，仅允许新建`/root/private/stage6-<32位hex>`目录，不能传生产路径。部署前用最新生产副本再演练，数据量增长时重新测维护时间。

失败回滚：此步不改生产，无需切换或重启。确认副本路径后清理副本，保留脱敏报告。

## 2. 进入维护并停止写入

通知用户暂停操作，确认没有手动采集、重算、推送在执行。HTTPS最终配置需包含维护标记判断。

```sh
touch /run/period-observer-maintenance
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
cp -p /etc/period-observer.env "$BACKUP_DIR/environment.before"
chmod 600 "$BACKUP_DIR/environment.before"
printf '%s\n' "$OLD_RELEASE" > "$BACKUP_DIR/release.before"
"$NODE_BIN" "$TARGET_RELEASE/deploy/migrate-linux-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --backup-directory "$BACKUP_DIR" --promote-user admin --confirm-upgrade > "$BACKUP_DIR/migration.json"
```

口令由工具在TTY交互输入两次，至少12字符；重定向仅保存JSON报告，不会保存口令。环境备份是独立的服务器私有恢复材料，**不属于产品全库归档**，不能分享或放Git。主密钥如存在仍按既有密钥保管流程单独备份。

检查点：退出码0，10张业务表及原账号字段哈希匹配，materializedDefaults仅包含原先缺失键，sessionsRevoked=true。当前只应用Linux0009/0010，不改已应用迁移，不执行D1升级。记录报告中的pre-tenancy-*.obsenc路径，并把口令交由负责人安全保管。

失败回滚：工具事务失败应回到旧结构。先检查结构，不启动新程序猜测；若已回滚旧结构，恢复旧环境和旧应用。若结构损坏或升级已提交但后续检查失败，执行第7节解密快照恢复，不用旧程序直接打开升级库。

## 4. 环境、权限、代码和就绪确认

用sudoedit修改真实EnvironmentFile，保留所有原有秘密，仅配置HOST=127.0.0.1、PORT=3000、TENANCY_PUBLIC_ORIGIN=https://正式域名、TENANCY_TRUST_PROXY=1、TENANCY_BACKEND_ENABLED=1。不得先开放HTTP租户登录。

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

检查点：新软链接指向已验收目录，原release保留。不要递归chown整个磁盘或删除旧release。即使设置了环境变量，缺少就绪标记仍应503。

先预览再启用，两个命令都需输入现有超级管理员admin的密码，并逐字输入工具显示的主机名、数据库绝对路径、HTTPS origin、六阶段验收确认内容：

```sh
"$NODE_BIN" "$TARGET_RELEASE/deploy/enable-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --environment-file /etc/period-observer.env --accept-stages 1,2,3,4,5,6 --dry-run
"$NODE_BIN" "$TARGET_RELEASE/deploy/enable-tenancy.mjs" --database "$DATA_DIR/observer.sqlite" --super-user admin --environment-file /etc/period-observer.env --accept-stages 1,2,3,4,5,6
```

只接受Linux本机root交互终端和本地数据库；拒绝管道、网络文件系统、无效/停用/租户管理员身份、密码错误和确认不匹配。dry-run不改库；正式执行写平台审计。没有API能设置此标记。SSH登录后的服务器TTY可用，不能从浏览器调用此命令；不要为了自动化把密码塞入参数或环境。

失败回滚：就绪确认失败保持503，检查HTTPS/身份/确认内容，不跳过认证。需要恢复业务时执行第7节。

## 5. 启动应用并验证，暂不启动timer

```sh
systemctl start period-observer.service
systemctl is-active period-observer.service
ss -ltnp | grep ':3000'
```

检查点：仅127.0.0.1:3000监听。按HTTPS文档执行后端直连HTTP、错proto、错host负向检查，均403；使用正确的HTTPS代理身份验证登录（不要把有效Cookie写入共享日志）。维护标记尚在，公网仍503；可在仅本机临时测试代理中核验，不向公网开放测试端口。

确认后移除维护标记，用真实HTTPS登录并检查默认租户：来源/资料/目录/开奖/自建/组合/账本的数量、首次原文、最新期数、权限、平台切换只读提示。现有admin成为平台身份，其他用户仍属默认租户；原密码不变。**所有旧会话包括Android必须重新登录。** 不通过接口创建预设密码账号。

```sh
rm -f /run/period-observer-maintenance
```

失败回滚：重新touch维护标记，停止应用；执行第7节。没有核验前不启动调度，不手工发送企业微信测试消息。

## 6. 恢复调度与全库恢复专用操作

普通0010升级保留原enabled和计划，**不要**执行全库恢复清单命令；它会拒绝没有清单的数据库。核验后：

```sh
systemctl start period-observer-tick.timer
systemctl list-timers period-observer-tick.timer
journalctl -u period-observer-tick.service -n 20 --no-pager
```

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

进入维护，停timer并等待巡检结束，再停应用。解密到**新私有文件**，不能覆盖当前库：

```sh
touch /run/period-observer-maintenance
systemctl stop period-observer-tick.timer
# 按第2节等待正在执行的任务完全结束，再执行：
systemctl stop period-observer.service
"$NODE_BIN" "$TARGET_RELEASE/deploy/restore-legacy-snapshot.mjs" --archive "$BACKUP_DIR/pre-tenancy-REPLACE_WITH_REPORT_ID.obsenc" --output "$BACKUP_DIR/rollback-verified.sqlite" --promote-user admin --report "$BACKUP_DIR/rollback-verification.json"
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
ln -s "$OLD_RELEASE" /opt/period-observer/current.rollback-new
mv -Tf /opt/period-observer/current.rollback-new "$CURRENT"
systemctl start period-observer.service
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
- 磁盘、WAL、备份、证书有效期及续期timer。七天内保留旧release、迁移前加密快照和失败库；不要自动清理原文/版本/快照。

当前生产副本41MB实测：VACUUM 0.272秒，初始哈希2.022秒，迁移+加密快照5.185秒，新应用启动0.714秒，隔离HTTPS0.565秒，新巡检41.078秒，回滚解密核对3.933秒。旧程序7批合计6.107秒与新程序1轮均成功72、失败51、剩余0；两边186次外部访问全部模拟503，51个失败是测试情景，不是生产故障。新请求限频造成额外等待，仍在两分钟验收范围内。

建议在制品、证书、DNS和副本预检都提前完成的前提下预留 **10–15分钟维护窗口**，包含人工登录/权限/资料核对和回滚余量；这是本次数据规模的估算，不把模拟网络耗时当作实际外站响应保证。上线当天数据量或版本变化后重新演练。每阶段实测详见阶段6交付与生产副本JSON报告。
