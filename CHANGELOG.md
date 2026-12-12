# 版本演进

## 0.2 · 从验收函数到可运行的循环

**基线**：[0.1 最后一个提交 e5610b3](https://github.com/C666249/Personal-Agent-Harness/commit/e5610b3c01b6e13a57c8f41508e3a2ac4f685a64)。这次新增的是一套离线可运行的参考系统，并未把新版写入任何手机 App。

| 0.1 保留 | 0.2 补上的部分 |
| --- | --- |
| 两套独立研究、三本账与目标反例 | [新版应用对照](docs/evidence.md)：Nexa 163、Lunaxy 157、Study Hub 与 FMV 的不同边界。原始文件、来源和校验值未改。 |
| 文字契约、完整报文示例 | [适配器](adapters/chat.cjs)：整包与 SSE、UTF-8 分片、多 ID 原序回传、终止判定、无业务 nonce 探测。 |
| 目标与证据检查函数 | [执行循环](runtime/engine.cjs)：原生计划提案、依赖、逐轮裁剪、参数纠错、成本上限、部分任务和独立目标判断。 |
| 选择不等于授权 | [结构化协议](docs/interaction.md)：11 类面板的数据与交互边界，真实面板回传、过期、历史和冲突验证。不是 11 套手机控件。 |
| 文件使用与历史隔离规范 | [上下文与记忆](runtime/context.cjs)：紧凑帧、可信记录引用、字组与可插拔语义重排、文件版本和单次无工具分析。 |
| 写入未知先对账的原则 | [SQLite 操作记录与回读](examples/host.cjs)，实际在业务提交前后退出进程，验证不盲重试；撤销检查依赖和版本。 |
| 固定 Nexa 159 与短队列样例 | [四域演示](examples/demo.cjs)及[跨轮续问](examples/followup.cjs)。不改旧路径，不要求迁移 0.1 的数据。 |
| 24 个基线检查 | 新增 57 个 Node 测试，共 81 个；GitHub Actions 对 push/PR 运行完整测试和四域演示。结果和未覆盖项见 [REVIEW](REVIEW.md)。 |

### 接入与升级

现有使用者可以继续读 [原契约](docs/contract.md) 或用 [原检查器](lib/gates.cjs)。若要迁移，先按 [AGENTS](AGENTS.md) 对照一条真实业务路径，替换本地样例的端口、可信目标和权限。0.2 不读写已有 App 数据库，没有自动迁移或默认在线请求。

### 下一阶段的候选工作

1. 建立获准、低预算的真实供应商小样本对照，测漏项、误改、成本、超时和切换兼容性。不要把离线替身的全通过当模型成功率。
2. 在一个独立 Android 测试宿主实现原生事务、任务恢复、通知回读和面板生命周期，再对 WebView 做键盘与长聊天实测。
3. 引入版本依赖链、敏感数据分区与受控销毁；对比 FTS 与轻量语义重排的召回率、误选、时延和本地资源开销。先有盲测集再改权重。

## 0.1 · 研究档案与判定标准

[原版首页](https://github.com/C666249/Personal-Agent-Harness/tree/e5610b3c01b6e13a57c8f41508e3a2ac4f685a64) · [原始档案](research/README.md) · [固定 159 复验](cases/nexa-159.md) · [短队列选择](docs/contract.md#music-wire)
