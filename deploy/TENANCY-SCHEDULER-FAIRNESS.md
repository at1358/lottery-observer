# 阶段3补正：调度公平性（本地验收，未部署）

基线：阶段3已审阅提交8fe403b。本轮仅修改Linux多租户调度，未迁移或部署生产，未发送真实企业微信。

## 行为与影响

- `platform_state.tenantTickStartCursor`保存上一轮首租户；机器令牌调用`POST /api/tick {scope:"plan"}`时，按有效租户的created_at/id稳定排序，从上一轮首租户的下一位开始。停用、删除、空租户列表均能处理。没有把游标放进可由业务接口写入的settings。
- 驱动为每个租户分别发送`deadline / critical / normal`请求。先完成所有截止判定，再为每个租户启动时效任务，最后处理普通任务。普通任务期间每5秒再次检查截止，每15秒检查到期的开奖/推送。保留原21:30自动采集窗口、来源21:35截止和各租户自己的21:38/21:40等计划，不更改已存时间。
- 预留三个时效请求槽、三个普通请求槽和一个截止检查槽，最高7个本机请求。分开保留槽位是为了慢采集不能挤占截止/开奖通道；同一租户各阶段独立15分钟租约、每60秒续期。日去重仍使用各租户原来的业务状态。
- 每租户普通阶段最多45秒，外部请求使用剩余预算，批次边界检查预算。达到预算后标记yielded，未开始的资料保留到期状态；正在采集的来源释放本轮临时占用，原文和已有记录保留，不把预算耗尽写成来源采集错误。下轮轮转后继续，单轮最多12批的保护仍保留。
- 截止判定、开奖同步、已开始的推送/数据库提交作为原子步骤完成，不被普通45秒预算打断。驱动一轮最多等待50秒；慢原子请求的客户端等待可以结束，服务端仍由自己的租约保护执行。下一分钟的新请求跳过还持有租约的该租户，继续其他租户。单租户网络仍保留自身超时和SSRF限制。
- `/api/tick {scope:"all-tenants"}`保留兼容，但按三个阶段分别并发3处理；systemd生产驱动走计划和独立租户请求，不再把平台塞进一个180秒请求。旧单租户/Workers仍执行旧完整tick。
- 历史补全、截止判定仍只在有写入身份的任务/动作中运行，没有恢复GET写库。普通任务预算之外无新增业务默认值、统计口径或资料内容变更。

## 文件清单

| 范围 | 文件 |
|---|---|
| 分阶段租约、轮转及预算 | lib/tenancy/tick-coordinator.mjs、tick-work.mjs、context.mjs、settings-registry.mjs |
| HTTP与统一网络桥接 | lib/tenancy/http-access.mjs、lib/runtime-node.mjs、lib/tenant-access.ts |
| 业务阶段及预算边界 | lib/service.ts、lib/combination-service.ts、lib/wecom.ts |
| 驱动和构建 | deploy/tick.mjs、tick-driver.mjs、scripts/build-linux.mjs |
| 回归与专项测试 | tests/tenant-tick-driver.test.mjs、tenant-tick-fairness.test.mjs、tenant-fairness.integration.mjs、fixtures/tenant-fairness-transport.mjs、tenant-permissions.test.mjs、fixtures/implicit-defaults-scheduler.mjs |
| 状态审计 | scripts/audit-module-state.mjs、deploy/TENANCY-MODULE-STATE.md |

## 验证与迁移演练

本机Windows/Node24.23.0，构建Linux目标；只使用隔离SQLite、回环端口5298/5299/5294和模拟网络。没有把本机结果当成生产Linux压测。

- 5租户连续10轮：各租户首位出现2次；停用租户不加入计划。
- 模拟单租户全来源超时：剩余4租户的21:38开奖同步均在两分钟内完成；21:35截止判定不等待该慢来源。HTTP测试还验证预算耗尽不写来源错误、独立阶段租约不互斥、客户端离开后慢原子开奖仍入库。
- 缩放时钟/短轮次用于重复截止与时效通道的竞态覆盖；HTTP业务时钟明确设置21:29、21:35、21:38，实际截止与开奖入库路径均执行。
- 既有缺省值迁移演练测试继续执行0010，校验逐表哈希、隐式默认值、升级前后tick行为。此补正不增加schema迁移；新增的两个阶段设置前缀已登记（29固定键+30前缀）。

测试命令：

```powershell
node scripts/build-linux.mjs
$testFiles = rg --files tests | Where-Object { $_ -match '\.test\.mjs$' }
node --test $testFiles
node --test tests/tenant-http.integration.mjs tests/tenant-tick.integration.mjs tests/tenant-fairness.integration.mjs
node scripts/test-linux-tenancy-stage2.mjs
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-stage2-lint.mjs
node scripts/check-tenant-boundaries.mjs
node scripts/check-network-boundaries.mjs
node scripts/audit-module-state.mjs
```

验收结果：369项单元、既有123项HTTP、新公平性HTTP专项全部通过；47次流程回归（43种不同流程，5组隔离库）全部通过。构建、类型、数据库/网络边界与改动文件无新增lint错误均通过。合成旧库迁移及隐式默认值回归通过，生产未执行迁移。

## 阶段6已登记交付（此轮不执行）

1. 专用服务器本机离线命令写入`tenancyReleaseReadiness`：确认超级管理员身份及确认内容，写入审计；所有API继续禁止写该标记。阶段1–6全部验收前生产开关保持503。
2. 升级先备份、再迁移、验证；包含Android在内全会话重登，7天观察期，回滚会丢失备份后的写入。
3. 可选后续迁移：jobs `(tenant_id,created_at)`索引和运行日志保留期限（仅运行日志，不删原文/历史证据）。本轮未追加该可选迁移，避免夹入调度补正。

下一阶段按已授权范围处理权限矩阵、租户切换、全部租户只读列表和带租户列CSV，不触发生产发布。
