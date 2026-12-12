# 杀肖组合统计

入口：PC、手机与 Android 网页中的「统计排行 → 杀肖组合统计」。

## 使用

点击「新增杀肖统计」，设置名称、年份、选取位置（头部/底部）与栏目数（1–12，支持分别创建头部2/3/4栏、底部2/3/4栏等方案）。每个年度可以保存独立方案，最多20个。创建后展示全部历史统计及逐期明细；支持结果筛选、输入页码、编辑、重新统计和删除统计方案。

只使用「自创杀肖汇总」当前纳入的 n−k 栏目，沿用同一排序函数：当前连对降序、历史正确率降序、名称；完全同名同统计时按ID稳定排序。每期选择头部N个或底部N个栏目，不固定某几个n−k。第n期选取只使用小于n的独立开奖结果，不使用第n期及以后的结果。首次无前期依据时不计正确率。

所选N栏预测的杀肖合并去重：例如选3栏但两栏都杀虎，实际为2个不同杀肖，不补选其他栏目。对应号码取这些栏目的当期对照；对照缺失或冲突则提示待补，仍可用独立实际生肖判断。开奖生肖未命中所杀集合为正确，命中为错误。

正确率=正确期数÷(正确期数+错误期数)，错误率同一分母。资料不足、历史开奖或特码生肖缺失、待开奖都不计入分母。最近正确/错误为最新已核验期号。开奖更正后，下次读取或「重新统计」会刷新该期核验和随后各期的选取。

方案新增`position: top | bottom`字段，新建默认头部3栏。旧方案缺少字段时继续取底部；旧客户端编辑时未传位置则保留原位置，非法位置拒绝保存。切换位置后实时回算历史，方案间互不影响；排行排序及成员范围不变，无需数据库迁移。

## 历史与数据保留

这是按当前统计成员、当前 n−k 规则和现有历史开奖逐期回算，不能声称是当时已留档的预测，也不是下一期概率估计。后续修改自创规则、排行成员或历史开奖会影响回算结果。不会写入或覆盖原始自创资料、采集原文、开奖、组合、模拟和计划；无独立推送或外网请求。

方案保存在租户私有设置 `rankingZodiacPlans`，带整体revision防止并发覆盖；GET完全只读，结果实时派生，不新增调度任务或数据库迁移。新租户没有方案。全库/单租户备份会随其他私有设置保留它。删除统计仅移除该方案。

## 权限与验收

| 接口 | 权限 | 测试 |
| --- | --- | --- |
| `GET /api/ranking/zodiacs` | ranking.view | ranking-zodiac.integration.mjs、HTTP-GET-ranking/zodiacs |
| `POST /api/ranking/zodiacs/save` | ranking.edit | 同上；HTTP-POST-ranking/zodiacs/save |
| `POST /api/ranking/zodiacs/delete` | ranking.edit | 同上；HTTP-POST-ranking/zodiacs/delete |
| `/?view=ranking-zodiacs`、`/m?view=ranking-zodiacs` | ranking.view | 同上直接路由负向测试 |

传统单租户沿用登录/操作员/只读校验。Linux多租户使用服务端租户上下文、现有统一数据适配器；他租户方案ID返回404，普通用户伪造租户字段/请求头被拒。只读用户能查看而不能保存、删除；平台只读写入租约规则保持现状。

```sh
node --test tests/ranking-zodiac.test.mjs tests/ranking-summary.test.mjs tests/ranking-selection.test.mjs
node --test tests/ranking-zodiac.integration.mjs
node --test tests/tenant-http.integration.mjs
```

集成测试需先 `npm run build:linux`，仅使用隔离数据库及本地5298端口，没有真实采集、推送或生产更新。
