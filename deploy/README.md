# Linux 独立部署

**2026-12-13窗口B准备：固定新标签tenancy-v1.0.4，保留生产采集78c1004/f7eadd1及杀肖组合统计11477d5/3cbe1fc、头部N栏a8436f6/f8e67a4。A7真机已由用户确认通过。12月15日（周二）20:00代码冻结，之后只修bug；12月17日（周四）14:00计划上线，仍需真实自动续期证据、清单确认及先发部署计划后明确回复“同意部署”。本轮仅准备，生产未迁移。**

最新清单：[窗口B逐条命令](TENANCY-WINDOW-B.md)，变更：[V1.0.4](TENANCY-V1.0.4.md)。下方旧标签、状态与验收数均为历史。

**2026-12-12上线准备：新固定标签tenancy-v1.0.1，发布分支保留release/tenancy-v1.0.0，已合入生产78c1004和f7eadd1。窗口B计划2026-12-17（周四）14:00，须真实自动续期一次、APK真机通过及负责人确认逐条清单；准备工作不部署或迁移生产。详见[窗口B清单](TENANCY-WINDOW-B.md)。下方旧状态为历史。**

**六阶段已审阅，生产未上线。** 只从`tenancy-v1.0.0`构建，目标目录`/opt/period-observer/releases/tenancy-v1.0.0`。见[发布提交清单](TENANCY-RELEASE.md)、[上线检查与回滚](TENANCY-RUNBOOK.md)、[IP证书和Android过渡](TENANCY-HTTPS.md)。仍须先完成IP证书试申请及真机验收，确定维护时间后另行授权；下方旧进度为历史。

**阶段6待审，生产未上线。** 阶段5与CSV补正已审阅。已完成实际生产副本迁移/TLS/默认租户tick/加密快照回滚演练，以及全库原启用状态的完整私有清单和本机离线命令。详见[阶段6文件、实测和限制](TENANCY-STAGE6.md)、[上线回滚手册](TENANCY-RUNBOOK.md)、[HTTPS与Android](TENANCY-HTTPS.md)。生产就绪标记没有写入。下文较早进度是历史。

**当前进度：阶段5待审，未上线。** 调度补正180d66d、阶段4的2c98a96已由用户审阅通过；CSV安全补正已独立提交a7dfa08。新增加密备份/导入页面、全库及单租户OBSENC01流式归档、新租户原子导入并暂停计划，见[阶段5文件清单、测试和限制](TENANCY-STAGE5.md)、[CSV补正](TENANCY-CSV-REVIEW.md)。阶段6尚未完成，生产不部署、不迁移，就绪开关不开放；下文较早进度段落为历史。

**多租户阶段4（待审，未部署）**：调度公平性补正180d66d已推送，阶段4提供权限矩阵、租户视角、全部租户只读列表与带租户列CSV。详见[阶段4文件与验证](TENANCY-STAGE4.md)、[调度补正](TENANCY-SCHEDULER-FAIRNESS.md)。阶段5加密产品备份及阶段6最终升级验收尚未完成，生产不部署、不迁移，就绪开关不开放。以下阶段3及更早段落保留为历史。

**阶段3已接入，待审且不部署生产**：[逐租户调度交付](TENANCY-STAGE3.md)。阶段2审阅修正为9cabf39；实际上线仍需完整界面、产品备份和最终升级验收。Linux生产构建同时检查环境开关与platform_state全部六阶段accepted标记，未齐备时HTML/API统一503；迁移工具不会自动写就绪标记。

**阶段2历史交付**：[后端接入、文件清单与测试](TENANCY-STAGE2.md)，[全部API权限矩阵](TENANCY-STAGE2-ROUTES.md)。当前状态以上方阶段3为准；完整界面和加密产品备份未交付，升级库默认保持关闭。

**预检工具已补默认值固化**：隐式计划及默认历史地址纳入检查，Linux0010只插入默认租户缺失键。[清单与验证结果](TENANCY-IMPLICIT-DEFAULTS.md)。旧af8c107工具包不包含此项，应换用新版。

升级演练前先运行[只读预检](TENANCY-PREFLIGHT.md)：`--precheck`不创建备份、不写数据库，报告结构与现有网址的SSRF问题。后续阶段尚未齐备，不能直接升级生产。

**多租户升级暂不执行**：后端和逐租户调度已接入，完整前端、产品备份与最终验收未完成。不要对生产库执行0009，也不要直接用旧程序打开升级库。完整版本上线必须先配置 HTTPS，再按“加密备份 → 副本演练 → 迁移 → 隔离验证”的顺序操作；所有会话（含 Android）须重新登录，回滚将丢失备份后的写入，并保留7天观察期。基础迁移说明见 [TENANCY-STAGE1.md](TENANCY-STAGE1.md)，当前状态以阶段3交付为准。Sites/Workers 不执行此迁移。

Ubuntu 24.04 和 Rocky Linux 9.x 可直接使用 [发行版部署脚本与操作步骤](INSTALL-UBUNTU-ROCKY.md)，包含系统检查、Node 安装、源码构建、Nginx、systemd、每分钟定时器和更新备份。下面保留手工部署及资料迁移方法；自动脚本使用 `/opt/period-observer/current/` 版本目录，手工示例使用平铺目录，操作时选定一种方式。

本系统提供两个构建目标：原 Sites 托管版本保留现有登录外层和发布流程；Linux 独立版本使用系统用户名、密码、SQLite 和系统定时器，不需要 ChatGPT 登录。

## 构建

需要 Node.js 24.19 或更新的 24 LTS 版本，使用内置 SQLite 和 WebSocket。在项目根目录执行：

```sh
npm ci
npm run build:linux
tar -czf period-observer-linux.tar.gz -C dist-linux .
```

仅部署生成的 dist-linux 内容，不要上传本地 outputs、测试数据库、.git 或开发环境文件。无需在 Linux 安装 Cloudflare 或 Codex。

## 安装与启动

1. 创建专用系统用户 period-observer；应用目录 /opt/period-observer 只读，数据目录 /var/lib/period-observer 归该用户写入。
2. 将构建包解压到 /opt/period-observer。复制 environment.example 为 /etc/period-observer.env，文件权限设为 root 可读及服务组可读（0640）。为两个密钥分别生成至少 32 字节随机值，例如 `openssl rand -hex 32`；不要使用示例占位内容。
3. HOST 保持 127.0.0.1。配置真实域名与 Nginx HTTPS，再设置 VINEXT_TRUST_PROXY=1、VINEXT_TRUSTED_HOSTS 为该域名。Nginx 示例只放进已有 HTTPS server 块，证书须自行配置。不要公开 3000 端口。无反向代理的本机测试不设置信任代理变量。
4. 将两个 .service 和 .timer 文件安装到 /etc/systemd/system；如 Node 不在 /usr/bin/node，修改 ExecStart。执行：

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now period-observer.service
sudo systemctl enable --now period-observer-tick.timer
sudo systemctl status period-observer.service
sudo systemctl list-timers period-observer-tick.timer
```

首次访问显示“创建主管理员账号”，输入环境里配置的初始化凭证后创建自己的账号。没有内置用户名或默认密码。已有用户后初始化入口关闭，建议移除 BOOTSTRAP_ADMIN_TOKEN 并重启。密码修改和管理员重置会使旧登录立即失效；停用和角色变化同样撤销会话。

SQLite 位于 DATA_DIR/observer.sqlite，启用 WAL，启动自动按顺序执行带版本记录的迁移。后续更新只替换应用文件，不覆盖 DATA_DIR。备份运行中的数据库应使用 SQLite 的在线备份工具；直接拷贝文件时先停止服务，并同时考虑 WAL/SHM。

## 从当前网站迁移资料

在当前网站“系统设置 → 迁移备份”导出 JSON，包含原文、版本、文件夹、开奖、回收站及账号的密码摘要，不包含有效登录会话。妥善保管。

先让新服务启动一次完成建库，然后停止服务，将备份复制到服务用户可读的私有位置。确保环境变量已设置：

```sh
sudo systemctl stop period-observer.service
# 以服务用户运行，并设置 DATA_DIR；路径须指向私有备份文件。
DATA_DIR=/var/lib/period-observer node /opt/period-observer/import-backup.mjs /private/path/backup.json
sudo systemctl start period-observer.service
```

导入只接受新建空数据库，拒绝覆盖现有资料。已有账号可用原密码重新登录；未创建账号的备份仍须首次初始化。暂时不要同时运行新旧采集器；确认 Linux 的采集、开奖和日志正常后，再由你停用旧云任务。

## 定时与核验

每分钟定时器通过独立后台密钥调用 /api/tick，不需要浏览器在线。每天 19:00、每 2 小时、每天 21:38 开奖等计划由数据库决定；所有业务时间按 Asia/Shanghai 计算，不依赖 Linux 主机时区。每个批次最多 8 个来源，存在剩余时继续调用。并发批次有数据库租约；重复开奖按年份期数去重。

自建资料默认每天北京时间21:45自动更新：n−k栏目追加可计算期数，手工杀码按实际开奖复核；开奖入库或更正时另有即时复核。该任务不受网页采集暂停和21:30停止时间影响，数据库保存每日执行状态，失败5分钟后重试，不需要另建cron或保持网页开启。

默认 21:35 截止，失败按来源和期数保存；来源暂停不补记失败。删除的来源暂停，恢复后也保持暂停，需要手动启用。删除原文保留墓碑，防止下一次自动采集恢复已删资料；回收站可主动恢复。

可用 `journalctl -u period-observer.service`、`journalctl -u period-observer-tick.service` 和网站运行日志排查。后台密钥仅在环境文件中保存，不写进浏览器、源码或日志。Node 版本已在本地生产模式验证；未连接你的 Linux 主机，systemd 和 Nginx 示例仍须在目标主机核对。
# 手机访问

手机访问原网站地址时，Nginx 会用临时跳转进入 `/m`，并保留当前栏目路径和筛选参数。移动入口与桌面端共用账号、资料和核验结果；API、静态文件和已有 `/m` 页面不参与跳转。平板和桌面浏览器保持原入口，窄屏仍可使用自适应布局。

Ubuntu 24.04 与 Rocky Linux 9 的安装、更新脚本都会生成手机跳转规则。自行管理 Nginx 时，在 `http` 层只引入一次 `mobile-routing.conf`，并参考 `nginx.conf.example` 中的页面跳转和反向代理配置；修改后先运行 `nginx -t` 再重载。
