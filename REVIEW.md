# 0.3 交叉审核 · 证据能证明到哪一步

基线 [9e26054](https://github.com/C666249/Personal-Agent-Harness/commit/9e260547784876db67f0565903e10c21b6d88f28) → [0.3 功能提交 7a19f01](https://github.com/C666249/Personal-Agent-Harness/commit/7a19f01d5937c3a919a73f7d9bf5e51ce8d0cc49)。[接入和复跑说明](docs/portable.md) · [核对文件差异](https://github.com/C666249/Personal-Agent-Harness/compare/9e260547784876db67f0565903e10c21b6d88f28...7a19f01d5937c3a919a73f7d9bf5e51ce8d0cc49)

| 证据 | 验证了什么 | 不能证明什么 |
| --- | --- | --- |
| [Node CI](https://github.com/C666249/Personal-Agent-Harness/actions/runs/49070190016/job/150941724517) | Node 24，97 项离线通过，含 16 项新增行为测试；四个合成应用。包在新目录离线安装、TypeScript 5.9.3 严格编译、执行写入与撤销通过。 | 并非 97 个真实在线场景，包未发布到 npm。 |
| [Android 验收](https://github.com/C666249/Personal-Agent-Harness/actions/runs/49070190065/job/150941724755) | Android 16 x86_64，WebView 133.0.6943.137，进程 1909 / 2346 / 2615 / 2722。真实点击、SQLite 事务、强停、对账、只补一步、两步逆序撤销、冷启动复核均通过。 | 模型为替身；不是实体机、生产端口、通用网页沙箱或性能测评。 |
| [Qwen3-1.7B 实验](evaluations/live-model-qwen3.md) | Linux CPU 的真实推理与原生函数调用。明确 0.35：两次调用、一次写入，读回 0.35 rev2。相对增加：4 次请求，错误提议 0.20 被拒，0 写入，0.20 rev1，partial。 | 后者没有完成目标。不是 Android 端推理、DeepSeek / Agnes 联调，也不是准确率评测。 |

### 对应实现与反例

- `runtime/engine.cjs`、`interaction.cjs`、`checkpoint.cjs`、`store.cjs`：检查点惰性迁移、分页、TTL、撤销与恢复。0.2 的同步对账在判断逆操作证明时把 Promise 当作真值；现有同步调用只接受严格 true，异步接口等待实际完成。重点查 [test/continuity.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/continuity.test.cjs) 的 4 组 false / reject 反例：预留、逆操作已发生、核验未通过、重新创建引擎、显式对账，不重发逆操作。
- `runtime/records.cjs`、`examples/host.cjs`：抽出同库单记录事务工具和独立目标判定。账本与目标谁提供、谁复核？检查故意写入 0.88 而目标是 0.55 的 goal_gap 反例。目标回读只能发现错写，不能替代写入前鉴权和预检。
- `runtime/registry.cjs`、`adapters/chat.cjs`：数值范围和独立模型配置；检查 NaN、越界、非法 profile、文本模型被请求调用工具、恢复时配置变化。原有内置 profile 的任务键不变。
- `runtime/common.cjs`、`platform.cjs`、`context.cjs`、`planner.cjs`、`scripts/bundle-webview.cjs`：隔离 Node 依赖，使用明确模块清单。核对 [Android 宿主](https://github.com/C666249/Personal-Agent-Harness/tree/main/examples/android) 的 AndroidManifest.xml、Fixture.java、exercise.js、build.sh、accept.sh 和 `.github/workflows/android.yml`，尤其审查本地页面可信边界、事务前置条件与新旧进程之间实际持久化的值。
- `index.cjs`、`index.d.ts`、`package.json`、`scripts/package-smoke.cjs`、`.github/workflows/core.yml`：公开接口与安装验证。另有 `examples/live-model-probe.cjs`、`evaluations/live-model-qwen3.md` 供单独启用。首页、AGENTS、CHANGELOG、REVIEW、docs/runtime.md、docs/portable.md、_layouts/default.html 更新入口与范围，未改两份原文、归档许可或历史测试。

复核命令：`npm test`、`npm run demo`、安装 TypeScript 5.9.3 后 `npm run test:package`。设备与真实模型另按上表链接运行，不默认下载模型。不把多个环境的结果累加。下一步优先验证受权的线上供应商、实体设备进程回收，以及相对数值意图如何交由受控工具计算。普通 verify / reconcile 仍需同步，分布式事务、自动语义真值和所有厂商协议均不在本版承诺内。

---

## 原 0.2 交叉审核 · 历史记录

**建议先查两件事：谁定义“做对了”，以及进程退出后什么证据足以阻止重复写入。** 0.2 的验收单位是本仓库的 Node 参考系统，不是各个 App。基线 [e5610b3](https://github.com/C666249/Personal-Agent-Harness/commit/e5610b3c01b6e13a57c8f41508e3a2ac4f685a64)；目标应用的固定 SHA、选择依据见[版本对照](docs/evidence.md)。

## 01 · 改动清单及审查入口

完整历史下可执行 `git diff --name-status e5610b3c01b6e13a57c8f41508e3a2ac4f685a64 HEAD`。仅本仓库变更。旧 [lib 检查器](lib/gates.cjs)、cases、research 原文与既有测试未替换。

| 文件 | 状态、重点与核查点 |
| --- | --- |
| [adapters/chat.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/adapters/chat.cjs) | 参考实现 + 离线协议测试。`parse/decode/pair` 检查重复键、字节分片、终态、ID；`adapter/probe` 看 HTTP 封装与无业务回路。不是在线兼容性证书。 |
| [runtime/engine.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/engine.cjs) | 实现 + 离线验证。精读 `planTask`、`inspectFile`、`#execute`、`#complete`、`run`、`reconcile`、`undo`。核查拒绝、条件写、提交与对账之间是否会越权、漏项或多写。 |
| [runtime/planner.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/planner.cjs) · [runtime/registry.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/registry.cjs) | 实现 + 专项测试。工具菜单只含可用效果；模型只提案，宿主重建已接受目标。Schema 是严格子集，不是通用 JSON Schema 引擎。 |
| [runtime/context.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/context.cjs) · [runtime/store.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/store.cjs) | 实现 + 离线验证。紧凑历史、来源、检索、单次授权、版本、CAS 和事务。使用 Node 24 自带 SQLite，不是 Android 绑定。 |
| [runtime/interaction.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/interaction.cjs) | 状态协议 + 载荷测试。选择、批准、取消、恢复、过期和历史投影；不是成套原生渲染器。 |
| [examples/host.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/host.cjs) · [examples/apps.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/apps.cjs) · [examples/demo.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/demo.cjs) · [examples/followup.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/followup.cjs) | 参考宿主与实跑样例。重点对照 `expected`、实际保存值和 `assess` 三者的数据来源；目标提示是合成的。 |
| [test/wire.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/wire.test.cjs) · [test/edge.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/edge.test.cjs) · [test/planner.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/planner.test.cjs) | 7 + 8 + 4。流/JSON 终止、原生配对、异常、动态只读、预算、非法或不完整提案。 |
| [test/runtime.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/runtime.test.cjs) · [test/recovery.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/recovery.test.cjs) | 19 + 10。四域业务变化、错对象、信号中断、恢复、冲突、回读、任务终态。 |
| [test/context.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/context.test.cjs) · [test/privacy.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/privacy.test.cjs) | 7 + 2。长上下文、语义评分接口、跨轮选项、版本与授权边界、独立文件传输后不回放。 |
| [.github/workflows/core.yml](https://github.com/C666249/Personal-Agent-Harness/blob/main/.github/workflows/core.yml) | push / PR 执行 Node 24 离线测试与演示，不使用密钥或连接业务端。 |
| [README.md](README.md) · [AGENTS.md](AGENTS.md) · [CHANGELOG.md](CHANGELOG.md) · [REVIEW.md](REVIEW.md) | 首页更新；新增开发入口、版本记录和本文。 |
| [docs/runtime.md](docs/runtime.md) · [docs/interaction.md](docs/interaction.md) · [docs/evidence.md](docs/evidence.md) · [_layouts/default.html](https://github.com/C666249/Personal-Agent-Harness/blob/main/_layouts/default.html) | 新增运行说明、交互约定、版本依据；更新原有移动端导航，保留旧路由。 |

## 02 · 可复验结果

Linux 云端隔离目录，Node **24.24.0**，免第三方 npm 依赖；进程退出测试需要可写的系统临时目录。命令在 PAH 根目录运行：

```sh
node --test test/*.test.cjs
node examples/demo.cjs
node --test test/recovery.test.cjs test/privacy.test.cjs
```

- **81 项通过，0 失败、0 跳过**：原 24 项（含两份原文散列）+ 新 57 项。四个离线演示均按预期退出：Nexa、Lunaxy、学习样例为 verified；日记为 scope_verified，不将保存稿件等同于语义质量合格。独立检查见[运行时](docs/runtime.md)。
- [首次功能分支 CI](https://github.com/C666249/Personal-Agent-Harness/actions/runs/49004045549) 对应 [886891a](https://github.com/C666249/Personal-Agent-Harness/commit/886891aed027024fc22f0d45c197d804e7e2be52)，当时是 **79 项**，不含后来的两项文件隔离测试。请按交付 SHA 复核[最新工作流](https://github.com/C666249/Personal-Agent-Harness/actions/workflows/core.yml)，不要借用旧绿勾。
- **实际遇到的失败**：最初错误题号与教师答案缺失共用不可恢复错误，导致第二次工具请求后过早结束。拆出 wrong_input，对错题号允许按配对回执纠正，未提供标准来源则仍停止。请求体超额曾归类为通用失败，现改为预算耗尽，物理发送数为 0。只读临时目录无法执行持久化试验，改用可写隔离目录重跑，未跳过用例。
- **故障注入**：子进程在真实 SQLite 业务提交前后以退出码 83 终止。提交后恢复只补歌单，队列版本保持 2；提交前即使用户手工改到相同值，仍缺唯一操作证据，不自动重试。不能据此声称跨云服务精确执行一次。

**文档检查**：本地按 Markdown-it + 原布局近似渲染，Chromium 138 测试 320、390、1024 三档宽度，各检查 11 个页面、回放展开及页面横向溢出；核对 135 个仓库内链接/定位引用。这个预览不是 GitHub 的 Jekyll 构建，线上状态须另查对应 Pages 部署，手机浏览器触感未验。

额外来源核对，各自在对应固定仓库根目录执行，不能和 PAH 合计：

```sh
# PAH 中：Nexa 159 的本地克隆须包含对应固定 Git 对象
node cases/replay-nexa.cjs ../Nexa

# Nexa 162 → 163，Bash 花括号展开
TZ=Asia/Shanghai node --test tests/{harness-work,harness-native,fusion155-wire,agnes156-wire,nexa-stable161-media-choice}.test.cjs
TZ=Asia/Shanghai node --test tests/{harness-work,harness-native,fusion155-wire,agnes156-wire,nexa-stable161-media-choice,nexa-stable163-visual-context}.test.cjs

# Lunaxy 157，Python 3.12.16、javac 25.0.5.1；首次需取得校验固定的测试 jar
python3 -B tests/V157NativeWireTest.py
```

结果：159 历史 54 项通过并复现 D1、D2；162 五组 64 项、163 六组 68 项通过；Lunaxy 通信夹具 6 组 PASS。均为固定源代码与替身端口。无在线服务商、真机、应用发布或费用对比。

## 03 · 哪些地方必须持保留意见

1. **身份来自谁？** 宿主必须认证、规范化并绑定稳定的 scope、actor、session、路由和主体；字符串相等并不验证账号。任务、记忆和业务记录按这些键隔离。绝不能把模型或 WebView 自报的 ID 当登录身份，或将历史卡片点击直接转为原生授权。
2. **哪些数据离开设备？** `references()`、`history.exportable`、摘要器、语义评分、`project` 和 `send` 都是宿主信任边界，**不是完整的数据防泄漏系统**。`inspectFile` 在单独的无工具请求内消费文件授权，拒绝工具提案；[两项测试](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/privacy.test.cjs)证明合成正文和回显不出现在后续消息、事件或任务检查点中。不能保证宿主主动把原文塞进提示、历史或日志时仍可拦截。普通任务参数、用户原文、业务前后值可能敏感；SQLite 未加密，逻辑删除仍保留旧版。不要用真实隐私数据试跑。
3. **何为正确目标？** `accept/authorize/expand/verify/assess` 都是业务策略。四个样例刻意固定日期、题目、参考值、模式和候选，模型替身经常照 `hint` 返回。它们能证明执行控制，不证明开放语义能力。检查[无预填工具参数的续问](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/followup.cjs)和插错位置的反例；不要把样例字段或词表搬进通用层。语义评分为可注入函数，无真实向量精度评测。
4. **如何恢复？** 一个业务对象多次变更时，旧回执可能失效；需版本链或业务聚合动作。未实现分布式锁、后台常驻、自动重放不确定写、迁移旧任务格式、数据库清理或异地恢复。可信宿主应保证任务单写者，并用服务端条件写与唯一 ID 做最后防线。进程退出时未完成的计划提案要重新审核，不能当批准结果。
5. **是否过度设计？** 旧 gates 和新运行时有意并存：前者固定历史判例，后者负责执行。没有新建通用服务或引入编排框架。当前复核会再次读取先前效果，任务规模变大可能接近平方开销；历史检索为线性扫描。先量实际成本，再考虑批量快照、索引与共享校验器。
6. **还没测什么？** 未验证真实 DeepSeek / Agnes 的账号、计价、文本和图片理解、端点变化、Android 进程/通知/音频、WebView 键盘与动画、双人同步。面板视觉和性能属规范。下一轮应在受控测试账号、合成数据和明确预算下做小规模供应商探测、设备回读和误改率测试，见[变更记录](CHANGELOG.md)。
