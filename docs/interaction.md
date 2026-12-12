# 交互协议 · 选择不是授权

一个用户说“刚才的阅读改到五点半”。系统找到了三条真实待办。先问哪一天，再问上午或下午，最后只确认一次写入。无需让用户把选项重新打一遍。

这条路径可以[直接运行](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/context.test.cjs)。下列折叠段是**教学回放**，不是在线执行按钮。展开不会访问账号，也不会改动提醒。

<details><summary>01　找不到目标，就换一种说法</summary>
<p>检索「精读」没有结果。模型替身收到 <code>empty</code>，换成「练阅读」「仔细阅读」，本地用同一会话中已核验的待办 ID、最新版本和有效期筛选。过期或用户另行编辑的对象不进入候选。</p></details>
<details><summary>02　四月哪一天？</summary>
<p>实体选择 <code>single</code>：4 月 1、2、3 日。测试选择中间一条。应用只保存选择并重读记录，不修改提醒。界面标签不是业务主键。</p></details>
<details><summary>03　上午 05:30 还是下午 17:30？</summary>
<p>时刻歧义仍用 <code>single</code>，明确列出两种值；任意时刻才需要 <code>time</code>。测试点下午，原提醒仍为 20:00。</p></details>
<details><summary>04　核对之后，只改一次</summary>
<p>确认卡显示日期、17:30 和北京时间。批准时再次核对目标、旧版本、参数和授权；真实 SQLite 写入后核验指定记录及未改动的另一天。撤销后重新读到原来的 20:00。这不是 Android 闹钟已送达的证明。</p></details>

## 卡片约定

[interaction.cjs](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/interaction.cjs) 独立于渲染器。宿主生成随机 id 和可信 actor。显示时以 `present` 提供交互性，回传只收原生控件的真实事件，不能用模型生成的 JSON 伪装用户点击。下例是示意数据，测试运行时的 ID 和时间不同。

```json
{
  "version":1,
  "id":"panel-A", "task":"task-B", "actor":"account-C",
  "effect":"time", "revision":19, "expires":4102444800000,
  "kind":"single", "phase":"visible", "interactive":true,
  "title":"上午还是下午？",
  "choices":[{"id":"05:30","label":"上午 05:30"},{"id":"17:30","label":"下午 17:30"}]
}
```

```json
{"id":"panel-A","task":"task-B","actor":"account-C","effect":"time","revision":19,"value":"17:30"}
```

| 类型 | 事件与使用边界 |
| --- | --- |
| `single` / `multi` | 接受真实候选 ID 或不重复的非空子集，最多 32 个候选。结果只是选择。 |
| `time` / `text` | 24 小时时分或非空短文本。时区、日期、夏令时和语言解释仍在业务端。 |
| `confirm` | 只有布尔 true 可以批准当前动作。取消发 `cancel:true`；拒绝用“yes”自由文本冒充批准。 |
| `continue` / `undo` | 有类型和载荷校验；宿主将点击接到显式继续或撤销 API，不能由模型直接调用。 |
| `file` / `plan` / `progress` / `result` | 只读显示协议。预览正文、进度明细和最终内容走本地授权视图，不能把文件路径当成已读证据。 |

**状态机**：created → visible → selected / approved / cancelled。超时后呈 expired；进入历史为 history 只读。恢复必须按 task 重新载入当前卡片。`Engine` 每次只挂一个活动决策：超时事件使卡片作废；重发提案必须换 ID 和版本。第二次点击不能复用旧事件；批准只绑定重新计算后仍一致的业务快照。选择从不自动触发高风险写权限。已明确授权的低风险操作不机械地再弹一遍。

当前参考引擎实际会挂起 `single / multi / time / text / confirm`，四个应用演示中实际点击的是单选和确认。其他类型有协议和独立校验，未实现全套图形控件、文件浏览器或跨进程 UI 服务。`history` 防误触不等于身份认证；调用者必须是可信应用边界。

## 工作轨迹来源

每次状态转移先提交检查点，再通知观察者。`onEvent` 只收到副本，观察者报错不能更改业务结论。事件有 `task / seq / at / type / status`，按需带 `effect / tool / reason / count` 等字段。`at` 为宿主纪元毫秒，同任务按 seq 排序。没有计算或公开模型内部思考。

| 信号 | 用户看到什么 | 不能据此声称 |
| --- | --- | --- |
| planning / planned / replanned | 正在规划、计划已生成、实际依赖变化 | 业务已执行 |
| context / memory_read / memory_preview / model | 准备上下文、读取指定文件、取得独立分析、请求模型 | 目录即正文，或模型返回即成功 |
| validation / refused / correction / retry | 参数检查、拒绝及纠错、真实的再次请求 | 写入完成 |
| waiting / selected / approved | 等待用户、选择已收、授权已收 | 对象已改变 |
| reserved / dispatch / readback / verified | 预留写入、进入执行边界、回读、该效果已核验 | 所有目标已满足 |
| reconciled / undo_reserved / outcome | 对账、准备撤销、任务最终结论 | 所有未知项都失败，或已恢复全部状态 |

终态不能由聊天中的“完成”二字推断。`partial` 要同时列出已核验和缺失项；`unknown` 说明哪项必须对账；`conflict` 告知对象已变化；`cancelled` 保留已发生项。`scope_verified` 不自动祝贺语义目标已实现。`dispatch` 仅表示进入调用边界，不保证对方收到；`model` 记录计费尝试，不是服务商到账凭证。

## FMV 与性能

建议把 `view.status`、`verified`、`missing`、`unknown` 设计成唯一状态源。没有依赖的简单任务用轻轨迹；有真实依赖时才考虑计划卡，宿主可进一步合并内部步骤。执行时逐行揭示；收到 `verified` 再沿路径绘制勾；收纳时从最后一行逆序返回；用户主动打开历史时不强制滚到底。连续输入从当前进度续接，不重置动效。

仅动画可见项；批量处理一个绘制周期内累积的事件，切走时取消回调；提供减少动态效果和读屏文本。**授权、超时和取消必须立即生效，不能等动画结束。** 这些是渲染建议，不是实测帧率或已接入的手机组件。
