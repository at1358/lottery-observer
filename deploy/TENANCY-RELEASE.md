# tenancy-v1.0.0 发布基线（未部署）

六阶段代码及三项补正已获审阅。发布分支`release/tenancy-v1.0.0`，固定annotated tag `tenancy-v1.0.0`；运行包只从标签构建。生产仍为旧单租户，没有迁移、部署或就绪写入。IP证书/Android补正随本标签交付；真机未通过不发布APK。

## 完整提交摘要

以生产基线`4a16642`为起点，以下提交全在线性祖先链中，发布分支保留全部原提交，不重复cherry-pick，不丢弃审阅记录：

| 提交 | 内容 |
| --- | --- |
| 73acc07 | 无身份后台服务拒绝 |
| 2ce310c | 阶段1：Linux数据层、迁移、只读GET维护 |
| f314c9d | 阶段1完整流程验收记录 |
| af8c107 | 分批哈希、流式快照、只读预检 |
| bdc7b15 | 默认租户隐式默认值固化 |
| 0535786 | DNS污染候选丢弃及SSRF边界 |
| 56ebb27 | 阶段2：后端权限及统一网络出口 |
| 9cabf39 | 阶段2审阅补正 |
| 8fe403b | 阶段3：逐租户巡检 |
| 180d66d | 调度公平性补正 |
| 2c98a96 | 阶段4：权限界面和租户切换 |
| a7dfa08 | 三处CSV公式注入补正 |
| 46b9c25 | 阶段5：加密备份与隔离导入 |
| b58d434 | 阶段6：离线启用、私有清单和实际副本演练 |

b58d434之后的本轮提交仅包含IP HTTPS校验/证书监控、Android 1.2.0、相应测试与上线文档。远端全部阶段分支、CSV和调度分支已核对，没有未纳入发布分支的开发提交。最后以标签提交和以下检查为准：

```sh
git fetch origin --tags
git rev-parse tenancy-v1.0.0^{commit}
git log --reverse --oneline 4a16642..tenancy-v1.0.0
git log --oneline b58d434..tenancy-v1.0.0
for rev in 73acc07 2ce310c f314c9d af8c107 bdc7b15 0535786 56ebb27 9cabf39 8fe403b 180d66d 2c98a96 a7dfa08 46b9c25 b58d434; do
  git merge-base --is-ancestor "$rev" tenancy-v1.0.0 || exit 1
done
# 输出应为空：
git log --all --oneline --not tenancy-v1.0.0
```

## 构建与上线门禁

按[TENANCY-RUNBOOK.md](TENANCY-RUNBOOK.md)从固定标签在独立worktree构建，制品内RELEASE_TAG和RELEASE_COMMIT必须匹配。TARGET_RELEASE固定为`/opt/period-observer/releases/tenancy-v1.0.0`。不要直接构建漂移的main或开发分支，不移动标签。

公网origin已确定`https://8.134.37.202`。申请IP shortlived证书需snap Certbot≥5.4、可用HTTP-01路径及80/443连通。当前只读检查发现Certbot未装、443未监听，未运行dry-run；安全组未取得云端只读访问，不能声称已核验。详见[TENANCY-HTTPS.md](TENANCY-HTTPS.md)。上线前这些项必须实际通过，不能凭文档或模拟测试替代。

Android versionCode=3/versionName=1.2.0只走HTTPS，保持原签名；先交真机测试，不上传APK、不改latest.json。本次新建证书到期监控仅写本机日志和本机告警，运维需接收failed单元；不发送真实企业微信测试消息。

可选jobs复合索引和日志保留策略仅在7天观察期结束后作为独立迁移审阅，本次不含、不自动执行。生产维护时间尚未确定，不运行部署脚本。
