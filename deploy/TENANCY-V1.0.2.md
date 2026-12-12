# tenancy-v1.0.2：杀肖统计合并与窗口B重新验收

仅作发布准备，不部署或迁移生产。窗口B计划2026-12-17（周四）14:00北京时间，代码于12月15日（周二）20:00冻结，之后只修bug。所有生产部署（含热修复/功能）必须先发具体计划，收到用户明确“同意部署”；准备、清单审阅或旧“开始B”均不算批准。

## 合并与功能

发布分支仍为release/tenancy-v1.0.0，以9a435825为起点，原tenancy-v1.0.0/v1.0.1标签不动。先真实merge权限分支f8e67a4（含3cbe1fc），提交d1e67ab；再merge生产main a8436f6（含11477d5），提交d6fcc08。78c1004与f7eadd1仍是祖先，保留采集备用核验和“等待源站更新”。新不可变标签tenancy-v1.0.2；具体SHA、制品摘要和实测报告由本次交付记录绑定。

保留统计排行子菜单、动态杀肖历史、头部/底部1–12栏、缺资料排除、最近正确/错误及连对、统计方案增删改查、分页和原方案底部兼容。使用截至上期的独立开奖排名，不能用未来结果反选。没有新增业务schema或定时任务。

## 冲突处理

第一轮仅README一处冲突，保留发布说明及杀肖功能说明。第二轮6个文件冲突：README、app/dashboard.tsx、app/mobile-navigation.tsx、app/ranking-zodiac-panel.tsx、deploy/RANKING-ZODIAC.md、lib/ranking-zodiac-service.ts。保留已有完整权限版：PermissionButton、canView菜单控制、requireTenantPoint写入守卫，以及tenant私有设置与路由策略。纯统计lib/ranking-zodiac.mjs与最新生产/权限版本逐字一致；重复功能不使用单租户文件整体覆盖租户版。第二个merge相对第一个父提交可为空，因为生产业务变化已由权限版全部包含；保留两个原提交的Git祖先记录。

## 验证范围

新标签重跑全部tests/*.test.mjs、所有tests/*.integration.mjs、旧流程及新增杀肖流程、构建、类型、增量Lint、租户/网络边界、共享状态审计、Linux部署脚本与Android CI。旧流程按独立组隔离，增加zodiac组先management/ranking-summary再ranking-zodiac-legacy，避免测试前置数据相互污染。

以最新生产VACUUM INTO副本重做precheck、迁移10表/账号原字段哈希核对、离线启用、HTTPS/Nginx、默认租户tick对照、全库激活及加密回滚；仅私有副本，真实口令不读取、真实群消息不发送。另在相同Linux主机隔离副本测GET /api/ranking/zodiacs：1方案及20方案库的单次读取、20方案逐个读取总耗时，报告冷/热、p50/p95/max及数据规模；不把公网网络或用户体验混入后端耗时，不用历史正确率推断未来。

## 门禁与后续

A7真机用户已确认通过，34号窗口A记录确认A4恢复和定向测试取消；公共APK仍1.1.0，不能提前发布。正式B先公开原签名1.2.0 latest.json及下载并以HTTP/HTTPS核对，再关闭HTTP业务；只保留ACME和过渡APK下载。维护/回滚20:30前完成，20:00作回滚决策，21:35/21:38仅晚间只读观察后报告。迁移口令、admin密码及逐字确认由本人TTY输入。

每次生产部署须重新提交绑定版本/制品/范围/步骤/验证/回退的计划，并等“同意部署”；批准的计划包含触发失败回滚时可按第7节立即恢复，避免停机时再等临时授权。冻结后仅故障修复，不并入新功能；修复另打标签并重跑受影响与发布必需检查，不移动旧标签。
