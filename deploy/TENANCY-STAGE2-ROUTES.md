# 阶段2路由、权限点与负向测试矩阵

由 `node scripts/generate-tenant-route-matrix.mjs` 从固定策略及实际路由校验生成。当前 15 GET、59 POST、25 operation 逐项列出（包括新增杀肖组合统计接口）；新增平台接口另列。

所有业务行还要求服务端会话/受信机器令牌绑定的有效租户。全部对象和批量引用在业务执行前核验归属；负向测试同时校验10张业务表和用户表哈希不变。

每个测试 ID 对应 `tests/tenant-http.integration.mjs` 中动态注册并实际执行的同名子测试。公共认证行测试错误口令、重复初始化或仅退出本人会话；服务 operation 行测试拥有全部业务权限的租户账号仍不能借维护入口执行。额外跨租户、机器任务和workspace测试覆盖可调用者的对象边界。

## 15 GET

| 路由 / operation | 权限点 / 身份 | 对应负向测试 |
| --- | --- | --- |
| `GET /api/state` | 请求菜单的 view；CSV 为 export；隐藏菜单拒绝 | `HTTP-GET-state` |
| `GET /api/ranking/zodiacs` | ranking.view | `HTTP-GET-ranking/zodiacs` |
| `GET /api/wecom` | wecom.view | `HTTP-GET-wecom` |
| `GET /api/source-alerts` | alerts.view | `HTTP-GET-source-alerts` |
| `GET /api/combinations` | 已存 workspace → combinations.view / quick.view | `HTTP-GET-combinations` |
| `GET /api/custom-materials` | custom.view | `HTTP-GET-custom-materials` |
| `GET /api/cost-ledger` | cost.view | `HTTP-GET-cost-ledger` |
| `GET /api/simulations` | simulation.view | `HTTP-GET-simulations` |
| `GET /api/simulations/candidates` | simulation.view | `HTTP-GET-simulations/candidates` |
| `GET /api/source-definition` | reference.view | `HTTP-GET-source-definition` |
| `GET /api/history` | materials.view | `HTTP-GET-history` |
| `GET /api/users` | 仅超级管理员身份；租户账号拒绝并审计 | `HTTP-GET-users` |
| `GET /api/number-reference` | reference.view | `HTTP-GET-number-reference` |
| `GET /api/backup` | 仅超级管理员身份；租户账号拒绝并审计 | `HTTP-GET-backup` |
| `GET /api/snapshot` | materials.view | `HTTP-GET-snapshot` |

## 59 POST

| 路由 / operation | 权限点 / 身份 | 对应负向测试 |
| --- | --- | --- |
| `POST /api/auth/login` | 公共认证；不得指定/提升租户身份 | `HTTP-POST-auth/login` |
| `POST /api/auth/bootstrap` | 公共认证；不得指定/提升租户身份 | `HTTP-POST-auth/bootstrap` |
| `POST /api/auth/logout` | 公共认证；不得指定/提升租户身份 | `HTTP-POST-auth/logout` |
| `POST /api/users/create` | 仅超级管理员身份；租户账号拒绝并审计 | `HTTP-POST-users/create` |
| `POST /api/users/update` | 仅超级管理员身份；租户账号拒绝并审计 | `HTTP-POST-users/update` |
| `POST /api/account/password` | 仅本人当前密码；他人重置走平台接口 | `HTTP-POST-account/password` |
| `POST /api/number-reference/preview` | reference.run | `HTTP-POST-number-reference/preview` |
| `POST /api/number-reference/save` | reference.create / edit（按租户内已存年份） | `HTTP-POST-number-reference/save` |
| `POST /api/sources/delete` | sources.delete | `HTTP-POST-sources/delete` |
| `POST /api/ranking/selection` | ranking.edit | `HTTP-POST-ranking/selection` |
| `POST /api/ranking/zodiacs/save` | ranking.edit | `HTTP-POST-ranking/zodiacs/save` |
| `POST /api/ranking/zodiacs/delete` | ranking.edit | `HTTP-POST-ranking/zodiacs/delete` |
| `POST /api/probability-forecasts/refresh` | forecast.run | `HTTP-POST-probability-forecasts/refresh` |
| `POST /api/sources/schedule` | sources.edit | `HTTP-POST-sources/schedule` |
| `POST /api/sources/crawl` | sources.run | `HTTP-POST-sources/crawl` |
| `POST /api/records/delete` | materials.delete | `HTTP-POST-records/delete` |
| `POST /api/folders/save` | directory.create / edit | `HTTP-POST-folders/save` |
| `POST /api/folders/move` | directory.edit | `HTTP-POST-folders/move` |
| `POST /api/folders/reorder` | directory.edit | `HTTP-POST-folders/reorder` |
| `POST /api/folders/delete` | directory.delete | `HTTP-POST-folders/delete` |
| `POST /api/trash/restore` | trash.restore + 原对象菜单.edit（快速计算按已存workspace） | `HTTP-POST-trash/restore` |
| `POST /api/trash/purge` | trash.purge + 全部选中对象原菜单.delete | `HTTP-POST-trash/purge` |
| `POST /api/preview` | sources.run | `HTTP-POST-preview` |
| `POST /api/source` | sources.create / edit；启用/即时采集另需 sources.run | `HTTP-POST-source` |
| `POST /api/recheck` | materials.run | `HTTP-POST-recheck` |
| `POST /api/wecom/save` | wecom.edit；启用另需 wecom.run | `HTTP-POST-wecom/save` |
| `POST /api/wecom/test` | wecom.run | `HTTP-POST-wecom/test` |
| `POST /api/wecom/send` | wecom.run | `HTTP-POST-wecom/send` |
| `POST /api/source-alerts/preview` | alerts.view | `HTTP-POST-source-alerts/preview` |
| `POST /api/source-alerts/save` | alerts.create / edit；启用另需 alerts.run | `HTTP-POST-source-alerts/save` |
| `POST /api/source-alerts/delete` | alerts.delete | `HTTP-POST-source-alerts/delete` |
| `POST /api/source-alerts/restore` | alerts.restore | `HTTP-POST-source-alerts/restore` |
| `POST /api/source-alerts/send` | alerts.run | `HTTP-POST-source-alerts/send` |
| `POST /api/combinations/delete` | 已存 workspace → combinations.delete / quick.delete | `HTTP-POST-combinations/delete` |
| `POST /api/combinations/save` | 已存 workspace → combinations/quick.create 或 edit；推送配置另需 wecom.edit | `HTTP-POST-combinations/save` |
| `POST /api/combinations/preview` | 已存 workspace → combinations.run / quick.run | `HTTP-POST-combinations/preview` |
| `POST /api/combinations/recalculate` | 已存 workspace → combinations.run / quick.run | `HTTP-POST-combinations/recalculate` |
| `POST /api/combinations/calculate` | 已存 workspace → combinations.run / quick.run | `HTTP-POST-combinations/calculate` |
| `POST /api/combinations/push-config` | 已存 workspace → combinations.edit / quick.edit；推送配置另需 wecom.edit | `HTTP-POST-combinations/push-config` |
| `POST /api/combinations/send` | 已存 workspace → combinations.run / quick.run | `HTTP-POST-combinations/send` |
| `POST /api/custom-materials/save` | custom.create / edit + custom.run | `HTTP-POST-custom-materials/save` |
| `POST /api/custom-materials/recheck` | custom.run | `HTTP-POST-custom-materials/recheck` |
| `POST /api/cost-ledger/settings` | cost.create / edit | `HTTP-POST-cost-ledger/settings` |
| `POST /api/cost-ledger/entry` | cost.create / edit | `HTTP-POST-cost-ledger/entry` |
| `POST /api/cost-ledger/void` | 作废 cost.delete；恢复 cost.restore | `HTTP-POST-cost-ledger/void` |
| `POST /api/cost-ledger/recalculate` | cost.run | `HTTP-POST-cost-ledger/recalculate` |
| `POST /api/simulations/delete` | simulation.delete | `HTTP-POST-simulations/delete` |
| `POST /api/simulations/save` | simulation.create / edit + simulation.run | `HTTP-POST-simulations/save` |
| `POST /api/simulations/recalculate` | simulation.run | `HTTP-POST-simulations/recalculate` |
| `POST /api/simulations/selection` | simulation.edit + simulation.run（保存选择立即重算） | `HTTP-POST-simulations/selection` |
| `POST /api/source-toggle` | sources.edit | `HTTP-POST-source-toggle` |
| `POST /api/crawl` | sources.run | `HTTP-POST-crawl` |
| `POST /api/draw` | draws.create / edit | `HTTP-POST-draw` |
| `POST /api/draw-sync` | draws.run | `HTTP-POST-draw-sync` |
| `POST /api/history-sync` | draws.run | `HTTP-POST-history-sync` |
| `POST /api/tick` | 受保护服务入口；tick仅机器令牌可scope=all-tenants并逐租户租约，service见逐operation | `HTTP-POST-tick` |
| `POST /api/service` | 受保护服务入口；tick仅机器令牌可scope=all-tenants并逐租户租约，service见逐operation | `HTTP-POST-service` |
| `POST /api/revise` | materials.edit | `HTTP-POST-revise` |
| `POST /api/settings` | 严格按 7 键分派；启用计划再核验对应 run | `HTTP-POST-settings` |

## 25 service operation

| 路由 / operation | 权限点 / 身份 | 对应负向测试 |
| --- | --- | --- |
| `configureDrawSource` | 明确单租户机器上下文或超级管理员，且 draws.edit | `HTTP-OP-configureDrawSource` |
| `readStatus` | 明确单租户机器上下文或超级管理员，且 请求菜单的 view；CSV 为 export；隐藏菜单拒绝 | `HTTP-OP-readStatus` |
| `sourceAlerts` | 明确单租户机器上下文或超级管理员，且 alerts.view | `HTTP-OP-sourceAlerts` |
| `configureSourceAlert` | 明确单租户机器上下文或超级管理员，且 alerts.create / edit；启用另需 alerts.run | `HTTP-OP-configureSourceAlert` |
| `configureDrawSchedule` | 明确单租户机器上下文或超级管理员，且 draws.edit | `HTTP-OP-configureDrawSchedule` |
| `configureSource` | 明确单租户机器上下文或超级管理员，且 sources.edit | `HTTP-OP-configureSource` |
| `combinationHistory` | 明确单租户机器上下文或超级管理员，且 已存 workspace → combinations.view / quick.view | `HTTP-OP-combinationHistory` |
| `customMaterials` | 明确单租户机器上下文或超级管理员，且 custom.view | `HTTP-OP-customMaterials` |
| `configureCustomMaterial` | 明确单租户机器上下文或超级管理员，且 custom.create / edit + custom.run | `HTTP-OP-configureCustomMaterial` |
| `configureCustomMaterialSchedule` | 明确单租户机器上下文或超级管理员，且 custom.edit | `HTTP-OP-configureCustomMaterialSchedule` |
| `runCustomMaterialUpdate` | 明确单租户机器上下文或超级管理员，且 custom.run | `HTTP-OP-runCustomMaterialUpdate` |
| `runProbabilityForecasts` | 明确单租户机器上下文或超级管理员，且 forecast.run | `HTTP-OP-runProbabilityForecasts` |
| `simulations` | 明确单租户机器上下文或超级管理员，且 simulation.view | `HTTP-OP-simulations` |
| `refreshSimulation` | 明确单租户机器上下文或超级管理员，且 simulation.run | `HTTP-OP-refreshSimulation` |
| `recalculateCombination` | 明确单租户机器上下文或超级管理员，且 已存 workspace → combinations.run / quick.run | `HTTP-OP-recalculateCombination` |
| `configureCombination` | 明确单租户机器上下文或超级管理员，且 已存 workspace → combinations/quick.create 或 edit；推送配置另需 wecom.edit | `HTTP-OP-configureCombination` |
| `configureSimulation` | 明确单租户机器上下文或超级管理员，且 simulation.create / edit + simulation.run | `HTTP-OP-configureSimulation` |
| `runSimulations` | 明确单租户机器上下文或超级管理员，且 simulation.run | `HTTP-OP-runSimulations` |
| `syncDraws` | 明确单租户机器上下文或超级管理员，且 draws.run | `HTTP-OP-syncDraws` |
| `syncHistory` | 明确单租户机器上下文或超级管理员，且 draws.run | `HTTP-OP-syncHistory` |
| `recheck` | 明确单租户机器上下文或超级管理员，且 materials.run | `HTTP-OP-recheck` |
| `crawlSource` | 明确单租户机器上下文或超级管理员，且 sources.run | `HTTP-OP-crawlSource` |
| `runCombinations` | 明确单租户机器上下文或超级管理员，且 combinations.run | `HTTP-OP-runCombinations` |
| `runDrawUpdate` | 明确单租户机器上下文或超级管理员，且 draws.run | `HTTP-OP-runDrawUpdate` |
| `previewSource` | 明确单租户机器上下文或超级管理员，且 sources.run | `HTTP-OP-previewSource` |

## 新增平台接口

| 路由 | 权限 | 负向测试 |
| --- | --- | --- |
| `POST /api/platform/backups/export` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/backups/export` |
| `POST /api/platform/backups/upload` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/backups/upload` |
| `POST /api/platform/backups/import` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/backups/import` |
| `GET /api/platform/backups/status` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/backups/status` |
| `GET /api/platform/backups/download` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/backups/download` |
| `GET /api/platform/tenants` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/tenants` |
| `GET /api/platform/users` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/users` |
| `GET /api/platform/permissions` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/permissions` |
| `GET /api/platform/audit` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/audit` |
| `GET /api/platform/summary` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/summary` |
| `GET /api/platform/records` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-GET platform/records` |
| `POST /api/platform/tenants/create` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/tenants/create` |
| `POST /api/platform/tenants/update` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/tenants/update` |
| `POST /api/platform/users/delete` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/users/delete` |
| `POST /api/platform/users/reset-password` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/users/reset-password` |
| `POST /api/platform/templates/save` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/templates/save` |
| `POST /api/platform/switch` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/switch` |
| `POST /api/platform/confirm-write` | 仅超级管理员，租户调用审计 | `HTTP-PLATFORM-POST platform/confirm-write` |

## 通用设置键

| key | 权限 |
| --- | --- |
| `collectionSchedule` | `settings.edit` |
| `drawSchedule` | `draws.edit` |
| `customMaterialSchedule` | `custom.edit` |
| `rules` | `reference.edit` |
| `drawSource` | `draws.edit` |
| `historySource` | `draws.edit` |
| `overviewDisplay` | `overview.edit` |

## 组合负向与正向验证

- `HTTP-FORGERY`：查询、请求头、嵌套字段、身份、workspace伪造。
- `HTTP-ISOLATION`：列表、详情、混合批量、恢复、快照、CSV、引用ID与内部设置键；每次拒绝前后校验数据哈希。
- `HTTP-AUTHORITY`、逐项 `HTTP-PLATFORM-*`：全部业务权限不等于平台身份，禁止修改用户/模板/租户/审计。
- `HTTP-SERVICE`：可信机器令牌仍须显式租户；跨租户ID及未指定租户拒绝。
- `HTTP-WORKSPACE`：仅快速计算权限不能借workspace参数读/跑普通组合，也不能省略workspace转换方案归属。
- `HTTP-REVIEW`：恢复/彻底删除须原菜单权限；启用外发和保存重算须run；拒绝前后业务哈希不变。
- `HTTP-STATE-FIELDS`：三种模板及逐菜单deny的精确字段集合；未知新字段拒绝输出。
- `tests/tenant-tick.integration.mjs`：全租户巡检只接受机器令牌；分别采集/开奖/复核/n−k/组合/模拟/微信，失败隔离及更正数据哈希。
- `HTTP-MENU`：PC、/m、资料及自建详情页直接访问越权时404。
- `HTTP-HTTPS`：租户与超级管理员均拒绝明文及不匹配转发头。
- `HTTP-PERMISSIONS`：按用户 deny 生效；变更权限撤销含Android在内的旧会话；配额变更不踢会话。
- `tests/tenant-backup.integration.mjs`：五个备份接口的HTTPS/平台身份、跨操作者任务ID、流式上传、错密钥/篡改、只导入新租户、全库只恢复独立文件及桌面/m页面访问。
- 正向验证：本租户原文采集、开奖复核、目录递归/回收、组合、成本和CSV；超级管理员只读、密码确认写入与审计。

## 阶段边界

`GET /api/backup` 在升级库上只允许超级管理员进入，随后返回501，拒绝旧明文导出；加密产品备份已在阶段5接入五个独立平台接口，详见TENANCY-STAGE5.md。未升级的旧单租户运行时保持原接口。阶段4界面已审阅，阶段5待审，阶段6最终升级验收尚未完成，生产就绪标记仍不得开启。
