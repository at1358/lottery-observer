# Linux多租户阶段3：逐租户巡检（待审，未上线）

前置修正已单独提交并推送为9cabf39，详见[TENANCY-STAGE2-REVIEW.md](TENANCY-STAGE2-REVIEW.md)、[共享状态审计](TENANCY-MODULE-STATE.md)和[性能报告](TENANCY-PERFORMANCE.md)。此阶段分支feat/linux-tenancy-stage3，不部署、不迁移生产。

## 调度与边界

- systemd仍每分钟调用原/api/tick，tick.mjs发送明确的scope=all-tenants。只有验证通过的机器令牌可以调用全租户入口；普通租户即使有全部业务权限也403并审计。指定tenantId只处理有效的该租户，未指定范围/租户仍拒绝。旧单租户运行时忽略scope并保持原流程。
- tick-coordinator.mjs逐个处理有效租户，每个租户取得独立的tenantTickLease（随机owner，15分钟，60秒续期），以服务端能力进入AsyncLocalStorage，再执行原来的完整tick。并发请求中已持有租约的租户跳过，其余租户可继续；停用租户不调度。每条业务SQL及外部动作重验租户状态和租约，过期/被接管能力不能继续写。
- tenantTickState记录本租户成功/部分失败/异常与重试。未捕获异常在60秒后重试，不中止后续租户；来源60分钟重试、21:30停止、开奖5分钟失败恢复、组合/微信去重等原业务策略保留。所有内部租约/状态键已登记，但不能通过/api/settings写入。
- systemd驱动遇到某租户失败时先继续排空其他租户的remaining队列，最后再以失败退出供运维看日志；不会因A失败而跳过B的后续批次。旧单租户失败时仍按原方式退出。
- 仍使用各租户自己的开奖计划、来源和JSON/WebSocket配置。入库后的复核、n−k、组合、模拟及成本仅在当前租户上下文执行。没有共享开奖表、生肖映射或采集写库。已配置的21:38/21:40等时间均保留，不硬编码改用户计划。
- HTTP回调每次使用新的Request克隆，避免全租户循环中重复读取同一个请求体。租户租约、计划状态、每日去重、失败重试均在本租户settings中。
- 全租户维护后每天一次按平台配置清理审计，默认180天；这是受机器身份保护的全局平台任务，不是租户业务能力。清理失败不会撤销已完成的租户任务，会在总结果标记失败。

## 同URL限流与缓存

- 仅持有后台巡检租约的匿名HTTP GET可合并响应：15秒有效、最多64项/8MB、单项最多1.2MB。只缓存原始字节和非敏感响应头，解析/验证/规则匹配/入库分别在各租户完成。不同URL、查询、有效请求头、用途与限制不共用记录。
- 手工采集保持每次新请求；POST、带请求体的GET、带token/key等凭据参数或敏感请求头的请求及Webhook绝不缓存或合并。private/no-store/no-cache/max-age=0响应不保留，错误响应不保留。一个等待者取消不取消其他租户的读取；缓存数据复制，不能改写另一等待者的数据。
- 缓存命中仍重新执行URL/DNS校验；跳转各跳均执行同样校验及连接绑定。2001::/32污染丢弃、其他非公网整体拒绝的政策保持；不会因为缓存已有数据而允许后来解析到内网。
- 实际后台HTTP连接及独立WebSocket同URL启动至少间隔250ms，队列不得超过连接截止时间，活动URL表最多128项，窗口结束即释放。WebSocket不会共享连接、消息或开奖结果，每次独立DNS绑定及TLS证书校验。Webhook密钥不进入共享字节缓存或连接限流表。
- 缓存/限流只有匿名网络层状态，不保存tenantId、数据库结果、用户、cookie或微信配置。租户修复Promise仍按tenantId分开；[审计清单](TENANCY-MODULE-STATE.md)已补充保留闭包的说明。

## 文件清单

| 范围 | 文件 |
| --- | --- |
| 租户调度/审计维护 | lib/tenancy/tick-coordinator.mjs、platform-maintenance.mjs、context.mjs、http-access.mjs、settings-registry.mjs |
| 网络频率 | lib/tenancy/public-response-cache.mjs、connection-gate.mjs、ssrf.mjs、safe-websocket.mjs；lib/runtime-node.mjs |
| 请求与巡检入口 | lib/tenant-access.ts、app/api/[...path]/route.ts、deploy/tick.mjs |
| 边界与审计 | scripts/check-tenant-boundaries.mjs、audit-module-state.mjs、deploy/TENANCY-MODULE-STATE.md |
| 新增测试 | tests/tenant-tick.test.mjs、tenant-tick-driver.test.mjs、tenant-public-cache.test.mjs、tenant-tick.integration.mjs、fixtures/tenant-tick-transport.mjs |
| 既有目录断言 | tests/tenant-permissions.test.mjs、tenant-setting-menu.test.mjs（57个设置族，通用接口仍仅7键） |
| 文档 | 本文、README、deploy/README及路由矩阵说明 |

## 验证

本机Windows、Node24.23.0构建Linux目标；隔离数据库与回环端口、固定模拟网络。不是生产Linux压测，没有读取生产正文、发送真实微信或触碰生产服务。

```powershell
node scripts/build-linux.mjs
$files = rg --files tests | Where-Object { $_ -match '\.test\.mjs$' }
node --test $files
node --test tests/tenant-http.integration.mjs tests/tenant-tick.integration.mjs
node scripts/test-linux-tenancy-stage2.mjs
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-stage2-lint.mjs
node scripts/check-tenant-boundaries.mjs
node scripts/check-network-boundaries.mjs
node scripts/audit-module-state.mjs
node scripts/generate-tenant-route-matrix.mjs
```

专项覆盖：

- 同时执行两次全租户巡检，每个租户仅一个有效租约、每次SQL仍属于正确租户；一个租户抛错后另一个成功；只重试到期租户；旧租约能力失效。
- 同一资料URL只请求一次，各自保存；A采集失败，B继续；停用租户不运行；空租户无复制来源/开奖或默认历史网址，仅有自己的巡检状态/日志。
- 两个租户350期开奖分别17和49，自动复核结果、n−k杀肖、模拟命中/亏损分别独立。
- 12:00概率预判每日去重，21:40独立开奖/微信、21:45自建、21:50模拟；B微信第一次失败后重试成功，A不重复发送。群消息全部为测试夹具。
- 只更正A的350期后，A自动重算，B全部10张业务表哈希不变；普通用户伪造全租户巡检403且业务哈希不变。
- 缓存/跳转DNS重验、请求取消互不影响、容量/过期/复制保护、禁止缓存的响应及POST/Webhook、WebSocket限频和过期等待。

367项单元、123项真实HTTP验收通过；43个不同旧Linux工作流及类型/Lint/构建/静态边界结果随本次交付核对，原阶段2的96个路由/operation目录保持完整。原默认值固化和旧库行为等价测试继续执行；阶段3没有SQL迁移变更。

## 仍未完成

阶段4完整权限界面、用户矩阵、跨租户切换与全部租户列表/CSV，阶段5加密产品备份/导入，以及阶段6完整升级/回滚/HTTPS上线验收仍未交付。就绪标记要求六阶段全部accepted，环境变量不能提前开启生产租户登录。当前没有为生产写标记、迁移、部署或切换目录。
