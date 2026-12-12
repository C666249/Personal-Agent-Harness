# 研究档案与取舍

这里保留的是**两份独立报告原文**，不是把融合版本倒推成两位研究者各自的结论。两份研究以 [Nexa 153 · c3a9dc3](https://github.com/C666249/Nexa/tree/c3a9dc371bd8ec593c9db4d6177c0582260be165) 为基线，154 为对照。作者身份按原项目的研究分工标注；报告中提到的开源 Codex 上游不等同于这次本地 Codex 研究者。

| 原件 | 固定来源与配套材料 | SHA-256 |
| --- | --- | --- |
| [Codex · AGENT_RESEARCH.md](originals/AGENT_RESEARCH.md) | [df8521a 原件](https://github.com/C666249/Nexa/blob/df8521a10f60694180a7c0e3f487025b4bec7fc4/AGENT_RESEARCH.md) · [完整研究树](https://github.com/C666249/Nexa/tree/df8521a10f60694180a7c0e3f487025b4bec7fc4) · [架构](https://github.com/C666249/Nexa/blob/df8521a10f60694180a7c0e3f487025b4bec7fc4/AGENT_ARCHITECTURE.md) · [取舍](https://github.com/C666249/Nexa/blob/df8521a10f60694180a7c0e3f487025b4bec7fc4/AGENT_DESIGN_DECISIONS.md) | `5fba67fd2de876405d7efaf0e4bf5914439b1a956308dd79d981d072e1505c12` |
| [Dot · DOT_AGENT_RESEARCH.md](originals/DOT_AGENT_RESEARCH.md) | [89b036b 原件](https://github.com/C666249/Nexa/blob/89b036b906fb5ac96452e3ce70cdbaa3fc2dfd36/DOT_AGENT_RESEARCH.md) · [完整研究树](https://github.com/C666249/Nexa/tree/89b036b906fb5ac96452e3ce70cdbaa3fc2dfd36) · [实验](https://github.com/C666249/Nexa/blob/89b036b906fb5ac96452e3ce70cdbaa3fc2dfd36/DOT_AGENT_EXPERIMENTS.md) · [原型与记录](https://github.com/C666249/Nexa/tree/89b036b906fb5ac96452e3ce70cdbaa3fc2dfd36/research/dot-agent) | `d990d9e007b307c27ff17c16418ced4f2fd4ec8beefc5d1f6d239e25ae5d5702` |

原文逐字节保留，校验见 [originals.test.cjs](../test/originals.test.cjs)。原文件的相对路径以各自源码树为准。两份原文附同一份[原项目 MIT 声明](originals/LICENSE)，Copyright (c) 2026 C666249；此说明不替其他上游或本手册新增内容重新授权。保留原分支，不把案例测试替身当真实服务执行。

## 不是把两份报告拼接起来

- **Codex 的工程骨架**：让传输层真正发送工具定义，按调用 ID 回填结果；把固定步骤改为可读结果再选下一步。保留 153 的应用侧 ID 检索、版本保护、执行与撤销，避免重造业务数据库。
- **Dot 的反例和协议边界**：把零写冒领、只建一天、同一 ID 反复设提醒、空辅助检索等失败做成可复跑输入。验证时以目标覆盖、独立记录和明确定义的结束条件为准，不照搬整个原型。
- **生产融合**：[155 融合评审 · d2ec8b2](https://github.com/C666249/Nexa/blob/d2ec8b220d6e69899add545edfe729c4e9453e43/AGENT_FUSION_REVIEW.md)记录了从 Codex 开发分支分叉、阅读 Dot 六份材料和实验后选择性吸收；**没有把 Dot 研究树整体合并**。评审中的浏览器实验与安装记录是历史证据，不是本手册重新跑的真机实验。
- **后续演进**：[156](https://github.com/C666249/Nexa/commit/350a4e47af2cf6715c7fc595613a527c36efd4e6) 分离 Agnes 传输策略；[157](https://github.com/C666249/Nexa/commit/7176855233161c2cc67f97e03d5da86de27a132c) 补选择和自由输入；[158](https://github.com/C666249/Nexa/commit/57a2e73abde3e842b0f6672695c476041d8b5b9d) 改善确认历史与日期呈现；[159](https://github.com/C666249/Nexa/commit/78a926e657ee32654d85653c765018776c3ab792) 主要变更是下载器，本手册选它作为固定复验样本。
- **本库新增**：[独立的两项诊断](../cases/diagnose-159.js.txt)、[效果检查与取消参考](../lib/gates.cjs)、[迁移卡](../docs/adoption.md)。它们不在 159 原版内，不应写进原报告。没有替应用更换模型、更新安装包或修改正式分支。

## 将分歧留给下一次复验

| 决策 | 从哪两处交叉判断 | v0.1 的取舍与证据 |
| --- | --- | --- |
| 谁来判定完成 | [Codex：用户核对意图、运行时核对批准操作](https://github.com/C666249/Nexa/blob/df8521a10f60694180a7c0e3f487025b4bec7fc4/AGENT_DESIGN_DECISIONS.md#L7-L9)；[Dot：一条待办也可能通过三天计划](https://github.com/C666249/Nexa/blob/89b036b906fb5ac96452e3ce70cdbaa3fc2dfd36/DOT_AGENT_EXPERIMENTS.md#L15-L19) | 同时保留人工确认、可计算的覆盖检查和独立回读。[D1](../cases/nexa-159.md) 表明三者仍不能替用户判断主题或质量。 |
| 失败后继续还是停 | [Codex：按观察继续](https://github.com/C666249/Nexa/blob/df8521a10f60694180a7c0e3f487025b4bec7fc4/AGENT_DESIGN_DECISIONS.md#L6-L8)；[Dot：截断、同 ID 纠错与空报实验](https://github.com/C666249/Nexa/blob/89b036b906fb5ac96452e3ce70cdbaa3fc2dfd36/DOT_AGENT_EXPERIMENTS.md#L21-L25) | 可选检索为空可继续，参数错误可纠正，结果未知的写入先对账；[B1、B2 和 C](../test/gates.test.cjs) 分别限制重复请求与重复派发。 |
| 是否自建事务库 | [Codex：复用版本日志，也会丢失历史](https://github.com/C666249/Nexa/blob/df8521a10f60694180a7c0e3f487025b4bec7fc4/AGENT_DESIGN_DECISIONS.md#L12-L14)；[Dot：持久化意图不等于可以重放](originals/DOT_AGENT_RESEARCH.md) | 要求可对账，不规定存储引擎。有完整日志则复用；只有页面缓存时禁用自动恢复。Node 样例不承诺跨进程持久化。 |

表中两份报告的历史实验不是本次重跑结果。新增结论应注明「源码可见 / 离线复现 / 真实服务 / 真机」及反例，不能只把版本号往前移。
