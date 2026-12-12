# DOT · 源码研究

> DOT 独立研究成果
> 研究者：Dot
> 研究基线：Nexa 153 Stable
> 基线 Commit SHA：`c3a9dc371bd8ec593c9db4d6177c0582260be165`
> 研究时间：2026-12-12（UTC+8）
> 实际参考源码：Nexa 153（上列）；Nexa 154 对照 `365134fefd1f4e3b5d549550d7ae7cd2ef32994a`；Pi `e029fe4c21d86dd47947e925aac775eab91bb0bd`；OpenCode `ea5c269094dd28e5269497f21c37d666747f0b41`；OpenAI Codex（公开上游）`640a5d9e2442628656617620ff45059c2c2aacc2`；Agnes Harness `6018153bf2f510747b20ed091205cc8cecf85c14`；Agnes Models `8cce32ecb961f4c022ca9db7f9c52b77b3dfe104`；DeepSeek Harness `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87`。定位与许可证见 DOT_AGENT_RESEARCH.md。
> 实际模型：Dot 主线程型号未公开可核实；源码、协议与基线三个内部子代理均为 GPT-6.3 Astra / persistent。未启动独立 Work/Codex 任务、未购买 Credits。

## 153 真实起点

- 153 是发布的 149 恢复树，加上 151 检索选择性移植，详见 [153 开发日志](https://github.com/C666249/Nexa/blob/c3a9dc371bd8ec593c9db4d6177c0582260be165/dev-logs/nexa-stable153.md)。保留模糊候选、真实提醒上下文、回读和原生权限检查。
- [通信](https://github.com/C666249/Nexa/blob/c3a9dc371bd8ec593c9db4d6177c0582260be165/ui/nexa-agent-client.js#L62-L118)：有严格 UTF-8 和流式格式检查，但请求只发送 messages，读取 content，不支持供应商结构化 tool_calls。原生结果与自由文本不能共用同一个纯文本解析入口。
- [Work](https://github.com/C666249/Nexa/blob/c3a9dc371bd8ec593c9db4d6177c0582260be165/ui/nexa-agent-work.js#L38-L99)：2–12 步预生成，按 done.length 前进，步骤非 ok 即失败；模型不会因为某个辅助读取无结果而自然改计划。实际真机失败序列需要录制；这不是对 154 真机故障唯一根因的宣判。
- 154 仅作为对照：`365134fefd1f4e3b5d549550d7ae7cd2ef32994a`；六个 Agent 脚本较 153 加 493 行、减 90 行。官方日志记录 transport、target、Work、撤销的选择性移植，不足以区分用户反馈分别来自服务端还是某个补丁。禁止整体迁移。

## 资料首轮核实

- [Agnes Harness 适配器](https://github.com/AgnesAI-Labs/agnes-harness/blob/6018153bf2f510747b20ed091205cc8cecf85c14/packages/ai/src/adapters/pi/providers/agnes-ai.ts)：地区端点、Pi 描述、max_tokens 和默认不假设 reasoning。配置代码不等于现场可使用或免费；Apache-2.0 + NOTICE。
- [Agnes 官方示例](https://github.com/AgnesAI-Labs/AgnesAI-Models/blob/8cce32ecb961f4c022ca9db7f9c52b77b3dfe104/examples/python/agent_workflow.py)：证明官方描述支持 Chat Completions 调用与带 ID 的回灌，不是底层服务端实现。示例模拟工具成功、未知工具无结果，不照搬。未见根 LICENSE，仅参考。
- DeepSeek [工具调用](https://api-docs.deepseek.com/guides/tool_calls/)与[思考模式](https://api-docs.deepseek.com/guides/thinking_mode/)明确区分调用声明、工具消息和推理字段；按所选真实模型/思考模式验证，不把 OpenAI-compatible 当作等价。无真实凭据联调。

## 已固定的源码对照与取舍

| 对象 | 源码版本 / 许可证 | 读过的机制 / 为什么采用或不采用 |
|---|---|---|
| Pi | `e029fe4c21d86dd47947e925aac775eab91bb0bd`，MIT | [Agent loop](https://github.com/earendil-works/pi/blob/e029fe4c21d86dd47947e925aac775eab91bb0bd/packages/agent/src/agent-loop.ts#L250-L307) 截断拒绝整批，使用 finishTurn 决定续轮；[durable tool](https://github.com/earendil-works/pi/blob/e029fe4c21d86dd47947e925aac775eab91bb0bd/packages/durable/src/harness/tool.ts#L224-L293) 先存意图，仅在旧/新策略都安全时可重放。采用设计，不引入 Node 运行时。已有参数宽松转换、普通 hook 可更改已验参数的反例，见实验。 |
| Pi AI | 同一提交，MIT | [Chat Completions 实现](https://github.com/earendil-works/pi/blob/e029fe4c21d86dd47947e925aac775eab91bb0bd/packages/ai/src/api/openai-completions.ts#L570-L627) 按工件索引分片拼接；不能在 toolcall_end 就派发，整个 batch 未终结仍可能截断。可评估单独 schema 模块（含 TypeBox 归属），当前原型不复制任何代码。 |
| OpenCode | `ea5c269094dd28e5269497f21c37d666747f0b41`，MIT | [模型循环](https://github.com/anomalyco/opencode/blob/ea5c269094dd28e5269497f21c37d666747f0b41/packages/ai/src/loop.ts#L19-L87) 工具错误带原 ID 回灌，截断不派发；[验证](https://github.com/anomalyco/opencode/blob/ea5c269094dd28e5269497f21c37d666747f0b41/packages/ai/src/tool-runtime.ts#L89-L130) 区分输入和执行器输出错。借 Error 分类；不采用任意并发写、交互 runner 抢先执行及长达一小时的 retry 窗口。 |
| OpenAI Codex（仅公开上游） | `640a5d9e2442628656617620ff45059c2c2aacc2`，Apache-2.0 + NOTICE | [工具注册](https://github.com/openai/codex/blob/640a5d9e2442628656617620ff45059c2c2aacc2/codex-rs/core/src/tools/registry.rs#L1004-L1106) 审批等待后再检查取消，区分 blocked/failed/aborted/completed；[历史规范化](https://github.com/openai/codex/blob/640a5d9e2442628656617620ff45059c2c2aacc2/codex-rs/core/src/context_manager/normalize.rs#L92-L137) 协议补占位不证明业务没执行。保留事件/权限边界思路，不引入 Rust/Tokio 或桌面工具。 |
| DeepSeek 官方 Harness | `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87`，MIT | [translate.ts](https://github.com/deepseek-ai/deepseek-harness/blob/bb6cdc38265d7e445b9ae6e18ff025cc918a9b87/packages/llm/llm-deepseek/src/translate.ts#L127-L193) 采用 Messages 协议、完整 block + terminal 才交付。第一版只处理 Chat Completions，吸收完整终态校验，不引入第二协议。 |
| Agnes Harness | `6018153bf2f510747b20ed091205cc8cecf85c14`，Apache-2.0 + NOTICE | [探针](https://github.com/AgnesAI-Labs/agnes-harness/blob/6018153bf2f510747b20ed091205cc8cecf85c14/packages/ai/src/adapters/pi/probe.ts#L30-L115) 可以判断收到结构化调用与 usage，不能证明工具回灌成功。建议另加无业务权限的二轮随机值 canary；不移植插件/设备平台。 |
| AgnesAI Models | `8cce32ecb961f4c022ca9db7f9c52b77b3dfe104`，未见根 LICENSE | 文档/样例参考，不复制。 |

## 供应商差异

- **DeepSeek**：153 的 [modelFor](https://github.com/C666249/Nexa/blob/c3a9dc371bd8ec593c9db4d6177c0582260be165/ui/nexa-agent-client.js#L3-L6) 多数 DeepSeek 请求落到 `deepseek-chat`，[官方退役公告](https://api-docs.deepseek.com/news/news260424/)给了退役时间，不应再默默回退到此旧名。修复前先核实手机真实选择与网关；本研究不能证明这就是所有历史失败的原因。默认候选 `deepseek-flash` 非思考，`deepseek-v4-pro` 或思考模式需要对照实际服务与成本。Think + tools 按 [官方约定](https://api-docs.deepseek.com/guides/thinking_mode/)在同一 provider/task 有界、临时地回传所需 `reasoning_content`，不进入显示、日志或持久化；若超预算，结束该线并从实际回执重建请求，不无声截断推理 transcript。禁用强制选工具；strict beta 不默认开启。可按 [官方价格页](https://api-docs.deepseek.com/quick_start/pricing/)现场核验。
- **Agnes**：优先实际可用的 Flash，参考 [国际](https://agnes-ai.com/zh-Hans/docs/agnes-30-flash)与[中国](https://agnes-ai.cn/zh-Hans/docs/agnes-30-flash)文档。地区端点和密钥绑定，不因类似域名或老配置自动把密钥转给另一个域。公开样例、开放计划、仓库内部报价字段都不能证明这个账号永久免费。未证实与 DeepSeek 一样需要 reasoning echo 或 schema strict；按模型/路线实测并版本化 profile。
- 两家共用 request/decoder，不共享“供应商能力猜测”。最好用真实官方 SDK 或服务的无密钥夹具确认格式，再经用户确认做二轮只读网关探针；二轮使用随机回执，避免模型复述一开始就见过的值。
