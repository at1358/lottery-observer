# tenancy-v1.0.0 发布基线（未部署）

**2026-12-13窗口B准备：固定新标签tenancy-v1.0.2，保留生产采集78c1004/f7eadd1及杀肖组合统计11477d5/3cbe1fc、头部N栏a8436f6/f8e67a4。A7真机已由用户确认通过。12月15日（周二）20:00代码冻结，之后只修bug；12月17日（周四）14:00计划上线，仍需真实自动续期证据、清单确认及先发部署计划后明确回复“同意部署”。本轮仅准备，生产未迁移。**

最新清单：[窗口B逐条命令](TENANCY-WINDOW-B.md)，变更：[V1.0.2](TENANCY-V1.0.2.md)。下方旧标签、状态与验收数均为历史。

**新版准备：原标签不移动。生产78c1004与f7eadd1已合入release/tenancy-v1.0.0，将使用tenancy-v1.0.1新标签。12月17日窗口B以[TENANCY-WINDOW-B.md](TENANCY-WINDOW-B.md)及[V1.0.1变更说明](TENANCY-V1.0.1.md)为准。下方旧测试与未安装HTTPS的描述保留为历史，不代替本次验收。**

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
| b8b9f9b | IP HTTPS校验、短期证书监控、Android 1.2.0及上线检查 |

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

## 本轮验证与测试包

- 服务端402/402单元、149/149 HTTP/调度集成测试通过；包含新增4项IP/证书测试和1项真实HTTP伪造Host测试。原三种角色、跨租户、全库备份、截止/开奖调度用原验收继续回归。
- Linux构建、`tsc --noEmit`、SQL/网络边界通过；相对阶段2基线134个改动JS/TS文件无新增Lint错误，保留226个存量错误。230个模块状态候选已登记。
- 部署Python测试13通过、1项Windows跳过，无失败；29段runbook/HTTPS shell仅语法检查，没有执行。runbook中的tick状态查询在隔离库实际验证新/旧时间戳和数据库哈希不变。
- Android本机Gradle受Java回环连接错误阻碍；使用仓库现有Linux工作流构建未签名包，12项测试与lintRelease通过，再下载到本机使用原密钥签名，密钥没有上传CI。[构建记录48702692642](https://github.com/at1358/lottery-observer/actions/runs/48702692642)，源码b8b9f9b，标签中的android/app须与该提交一致。
- `outputs/android-release/PeriodObserver-1.2.0.apk`，code3、包名不变、与1.1.0签名一致；SHA256 `c72f963e85dbaf2d871d477b261dcd8ed8120fe951d0b694736a47c1381b29a8`。APK及原签名均不提交Git，不上传服务器；尚未真机验收。
- 生产只读实测结果保存在本机`D:/aifx/开发交接文档/tenancy-ip-生产只读检查.json`。80通、443拒绝且无监听；Certbot缺失所以没有执行试申请；云端安全组未核验。不能把这些未通过项描述成“HTTPS已准备好”。

本次只读服务器检查、文档、隔离测试和构建不构成上线；正式维护窗口仍需用户另行确认。原阶段6实际副本演练与回滚实测保留在TENANCY-STAGE6.md，不冒充本轮新IP证书申请结果。
