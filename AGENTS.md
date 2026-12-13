# AI 开发入口 · Personal Agent Harness 0.3

先读目标应用，再选要移植的机制。PAH 管理目标、协议、授权和证据；[FMV](https://github.com/C666249/FMV) 管理视觉表达。两者都不能替代业务接口。不要把 Node 参考代码直接注入 WebView，也不要因为这里有成功案例就宣称目标 App 已实现。

## 启动顺序

1. 读 [首页](README.md)、[0.3 公开接口与迁移](docs/portable.md)、[三本账与历史契约](docs/contract.md)、[0.2 运行时](docs/runtime.md)、[交互协议](docs/interaction.md)和[本版证据](REVIEW.md)。[两份独立研究](research/README.md)留作追溯；有冲突时，以目标版本源码、复现实验和用户当前授权为准。
2. 在目标项目记录分支、HEAD、包名、数据结构、已有发布及验收口径。找到实际的用户入口，沿发送请求、工具注册、最终执行业务、落盘、回读、卡片渲染和恢复逐步跟踪。检查网页与内置资源是否双份。只读阶段不要动生产数据。
3. 先填[接入卡](docs/adoption.md#card)。从一个可观测的目标起步：例如“排下第三首，不能中断当前播放”。建立至少一个正确例、一个错对象/假成功例、一个结果未知例。复现失败再改。
4. 本仓库需要 **Node 24**，无 npm 依赖，无需模型密钥。在根目录运行：

```sh
node --test test/*.test.cjs
node examples/demo.cjs
node --test test/context.test.cjs test/recovery.test.cjs
```

历史 Nexa 159 回放另需含固定提交的 Git 克隆，见[回放步骤](cases/nexa-159.md#replay)。不在普通 CI 中暗中下载或调用任何其他 App。

## 0.3 接入检查

- 从 [index.d.ts](https://github.com/C666249/Personal-Agent-Harness/blob/main/index.d.ts) 确认公共接口。工具层是同步预检与核验、可异步执行，不要把异步回读直接塞给同步 API。异步逆操作用 undoMany + reconcileUndo。旧检查点只在下一次正常保存升级。
- 事务内不同 JSON 对象可先试 records.write / exactGoal。**先**核验提案和授权，执行后**再**用独立要求对照回读。不可从写入结果倒推用户目标。非事务远端、播放器、闹钟和自由文本质量需另写验收器。
- Node 24 + TypeScript 5.9.3：用 `npm run test:package` 做已安装包的类型、正反向执行验收。Android 用 [独立测试宿主](docs/portable.md)；真实 CPU 模型另跑[固定版本实验](evaluations/live-model-qwen3.md)。三条链路的结果不要混作一次真机验收。

## 接口怎么落地

- **模型提案**：从 [chat.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/adapters/chat.cjs) 与 [wire.test.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/wire.test.cjs) 对照请求、原生调用、回填与异常终止。新增服务商单独探测，不得在原生失败时从正文提取写入命令。端点和凭据由宿主配置；禁止模型指定。多媒体和记忆外发单独授权。
- **目标**：单步可直接 `start`。复杂任务需要模型提案时用 `planTask`；`accept` 由宿主根据用户原文与可信约束审核，重建有依赖的效果列表。禁止直接返回未经核验的模型参数。`expand` 只能追加真实结果产生的要求，不可删减原目标；`assess` 须用独立条件判定。
- **工具**：按 [Registry.add](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/registry.cjs) 和 [host.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/host.cjs) 注册。描述参数、结果、读写、风险、确认、可取消性、可用条件、可纠错错误。`prepare` 只读，回查对象和版本，必要时给出选择。写入必须预留操作号，业务端支持唯一幂等记录、条件写、`verify` 与 `reconcile`。没有可靠逆操作就不要声明 `undo`。
- **交互**：原生 UI 从 `engine.view` 读取投影。用户事件绑定任务、对象、面板 ID 和版本，走 `run(id,{event})`。选人或选歌不产生写权限；历史回放不能触发操作。试跑 [followup.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/followup.cjs)。
- **证据**：不要以 HTTP 200、模型文字、工具返回 true、界面打勾或“歌曲存在”判定目标完成。在业务端再次读取目标、版本、字段、顺序和禁止改变项。写入不明先 `reconcile`，缺证就停；撤销要重新鉴权、逆序检查依赖和当前版本，再读回。
- **存储与权限**：迁移时换掉 [SQLite 示例](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/store.cjs)，使用应用已有的原子事务/版本机制。使用独立作用域、可信身份和会话。私密文档、密钥、原始模型报文不进入遥测。参考库未加密，演示只使用合成数据。

## 合入前

- 当前 App 的播放/通知/原始记录、旧卡片与用户历史要有回归验证；签名、升级通道和既有权限不能被顺带改动。
- 把 V0.2 的反例迁到生产函数或设备测试。记录分支 SHA、命令、环境、成本上限、失败与修复、未验项目。分开报告离线替身、真实模型、设备、用户验收，不能相加冒充覆盖率。
- 在本仓库新增结论时，补来源、版本、适用边界、正反例和在线入口。保持 `research/originals`、历史案例、旧链接及散列测试不变；更新 [变更记录](CHANGELOG.md) 和 [交叉审核](REVIEW.md)。不要为通过测试而绕过权限或证据检查。
