# Personal Agent Harness · v0.3

**模型提议做什么，应用决定能不能做，回读证明实际做了什么。**

0.3 把引擎打成可本地安装的 Node 包，并在 Android 16 模拟器里跑了同一套 JS 引擎。最重要的验收是故意丢掉一条已经写入的回执，强停应用后，检查它会不会又写一遍。

[0.3 安装与迁移](docs/portable.md) · [Android 验收](https://github.com/C666249/Personal-Agent-Harness/actions/workflows/android.yml) · [真实模型实验](evaluations/live-model-qwen3.md)

**同一个目标，换一种说法，结果就不同。** 本地 Qwen3 能把测试音量从 0.20 设到 0.35，但“提高 15 个百分点”给出了错误提案。应用拒绝写入，报告部分完成。不能把“避免写错”算作“已经做对”。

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

**Node 离线 97/97**：保留 0.2 的 81 项（含原报告散列），新增 16 项。另有安装包与类型、Android WebView、真实本地模型三组独立验收。模拟器使用替身模型；Qwen3 在 Linux CPU 运行；没有把两者合并称作“手机端大模型通过”。未测真实手机和 DeepSeek / Agnes 在线服务。

本地包：在源码目录 `npm pack --ignore-scripts`，在消费项目 `npm install --offline --ignore-scripts /路径/c666249-personal-agent-harness-0.3.0.tgz`。不从 npm 注册表发布。仓库根目录没有总许可证，不要把归档文件的 MIT 许可套用到整个项目。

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
- **换应用要重做**：对象身份、操作权限、预期效果。事务内单记录可复用 [records](docs/portable.md)；播放器、通知和远端写入必须用对应系统的真实回读和撤销。Nexa 核对提醒，Lunaxy 核对播放顺序，Study Hub 核对题目版本和答案来源；[后两项是迁移样例](docs/adoption.md)，没有接入正式应用。
- **换模型要重测**：分片、终态、回填、传输回退和请求预算。模型可以换，不能因此放宽读写权限或降低证据要求。

## 下一次复用

复制[接入卡](docs/adoption.md#card)，填入自己的真实工具、可观测结果和一个必须拒绝的反例。新规则优先带上失败样例，再给出修复与回读证据。不要从这套记录推断其他应用已经集成，也不要把旧版本报告直接当成今天的服务商承诺。
