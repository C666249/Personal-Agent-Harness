# 运行时 · 从提案到证据

> 0.3 已增加安装包、可配置模型、版本迁移与异步多步撤销。见[最新接入说明](portable.md)。以下保留 0.2 核心契约。

**0.2 是能运行的参考实现，不是通用自动驾驶。** 模型提出下一步，宿主定义什么可以做、做完应看见什么。要迁移到新 App，首先换掉[四个样例中的业务判断](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/apps.cjs)，不要先换模型。

[开发入口](../AGENTS.md) · [交互与事件](interaction.md) · [版本依据](evidence.md) · [复核清单](../REVIEW.md)

## 一个真实可复跑的回合

Node 24，在仓库根目录运行下段脚本。它不碰你的播放器；替身只接收请求报文，真实 SQLite 在内存里改的是合成队列。把 `'y'` 换成 `'x'`，回读顺序也会变。

```js
const {setup,event}=require('./examples/apps.cjs');
(async()=>{
  const {engine,start,h}=setup('music');
  const id=engine.start(start);
  const first=await engine.run(id);
  console.log(first.status,first.card.choices,h.get('queue').value);
  const last=await engine.run(id,{event:event(first.card,'y')});
  console.log(last.status,last.verified,h.get('queue').value);
  console.log(last.events.map(x=>[x.seq,x.type,x.effect]));
  h.store.close();
})();
```

当前曲目 B，初始 `A B C D E`。查询得到两条同名候选。停在 `awaiting_input` 时队列没有变化。宿主选择 y 后，重新核对曲目、播放模式、原队列版本和插槽，落盘后另读 `A B C D y E`。再创建只包含 y 的歌单。若宿主实际把 y 插在 B 之后，哪怕接口回了正确 ID，也停在 `unknown`，不建歌单。见 [对应位置反例](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/runtime.test.cjs)。

## 哪些部分属于通用层

| 边界 | 参考代码可做 | 应用必须提供 |
| --- | --- | --- |
| 模型 | [Chat 适配器](https://github.com/C666249/Personal-Agent-Harness/blob/main/adapters/chat.cjs)：组包、流式解码、终态和配对、无业务能力探测 | 可信传输、端点、凭据、花费许可、模型版本与能力变化 |
| 任务 | [Engine](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/engine.cjs) + [Planner](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/planner.cjs)：选择下一步、依赖、等待、检查点、额度 | 用户原始目标、约束和权限，审核提案，定义目标达成条件 |
| 工具 | [Registry](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/registry.cjs)：声明、动态裁剪、参数与结果校验 | 对象身份、业务条件、执行、独立核验、恢复与撤销 |
| 数据 | [Context / Memory](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/context.cjs)：筛选、混合排序、版本、授权 | 可信资料、导出边界、保留策略、语义检索或摘要实现 |
| 持久化 | [Store](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/store.cjs)：同步 SQLite、条件写、短事务 | 原生事务、加密、应用生命周期、跨进程互斥或服务端幂等 |
| 显示 | [面板与事件投影](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/interaction.cjs)：状态，不是 HTML | 原生控件、无障碍、系统返回、真实点击、[动效映射](interaction.md) |

## 01 · 模型与应用的通信

宿主调用 `adapter({provider,model,route,send})`，其中 `send(request,{signal})` 返回标准 `Response`，**每次调用只做一次传输**。`route` 是稳定且不含密钥的路由/账号标识。不要在传输内部再隐式重试、重定向、改服务商或切账户，否则预算、隔离和审计都不成立。示例用 `Response.json` 与逐字节 `ReadableStream`。需在线验证时，先在获准的测试账号上做 `probe(model)`：只暴露空参数的随机回执工具，第二次请求须原样返回刚生成的 nonce。两次请求可能计费，不证明模型懂业务，也不提供长期有效的能力缓存。

| 参考配置 | 请求偏好 | 接收和回填 |
| --- | --- | --- |
| `deepseek` | 先 stream，示例关闭 thinking | SSE 须匹配语义终态且有 `[DONE]`。若仍返回回填字段，仅保留在该次执行的协议帧，不进 UI 或检查点。 |
| `agnes` | 整包 JSON | 可接合规 SSE；允许语义终态后的正常 EOF，不要求 `[DONE]`，不回填内部字段。 |

这些是从[固定源码与夹具](evidence.md)提炼的保守配置，不代表所有同名服务。0.2 不自动协商其他协议，不支持 Responses API、工具并发写或图片上传。切换 provider、model、route 后旧任务不能继续送给新模型；显式对账后另开任务、重新探测，不能把旧帧直接搬过去。

**完整一轮**：发 `messages + tools + tool_choice:auto`，只收 JSON 或 SSE。UTF-8 致命解码；按调用 index 重组名称和参数，拒绝冲突 ID、空洞、重复键、异常尾部、缺终态和不支持的结束。仅 `tool_calls` 能进入工具入口。`stop` 的正文不是写入指令。`pair` 要求原 assistant 调用与每个 `tool_call_id` 原序一一对应，拒绝缺项和乱序。下一轮需要时附上完整帧。等待交互后放弃未完成报文，凭宿主的已验证效果与用户选择重建上下文，不能重复派发旧帧。参见[完整报文例](contract.md#music-wire)。

## 02 · 语义理解、规划与动态循环

- **轻路径**：已明确目标和对象直接 `start`，不为展示计划多走一次模型。只读检索样例一次请求，不出现计划卡。
- **规划路径**：`planTask(input,{tools,accept})` 只暴露 `draft_plan`，不含业务执行入口。模型给出有序的 `{id,tool,intent,after}` 列表；宿主从用户原意独立检查缺失、偏离、读写和依赖，返回自己重建的计划。没有可信审核便停在 `needs_review`。参考[计划反例](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/planner.test.cjs)。新应用不能把 `accept` 写成恒等函数。
- **每轮**：只送依赖满足且当前可用的工具与 effect ID 枚举。全批先验；读可同轮按序执行，写、选项与确认独占一轮。授权在执行现场再查。可恢复错误带真实错误码回填；不可恢复效果标为失败，不阻断无依赖的其他项。`expand` 在核验后可追加受约束任务，与回执一同保存。不自动删除条件、不放宽原授权。
- **结束**：`done` 数等于计划数仍不够。重验每项，再由独立 `assess` 检查原目标。目标客观达成是 `verified / fulfilled`；仅证明保存、质量尚待判断是 `scope_verified / review_required`；漏条件是 `goal_gap`。零证据连续两次空报停止。同一输入连续无进展最多实际尝试两次，再次出现即 `stalled`。没有用正则从模型文字恢复动作。

**限额**：每任务默认 12 次物理模型尝试、24 个业务调用提案（含被拒的）、30 万请求字节、24,000 已知 token；单次上限 15 秒。上下文默认 12,000 UTF-8 字节，另计工具和请求包装。单请求默认 100,000 字节、响应 512,000 字节。`cost.missingUsage` 不是 0 token；只能知道已报告部分，服务商不返回用量时不能承诺金额。超限时不执行新动作。模型超时或上游 5xx 在一次 `run` 内合计允许一次额外尝试；401/403、429、断裂协议不自动重试。没有后台轮询。长时间等待由 UI 保存任务 ID 并显式恢复，异步超时不能强制打断同步阻塞代码。

## 03 · 上下文不是历史聊天的副本

[Context](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/context.cjs) 优先保留本轮目标、约束、可做事项和已核验对象。装不下必需项就拒绝请求，不裁掉禁止条件。先保留最新完整工具帧，再从同用户、会话、任务、未过期、可外发的用户消息里取最近两条和相关片段。可注入 `summary` 处理剩余记录；不默认调用付费模型。任何引用均非权限。`count` 可接 tokenizer，本地测试的 800 字节窗口不等于 800 token。

跨轮指代不靠上一句“已经做了”。`referencesFor` 只返回原任务中能再验的实体、版本和原核验时间，示例 5 分钟失效。`locate` 要求当前 actor、同一会话、最新版本，多个对象必须选择，唯一候选也不自动获得权限。[续问入口](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/followup.cjs)先检索，收到 empty 后换查询，再让用户选真实日期、上午/下午，最后对照旧提醒与预览改一次。重启后只续指定任务。

**模型慢与页面卡是两种问题。** 前者记录请求字节、调用次数、命中率、首包和结束耗时，按完整帧裁剪；后者测可见节点数、长任务、布局和 JS 堆。长会话应按可见窗口渲染、延迟挂载历史轨迹、批量更新滚动位置。不要为了缩短提示词删除业务记录，也不要把 WebView 卡顿说成模型限流。本库未做设备帧率测试。

## 04 · 记忆与业务数据库分开

| 资料 | 生存期与授权 | 选择检索方式 |
| --- | --- | --- |
| 任务状态、短期约束 | task 作用域，恢复须明确指定 | 当前投影、业务 ID、有效期 |
| 聊天 | 只送被标为允许外发的当前用户片段 | 最近项 + 本地字组 + 可选摘要 |
| 偏好、项目知识、经验、文件 | `Memory` 分 scope 与 actor；来源、版本、过期和删除分别表示 | 小库用精确命中和双字覆盖；有歧义让模型改写或提供语义分数 |
| 业务真相 | 待办、提醒、播放游标、答案、日记原文由 App 自有端口负责 | 宿主重新查 ID、版本和目标字段；不能以记忆副本代替 |

`rank` 取至多 4 个改写，默认 0.55 字组覆盖 + 0.15 完整包含 + 0.30 注入语义分（不提供则为零）。这是可测的工程起点，**不是训练出的通用权重**。精确/双字无需额外索引但每次线性扫库；本地 FTS 适合长文、需要索引更新和分词；语义重排适合低重合度表达，可能增加推理、隐私和电量成本。生产建议先用 ID、版本、时间和 FTS 做权限内召回，再对小候选集消歧；0.2 不内置 FTS、embedding 或向量库，测试中的语义分是注入值。

`Memory.edit/read/search/delete/versions` 处理本地版本与回读，`inference` 和 `preference` 分开保存；冲突时保留来源，交由用户决定，不自动合并。关闭自动召回不影响显式本地读取。搜索只返回候选与元数据，不能声称读过正文。`permit → consume` 要求同任务、文件、版本、未过期，令牌只用一次，进程重开即失效。只有消费成功才返回正文。宿主必须把正文限制在批准的那一次传输，不得写入历史、摘要或通用工具回填；这不是对所有下游缓存的自动防泄漏保证。版本删除是墓碑，不是物理擦除。

参考路径：宿主允许当前任务使用 memory.export 后调用 `engine.inspectFile(task,{memory,id,token})`。该次请求无工具、无历史帧、不自动重试，文件正文与答复不入任务检查点。调用者在本地展示返回值，不得把回显当成新上下文重新发送。[两项测试](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/privacy.test.cjs)覆盖撤权边界、错误应用、模型企图调用工具及后续报文不回放。

## 05 · 持久化与撤销

1. 以应用、用户、任务为隔离键，使用条件写防止旧回调覆盖新状态。写前持久化 `inflight`，操作号来自 actor、task、effect；不把供应商 call ID 当幂等键。
2. [演示业务端](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/host.cjs)在同一短事务核对业务版本、写入实际对象和唯一操作记录。回读真实对象并核查该操作的凭证。模型请求、用户等待不占数据库锁。
3. 进程在业务提交后、回执前退出：重开 `Store(path)`，`reconcile(id)`，证据吻合后只把未完成项交给 `run(id,{continuePartial:true})`。提交前崩溃，外部改得再像也没有此操作凭证，保持 `unknown`。见[真实进程退出测试](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/recovery.test.cjs)。
4. 取消只阻止后续执行；发出后中断仍要对账；撤销是新的受权操作，先查依赖、原版本、实际后值，成功后回读恢复值。其他人改过就拒绝覆盖。没有服务端唯一凭证的远端写入不存在通用的“恰好一次”保证。

演示使用同一 SQLite、不同逻辑键，能检验本机状态与检查点的先后顺序，不证明多个独立云服务具有分布式事务。若一个计划需反复修改同一对象，业务端须建立版本链或合并成一个有条件写的效果；当前通用复核默认旧回执仍应有效。
