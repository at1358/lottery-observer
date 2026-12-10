# 阶段2审阅修正（阶段3之前）

基于56ebb27，仅本地开发与隔离测试；没有生产SSH、部署、停重启或生产迁移。

## 文件与行为

- grouped-number-repair-service.ts、kingdom-repair-service.ts的pending与recommendation-history-service.ts的legacyWork改为tenantId→Promise。tenant-access.ts/runtime-node.mjs提供服务端租户键；只读先拒绝，再查Map；finally仅清理当前租户。tenant-maintenance.test.mjs使用真实服务、真实SQLite与租户SQL编译器并发验证三项修复，A/B都完成；A只读拒绝且A记录不变，B仍成功。
- http-access.mjs回收站附加原菜单edit/delete。sources→sources、folder→directory、records→materials、simulation→simulation；combination按已存workspace分combinations/quick。混合批量在任何写入前全部校验。未知类型拒绝；来源恢复仍暂停。
- wecom/save启用需wecom.run；source-alerts/save启用需alerts.run；custom-materials/save需custom.run；simulations/save与保存号码选择立即重算需simulation.run。维护operation配置同样使用归一化路径检查。负向测试比较全部业务表及用户表哈希。
- state-fields.mjs定义按菜单白名单，按拥有的view权限取并集，公共字段仅runtime；未知服务字段永不输出，已登记但本次无值的字段为null。stats由overview或materials授权。错误响应另仅允许error字段。HTTP验证三种内置模板、每个已登记菜单单项deny及未知字段。
- readiness.mjs/socket-context.mjs/build-linux.mjs增加生产构建入口检查，HTML、静态和API均受控。TENANCY_BACKEND_ENABLED=1不够：platform_state.tenancyReleaseReadiness必须为version=1，stages.1至stages.6逐项等于accepted。空/部分/格式错误标记均关闭。迁移、接口和构建不会生成标记；只有隔离夹具模拟未来验收完成。生产目前仍无此标记，不得开启租户登录。
- scripts/audit-module-state.mjs及[TENANCY-MODULE-STATE.md](TENANCY-MODULE-STATE.md)列出全仓207项候选并逐项说明（含测试/工具与函数内局部容器的区分），未知业务候选检查失败。readiness闭包只读连接单列说明。
- scripts/benchmark-tenant-runtime.mjs及[TENANCY-PERFORMANCE.md](TENANCY-PERFORMANCE.md)、JSON使用生产预检同等行数的纯合成库，报告前后样本及EXPLAIN。没有为了性能重写迁移或绕过权限重验。

## 验收

Node24.23.0、Windows本地Linux目标构建；不冒充Linux生产实测。外部采集/推送均为模拟。

```powershell
$files = rg --files tests | Where-Object { $_ -match '\.test\.mjs$' }
node --test $files
node scripts/build-linux.mjs
node --test tests/tenant-http.integration.mjs
node scripts/test-linux-tenancy-stage2.mjs
node scripts/audit-module-state.mjs
node scripts/check-tenant-boundaries.mjs
node scripts/check-network-boundaries.mjs
node scripts/generate-tenant-route-matrix.mjs
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-stage2-lint.mjs
```

单元361项通过；真实HTTP122项通过（含生产构建入口无/部分就绪标记的503断言）；旧Linux43个不同工作流继续回归。类型、构建、静态边界及逐文件基线Lint按本次交付记录核对。日志在outputs/stage2-review-*。

合成库迁移由现有0009/0010完成，演练后请求与测试数据相互隔离，默认租户的原文/计划保真测试仍通过。本轮无迁移修改；新的平台就绪键不固化到任何生产升级脚本。

完成上述修正和验收后，阶段3再接入逐租户调度；不得把当前后端分支作为全部阶段已完成发布。
