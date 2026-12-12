# 从应用中提取规则 · 0.2 证据账

本版基于 [PAH e5610b3](https://github.com/C666249/Personal-Agent-Harness/commit/e5610b3c01b6e13a57c8f41508e3a2ac4f685a64)。[两份研究原件、散列值与融合说明](../research/README.md)不动。这里只记录进一步读到的真实实现，以及哪些判断迁入了参考代码。版本是复核快照，不代表分支永远停在这里。

## 为什么不是把 Nexa 整体移过来？

Nexa 可以确认日期、待办 ID 和提醒登记；音乐应用掌握播放锚点和队列，学习应用掌握答案来源。统一的是“模型提案需要哪些证据才算实现目标”，不是具体数据库或权限。旧研究一边强调工具往返和继续执行，一边强调反例和停止条件。0.2 把两者放到同一条循环里，保留[159 反例](../cases/nexa-159.md)：授权过一个偏题方案，不等于用户原始目标达成。

| 固定来源 | 读到的实际机制 | 本库取舍 |
| --- | --- | --- |
| Nexa 163 · [通信实现](https://github.com/C666249/Nexa/blob/0f4ade1e5cf290770893c7757df2c1216d14c1a9/ui/agent-harness.js#L185-L306) | 服务商分路、传输计账、交互或媒体独占一次、工具结果按 ID 返回 | 移植协议边界，不搬生产端点和多媒体。不同路由换任务，单一 send 只准一次传输。 |
| Nexa 163 · [核验与恢复](https://github.com/C666249/Nexa/blob/0f4ade1e5cf290770893c7757df2c1216d14c1a9/ui/nexa-agent-native.js#L88-L147) · [选择、图像和结论](https://github.com/C666249/Nexa/blob/0f4ade1e5cf290770893c7757df2c1216d14c1a9/ui/nexa-agent-native.js#L311-L410) | 真实操作 ID 和版本重验；点选不等于写入；有检索引用不等于图像字节可用 | 分开选项与确认、未知结果与失败、文件元数据与正文。引用必须匹配主体、时效和当前对象。 |
| Nexa 163 · [本地记忆](https://github.com/C666249/Nexa/blob/0f4ade1e5cf290770893c7757df2c1216d14c1a9/ui/nexa-agent-memory.js#L1-L32) · [目标约束](https://github.com/C666249/Nexa/blob/0f4ade1e5cf290770893c7757df2c1216d14c1a9/ui/nexa-agent-goal.js) | 文件、读取、召回与版本管理分开；有本地明确指令和领域规则 | 复用读写边界，不复制句式词典。模型提案、显式来源、独立条件核验与开放题复核分别处理。 |
| Lunaxy 157 · [通信](https://github.com/C666249/LunaxyMusic/blob/ab922b878065130eeabeb619a24c4839b1c3a56c/app/src/main/java/com/xingyu/music/agent/AgentNativeWire.java#L78-L188) · [运行时](https://github.com/C666249/LunaxyMusic/blob/ab922b878065130eeabeb619a24c4839b1c3a56c/app/src/main/java/com/xingyu/music/agent/AgentRuntime.java) | 完整终态、严格解析、ID 检查，分离传输与实际派发；短队列改目的地前需用户选真实可用位置 | 拒绝重复 JSON 键、冲突分片、正文伪命令；固定短队列卡片仍保留在[旧队列案例](../cases/lunaxy-queue.cjs)。0.2 新引擎的短队列演示选择停下，不擅自换位。 |
| Study Hub · [题库约定](https://github.com/C666249/study-hub/blob/88bf9f459851357148e17756f2f25310f24d41a0/docs/question-bank-import.md) | 存在答案来源和内容核验约定，来源不只一种 | 合成例严格只采纳显式 teacher 字段，学生作答和推断另列。真实迁移须映射平台来源，不能把该约定说成已在每道题上执行。 |
| FMV · [组件约定](https://github.com/C666249/FMV/blob/add0851ee13f423c1d2bbe91f000f13aba7be743/design/shared/default-ui-contract.md) | 过程、连续性、几何与反馈层级 | 只定义[状态与动画的对应](interaction.md)，不强制引入一份动画库。 |

## 四个迁移实验

`node examples/demo.cjs` 使用同一引擎和四个合成业务域。替身能看到准备好的目标与参数提示，不是对任意自然语言理解准确率的测量。请求数来自该次运行，不是产品成本预测。

| 场景 | 实际执行和独立判断 | 能证明的边界 |
| --- | --- | --- |
| Nexa | 1 次确认后，计划 + 三条待办 + 三条提醒登记，7 个效果，7 次离线请求；逐日查标题、时刻、日期和关联 ID | 演示库登记，不是系统调度或送达。另测[续问和时间选择](https://github.com/C666249/Personal-Agent-Harness/blob/main/examples/followup.cjs)、本地文件 CRUD、撤销与版本冲突。 |
| Lunaxy | 两个版本同名，选择 y，完整队列顺序和当前播放状态符合预期，创建歌单。3 个效果，4 次请求 | 真实 SQLite 记录，不是 Android 音频不中断的实测。位置错、游标已变或结果丢失都有反例。 |
| Study Hub / Six 类 | 取完整合成题与选项，学生和模型均选 A，教师给 B；按知识点取解析，建立复盘与明日计划。3 个效果，3 次请求 | 不生成“老师答案”，也不证明真实题库内容正确。Six 是同类适配建议，未接它的接口。 |
| 朝夕日记类 | 限定日期、主题改写和私有账号，用户原文与模型整理稿分开，确认后另存。3 个效果，3 次请求 | 只证保存范围，摘要质量待用户复核。未读取真实日记，未连接双人同步、云资源或 WorkBuddy。 |

## 重跑来源对照

这些对照使用另行取得的固定版本，不在普通 CI 中执行。不同版本测试集有重叠，**不要相加**。Nexa 为 Node 测试替身；Lunaxy 编译真实 Java 通信和运行函数，但 HTTPS、设备和业务端口是假实现。已执行的命令列于 [REVIEW](../REVIEW.md)。

- [Nexa 159](https://github.com/C666249/Nexa/tree/78a926e657ee32654d85653c765018776c3ab792)：历史五组 54 项通过；另复现 D1 批准偏题、D2 无写入空报。不是 56 项通过。
- [Nexa 162](https://github.com/C666249/Nexa/tree/77673ea72408dafb177c013fce5100f76ab56fa9) 64 项；复核时分支已到 [163](https://github.com/C666249/Nexa/tree/0f4ade1e5cf290770893c7757df2c1216d14c1a9)，增加历史图片引用测试后六组 68 项通过。未对图片真实识别效果评分。
- [Lunaxy 156](https://github.com/C666249/LunaxyMusic/tree/8560c17f4087c3146d3cb8880a1a8f6615f229f2) 作为先前对照，复核 [157 的测试入口](https://github.com/C666249/LunaxyMusic/blob/ab922b878065130eeabeb619a24c4839b1c3a56c/tests/V157NativeWireTest.py)，实际输出六组 PASS。不等于 APK、音源或真机通过。
