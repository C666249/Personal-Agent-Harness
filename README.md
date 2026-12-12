# Personal Agent Harness · v0.2

**模型提议做什么，应用决定能不能做，回读证明实际做了什么。**

0.2 把手册变成一套能运行的参考系统。你可以让它把歌排到下第三首，在保存后故意退出进程，再验证重开时不会把同一首歌加两遍。四个样例共用一套引擎，使用合成数据，不碰你的真实账号。

[直接接入 · AGENTS](AGENTS.md) · [更新内容](CHANGELOG.md) · [独立交叉审核](REVIEW.md)

| 你现在要做的事 | 从这里开始 |
| --- | --- |
| 从代码看模型怎样提案、应用怎样执行、失败怎样恢复 | [运行时与协议](docs/runtime.md) |
| 试读“刚才那条阅读提醒改到五点半” | [展开四步交互回放](docs/interaction.md) |
| 对比 Nexa、Lunaxy、学习和日记的验收差异 | [应用依据与离线结果](docs/evidence.md) |
| 理解为什么 Function Calling 改变了 Nexa，又没解决所有问题 | [三天学习计划：从一句话到六份回执](cases/nexa-159.md) |
| 看一轮完整的模型报文：选对了歌，为什么还不能插入？ | [从原生调用到短队列拒绝与改选](docs/contract.md#music-wire) |
| 给新应用接工具、确认、恢复和进度 | [运行契约与失败处理](docs/contract.md) |
| 把这套做法带到音乐、笔记、学习应用 | [接入卡与迁移示例](docs/adoption.md) |
| 对照最初两份独立研究，核查取舍 | [Codex 原文](research/originals/AGENT_RESEARCH.md) · [Dot 原文](research/originals/DOT_AGENT_RESEARCH.md) · [来源与演进](research/README.md) |

## 先跑起来

需要 Node 24（实测 24.24.0）和可写的临时目录，无需装包或提供密钥。仓库根目录执行：

```sh
node --test test/*.test.cjs
node examples/demo.cjs
```

**本地 81/81**：保留 0.1 的 24 项（含原报告散列），新增 57 项。模型回复和用户点击是替身；SQLite 的写入、条件回读、退出进程和重开是真实执行。不是实机或线上模型通过。日记保存成功也会保留“摘要质量待复核”。

[执行引擎源码](https://github.com/C666249/Personal-Agent-Harness/blob/main/runtime/engine.cjs) · [四个应用样例](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/apps.cjs) · [进程退出测试](https://github.com/C666249/Personal-Agent-Harness/blob/main/test/recovery.test.cjs) · [GitHub Actions](https://github.com/C666249/Personal-Agent-Harness/actions/workflows/core.yml)

## 保留的 0.1 对照实验

[通用检查器](lib/gates.cjs)与[短队列样例](cases/lunaxy-queue.cjs)继续按原条件验收。

已有包含 [Nexa Stable 159](https://github.com/C666249/Nexa/commit/78a926e657ee32654d85653c765018776c3ab792) 的本地 Git 仓库时，可另跑：

```sh
node cases/replay-nexa.cjs ../Nexa
```

脚本只取固定提交的文件，在临时目录执行并清理，不切分支。没有对象时明确失败；首次取源码见[回放说明](cases/nexa-159.md#replay)。**54/54** 是该版本原有五组专项测试的结果，外加两项独立诊断。模型回复、提醒桥是模拟的；不代表线上模型、真机通知或成本实测。

**最值得看的反例**：原目标是阅读训练，模拟用户却批准了购书待办。三天、时间、六个回执全部正确，159 仍给出 `fulfilled`。所以一个应用要分别判断「是否按批准内容执行」和「内容是否满足原目标」。批准确实发生了，不是越权写入。

## 哪些东西能直接带走？

- **跨应用不变**：[目标、授权和证据三本账](docs/contract.md)，以及「只读不写、结果未知先对账、成功不靠模型自述」的验收标准。
- **换应用要重做**：对象身份、操作权限、预期效果、读回和撤销。Nexa 核对提醒，Lunaxy 核对播放顺序，Study Hub 核对题目版本和答案来源；[后两项是迁移样例](docs/adoption.md)，没有接入正式应用。
- **换模型要重测**：分片、终态、回填、传输回退和请求预算。模型可以换，不能因此放宽读写权限或降低证据要求。

## 下一次复用

复制[接入卡](docs/adoption.md#card)，填入自己的真实工具、可观测结果和一个必须拒绝的反例。新规则优先带上失败样例，再给出修复与回读证据。不要从这套记录推断其他应用已经集成，也不要把旧版本报告直接当成今天的服务商承诺。
