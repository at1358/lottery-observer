# Linux多租户阶段4：权限界面与租户视角（待审，未上线）

前置调度公平性已单独提交、推送为`180d66d`，见[TENANCY-SCHEDULER-FAIRNESS.md](TENANCY-SCHEDULER-FAIRNESS.md)。阶段4分支`feat/linux-tenancy-stage4`，仅本地隔离库验收，不部署、不迁移生产。

## 交付行为

- 超级管理员进入“全部租户汇总”，可筛选租户、分页查看来源、首次采集资料、开奖、数据量统计、采集正确率统计和账本结算摘要。每行含所属租户，CSV含租户ID和名称。CSV明确导出当前页（每页25条，接口最多200条），分页可以指定页号。资料正确率仍调用原领域核验、首次完整资料和号码年度映射规则，截止失败不计入分母；并与单租户`/api/state`逐字段比对。
- 汇总不更正开奖、不补资料、不重算账本；账本仅读取已保存结算摘要，SQL只提取已审阅摘要字段，不把整份计划、历史JSON或Webhook带到浏览器。删除来源、资料、目录、模拟方案不进入有效汇总。单租户正确率、组合与账本明细可切换租户查看，不混算各租户不同的开奖及规则。
- 顶部租户切换器默认只读。选定租户后输入本人当前超级管理员密码二次确认，取得15分钟写入租约，持续显示“正在以超级管理员身份操作租户X”和到期时间；到期后界面自动隐藏写操作，后端仍独立检查租约。可主动退出写入。切换视角即撤销旧租约和旧上下文，全部租户视角不能写业务数据。
- 停用租户仍可由超级管理员明确切换后只读查看；不能确认写入。该租户普通用户及任务仍拒绝访问。用户/租户管理动作和所有平台跨租户读取、切换与修改继续写平台审计。
- 用户编辑页支持角色模板+菜单×操作勾选，单独授权/拒绝可恢复为继承模板。仅显示18个业务菜单，不出现用户管理、租户管理、审计日志权限点。可创建、停用、删除用户、重置密码及保存角色模板；这些入口仅平台身份可见且后端独立校验。角色、权限、用户状态变动撤销原会话，配额变动不撤销，停用租户才撤销该租户会话。
- 租户用户“我的密码”独立于系统设置菜单可达，不能查询本租户其他用户；业务管理员仅管理业务。普通用户即使伪造前端状态也不能管理平台。
- 桌面菜单、手机抽屉、底部导航和Android使用的`/m`页面共用有效权限。操作按钮按新增/编辑/删除/执行/导出/恢复/永久删除分别判断，包括快捷计算的独立workspace，以及保存即重算、启用即外发的附加权限。界面不再把角色名当作授权。服务器继续逐个接口校验，前端隐藏只改善操作体验。
- `/api/state`新增已审阅`sourceCatalog`白名单：仅ID、栏目名、类型、年份、目录和统计，不含网址、定位、采集计划或秘密；用于只有资料/目录/总览权限的用户正常浏览目录。原完整来源配置仍属于`sources.view`。回收站额外提供原菜单标识，用于同时隐藏没有原模块edit/delete权限的恢复/清除按钮，后端原有附加校验保持。
- 成本记录作废要求`cost.delete`，恢复要求`cost.restore`；保存记录和重新核算权限不变。资料跨页导出使用`format=export-json`，仍需`materials.export`，再由浏览器生成完整CSV；原`format=csv`继续返回CSV。资料批量选择明确使用资料菜单，不再借用总览权限。

## 新接口与负向验证

新增一个平台GET：`/api/platform/records`，`kind=sources/materials/draws/statistics/ranking/ledgers`，可选`tenantId/page/pageSize/format=csv`。只接受平台会话，校验租户存在、类型和分页，普通用户的租户参数/请求头仍在通用防伪造边界拒绝。CSV转义引号及公式前缀，不输出来源地址或配置秘密。

原14个GET、57个POST和25个service operation不删减；平台接口现13个。完整对应关系见[路由→权限→负向测试矩阵](TENANCY-STAGE2-ROUTES.md)。新增验收：

- `HTTP-PLATFORM-GET platform/records`：租户拒绝、业务哈希不变、审计。
- `HTTP-STAGE4 platform records/CSV…`：各类型跨租户/单租户计数一致、CSV带租户列、采集统计与原单租户核验一致、白名单目录字段、只读业务哈希不变。
- `HTTP-STAGE4 export JSON…`：导出单独拒绝；作废/恢复独立拒绝、允许及哈希验证。
- React实际组件测试：桌面菜单/手机底部导航、业务矩阵、单项deny、只读角色单项allow、只读平台隐藏写按钮；不是仅测试角色字符串。

## 文件清单

| 范围 | 文件 |
|---|---|
| 公共权限与工作台 | lib/client-permissions.mjs；app/permission-controls.tsx、workspace.tsx、tenancy-api.ts、tenancy.css、platform-console.tsx |
| 页面入口 | app/page.tsx、materials/[sourceId]/page.tsx、self-materials/[materialId]/page.tsx；原/m重导出继续复用 |
| 菜单/普通操作 | app/dashboard.tsx、mobile-navigation.tsx、account-panel.tsx、activity-log.tsx、directory-panel.tsx、records-panel.tsx、trash-panel.tsx |
| 来源/开奖/设置 | app/source-schedule-batch.tsx、source-crawl-batch.tsx、draw-panel.tsx、number-reference-panel.tsx、schedule-panel.tsx、tech-overview.tsx |
| 计算/自建/推送/排行 | app/combination-panel.tsx、custom-material-panel.tsx、manual-kill-panel.tsx、simulation-panel.tsx、cost-ledger-panel.tsx、wecom-panel.tsx、source-alert-panel.tsx、ranking-summary.tsx、probability-forecast.tsx |
| 后端只读列表/权限 | lib/tenancy/platform-store.mjs、accounts.mjs、context.mjs、http-access.mjs、route-policy.mjs、state-fields.mjs；lib/runtime-node.mjs、service.ts |
| 测试 | tests/tenant-stage4.test.mjs、tenant-client-components.test.mjs、tenant-http.integration.mjs、probability-component.test.mjs、fixtures/tenant-ui-preview.mjs |
| 文档/检查 | scripts/generate-tenant-route-matrix.mjs、audit-module-state.mjs；README、deploy/README、本交付、路由矩阵、模块状态清单 |

## 验证与迁移演练

环境为本机Windows+Node24.23.0构建Linux目标，隔离SQLite/回环端口/模拟网络，未访问生产SSH、未发送真实群消息。浏览器只连接5297的合成预览网关，其账号/会话全部来自临时测试库；不绕过生产HTTPS或证书校验。桌面和390×844手机宽度检查权限矩阵、导航、租户提示和只读按钮。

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
node scripts/generate-tenant-route-matrix.mjs
```

结果：374项单元、127项真实HTTP、47次既有流程回归（43种不同流程、5组隔离库）全部通过。Linux目标构建、tsc、数据库及网络边界、211项共享状态审计通过；原14 GET/57 POST/25 operation及13个平台接口的矩阵生成通过。101个累计改动/新增代码文件无新增Lint错误（其中226个存量错误保留），存量Lint不纳入整仓清理。最后新增的开奖编辑/新增权限组合也通过实际React组件验证。

此阶段没有新schema迁移，不修改0000–0010。单元套件继续从合成旧库演练0010升级，校验默认租户数据哈希及隐式默认值，升级前后的tick行为不变。未在生产执行迁移。

## 尚未交付 / 上线限制

- 阶段5：产品级全库/单租户加密备份、导入指定新租户并暂停计划。
- 阶段6：最终Linux升级演练及专用服务器本机离线就绪命令（超级管理员确认、审计、所有API不可写就绪标记）。可选jobs复合索引和运行日志保留期限在该阶段评估。
- 没有写生产`tenancyReleaseReadiness`。环境开关本身仍不能开放升级库：六阶段全部accepted前，生产构建HTML/API保持503。最终上线必须HTTPS，全部会话含Android重登，7天观察期；回滚丢失备份后的写入。
- 本轮没有修改采集解析、预测公式、用户既有计划、首次原文、历史版本或账本统计口径。Sites/Workers不增加多租户迁移。
