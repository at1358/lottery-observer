# 生产行数合成库：后端改造前后性能

仅使用2026-12-10已脱敏预检报告的表行数，不读取生产正文/配置/密码；数据全部合成。环境为Windows本机、Node24.23.0、Linux目标构建，不能当作生产Linux服务器实测或性能承诺。基线0535786的独立worktree构建对比本次修正。两边使用同一份合成旧库的一致性副本，后者执行现有0009/0010迁移并只在测试库写齐验收标记。

行数：sources=52，predictions=2189，jobs=66303，settings=268，draws=708，collection_periods=1419，folders=2，revisions=191，snapshots=258，trash=10，app_users=2，app_sessions=2，login_attempts=20，_schema_migrations=9。迁移增加平台表；不会伪装成生产数据库。6个合成手工组合、无自建/模拟方案；HTTP读取完整响应体计时，规范代理头相同。固定测试时钟2026-11-05 10:00。

GET各预热3次、测10次；表中GET为中位数，fullTick为3次完整巡检中位数（全部计划暂停），fullTickDue为另行启用8个来源后的一次完整tick，两个版本均成功8个、失败0。外部HTML使用固定模拟响应，没有真实网络延迟或群消息。首次tick分别为 47.68 / 84.26 ms。

| 请求/场景 | 改造前 ms | 改造后 ms | 差值 ms |
| --- | --- | --- | --- |
| state | 143.36 | 172.44 | 29.09 |
| combinations | 3.57 | 18.51 | 14.94 |
| selectedCombination | 191.96 | 218.53 | 26.57 |
| fullTick | 42.22 | 60.58 | 18.36 |
| fullTickDue | 345.74 | 428.69 | 82.95 |

完整样本和SQL见[TENANCY-PERFORMANCE.json](TENANCY-PERFORMANCE.json)。多租户上下文重验、权限、就绪检查及响应白名单带来额外成本；不把本次数据解释成性能提升。此规模绝对开销如表；大幅增加资料/租户/复杂组合仍需重新压测。

## EXPLAIN QUERY PLAN

### latestJobs

改造前：`SCAN jobs；USE TEMP B-TREE FOR ORDER BY`

改造后：`SEARCH main.jobs USING INDEX jobs_tenant (tenant_id=?)；USE TEMP B-TREE FOR ORDER BY`

### predictionJoin

改造前：`SCAN p；SEARCH s USING INDEX sqlite_autoindex_sources_1 (id=?)；USE TEMP B-TREE FOR ORDER BY`

改造后：`SEARCH main.predictions USING INDEX predictions_tenant (tenant_id=?)；SEARCH main.sources USING INDEX sqlite_autoindex_sources_1 (tenant_id=? AND id=?)；USE TEMP B-TREE FOR ORDER BY`

### periodLookup

改造前：`SEARCH predictions USING INDEX prediction_key (source_id=? AND year=? AND issue=?)`

改造后：`SEARCH main.predictions USING INDEX predictions_tenant_period (tenant_id=? AND source_id=? AND year=? AND issue=?)`

### settingsJoin

改造前：`SCAN p；SEARCH r USING INDEX sqlite_autoindex_settings_1 (key=?) LEFT-JOIN`

改造后：`SEARCH main.settings USING INDEX settings_tenant (tenant_id=?)；SEARCH main.settings USING INDEX sqlite_autoindex_settings_1 (tenant_id=? AND key=?) LEFT-JOIN`

### draws

改造前：`SCAN draws USING INDEX draw_key`

改造后：`SEARCH main.draws USING INDEX draws_tenant_period (tenant_id=?)`

派生表已被SQLite展开，没有MATERIALIZE；各私有表读取以tenant_id索引SEARCH，逐期查询命中(tenant_id,source_id,year,issue)，LEFT JOIN两侧都受租户限制，未退化为跨租户全表SCAN。

需要保留的限制：全历史统计本来需要读取本租户历史；jobs_tenant虽限制租户，created_at排序仍需临时B树，66,303条日志的本租户索引遍历仍存在。不能把SEARCH说成只读80条，也没有为了这轮测试擅改旧迁移或新增生产索引。

复现：先从0535786在隔离worktree构建Linux目标，再执行 `node scripts/benchmark-tenant-runtime.mjs <旧版server.js> dist-linux/server.js outputs/report.json`。脚本只创建临时合成库和本地5297/5298端口，所有外部传输由测试夹具替代。
