# 两个维护窗口：先验证旧版HTTPS，再升级多租户

**待负责人分别确认后才执行。本轮仅改代码/文档和隔离测试，不登录生产服务器。** 已审阅发布基线仍是`tenancy-v1.0.0 / 9a72635`，不移动标签；本次证书监控补充单独提交、单独制品，不作为新业务版本部署。

## 窗口A：旧版保持运行

逐条命令、每步检查点和唯一回滚命令见 **[TENANCY-WINDOW-A.md](TENANCY-WINDOW-A.md)**。

- 安装snap Certbot≥5.4，HTTP业务保留并新增ACME路径，先试申请再正式签发IP shortlived证书。
- 443反代现有旧版应用；不切current、不停止/重启应用或业务tick、不执行数据库升级/维护，不写就绪标记，不改业务环境文件。
- HTTPS会话在Nginx层补Secure/HttpOnly/SameSite=Strict；HTTP入口继续服务。两种协议不保证自动共享会话。
- 每6小时续期、每日证书检查。独立监控安装在`/opt/period-observer-cert-monitor`，不依赖应用current。CERT_ALERT_WEBHOOK仅在0600的`/etc/period-observer-cert-alert.env`，不进数据库/API/日志/审计，也不使用租户机器人。
- 证书不足3天、文件缺失、续期或重载失败时真实通知独立企业微信机器人；保留wall/journal。同一问题北京时间每天最多2次尝试，失败也计数，配额仅为服务器私有文件。测试全部模拟，不主动发送真实测试消息。
- Android1.2.0先真机验收。在线更新按测试手机公网IP定向，不改公共latest.json，不对其他用户发布。
- **窗口A回滚：恢复备份的Nginx站点→nginx -t→reload。** 不碰应用和数据库；无需卸载Certbot或独立监控。
- A0将全部跨段变量与恢复函数保存在0600的env.sh；断线source恢复，检查失败仅STOP/return。每次替换站点先diff并经负责人确认。A7结束/失败使用restore_a4回正常HTTPS；仅整体撤回HTTPS使用rollback_a。snap续期timer保留备用。A5须终端确认后向独立机器人测试一次，不占自动告警限额。

本机隔离验证已用实际旧版4a16642、真实Nginx和明确CA信任的测试TLS验证登录、Cookie、/m、下载、退出、HTTP保留。它证明方案与旧代码兼容，不替代未来生产证书及真机验收。

## 窗口B：满足门禁后另行批准

命令和升级/回滚步骤见 **[TENANCY-WINDOW-B.md](TENANCY-WINDOW-B.md)**，不能在窗口A顺手执行。

进入条件缺一不可：

1. 至少一次由timer触发的正式自动续期成功：证书指纹相对首次签发变化，成功加载回执对应新指纹，journal和timer时间吻合。仅退出0但未到期或dry-run成功不算。
2. 负责人确认Android真机登录、导出、同签名覆盖安装及定向在线更新验收通过。
3. 重新确认窗口B时间、最新副本预检和备份；正式域名不是前提，origin固定`https://8.134.37.202`。

窗口B才从固定标签构建并部署业务版本，迁移、清空旧会话、离线写就绪标记。完成HTTPS核验后，切B模板关闭HTTP业务代理，仅保留ACME及旧APK更新下载，其他跳HTTPS。升级前后核对web/tick有效ExecStart均指向current；启用业务timer后观察2分钟并只读核对默认租户分阶段tick状态。

窗口B失败按B手册成对恢复旧代码/加密快照，并恢复窗口A的Nginx配置。独立证书监控和私有告警环境不随业务回滚。7天多租户观察期从窗口B上线后起算；jobs索引/运行日志保留策略等可选项在观察结束后另做独立迁移审阅，不在任一窗口自动执行。
