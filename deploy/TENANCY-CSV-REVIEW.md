# 阶段5前置：CSV公式注入补正

基线为已审阅的2c98a96。仅修改导出转义，不改采集、统计、资料或生产。

- 共享函数`lib/csv.mjs:escapeCsvCell`先判断首字符`= + - @ TAB CR`，命中则前置单引号，再转义双引号并包裹CSV引号。
- `/api/state?format=csv`、`/api/platform/records?format=csv`共用`csvDocument`；dashboard资料导出调用同模块的`materialsCsv`，无第三份独立转义逻辑。
- 对象值继续按JSON输出，普通文字、原始换行和BOM行为保留。负数以文本输出以遵守本轮统一公式前缀规则。
- 构建包补齐共享模块，原14GET/57POST/25operation不增加接口。

文件：lib/csv.mjs、lib/tenancy/http-access.mjs、app/dashboard.tsx、scripts/build-linux.mjs；tests/csv.test.mjs、fixtures/csv.mjs、tenant-http.integration.mjs。

验证：2项CSV单元通过（包括浏览器实际使用的生成函数）；126项真实HTTP通过，其中同时核对两处服务端导出的实际CSV单元格；Linux目标构建、tsc通过，改动文件不新增Lint错误。样本覆盖`=HYPERLINK(...)`、`+1`、`-1`、`@x`、`\t=1`和`\r=1`。

测试为本机Node24.23.0、隔离SQLite与模拟数据。生产未部署、未迁移，就绪标记未写入。
