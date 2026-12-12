# NEXA-01 · 三天练习，每晚八点提醒

**固定来源**：[Nexa Stable 159 · 78a926e](https://github.com/C666249/Nexa/tree/78a926e657ee32654d85653c765018776c3ab792)；不是浮动的 stable，也不是所有能力都在 159 新增。

原请求来自[上游的合成测试](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/tests/harness-work.test.cjs#L7-L33)：制定未来三天六级阅读计划，每天一条独立待办，晚上八点提醒，先确认再执行。固定测试时钟为 2099-03-31 09:00。本例提案从次日开始；“未来”在该版本也可从当日算起，用户指定“从明天”则应锁定次日。

## 先写答案，再看模型提案

| 日期（本地） | 每日业务步骤 | 必须看见的两个效果 |
| --- | --- | --- |
| 04-01 | 阅读练习 1 | 创建 A；在 **A** 上设置当日 20:00 提醒 |
| 04-02 | 阅读练习 2 | 创建 B；在 **B** 上设置当日 20:00 提醒 |
| 04-03 | 阅读练习 3 | 创建 C；在 **C** 上设置当日 20:00 提醒 |

A、B、C 是说明用代号，运行时必须来自实际创建结果。一次 `schedule_todos` 提案、一次批准、三个计划行、六个业务效果。三个提醒反复写在 A 上，即使调用成功三次也不合格。

## 沿源码走一遍

1. **资料为空不等于任务失败。** [原测试 L34–51](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/tests/harness-work.test.cjs#L34-L51) 先让可选笔记检索返回空集，随后才提出批量安排。[通用循环](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/agent-harness.js#L218-L284) 把结果用原调用 ID 送回，模型可以改变下一步，而不是去读不存在的笔记。
2. **提案必须覆盖目标。** [约束、日期和数量](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-goal.js#L15-L62)由原文提取，检查首日、连续日期、每日份数、提醒数和时间。少一天、重复日期或错一小时，先返回 `coverage`，不弹写入确认。[原测试](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/tests/harness-work.test.cjs#L150-L175)还覆盖纯分析不能写、确认期间修改提案会失效。
3. **先选，再批准。** [ask_user / ask_text](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-native.js#L279-L300) 只收集条件。独立的[预览和执行](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-native.js#L248-L277)并列原请求、日期、时间、标题和细项，批准前零写；批准后重比范围和过期时间。串行创建，使用返回的 ID 设置对应提醒。
4. **写前留痕，写后查真值。** [commit](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-native.js#L183-L227) 先检查 guard、范围和重复项，再记录 `inflight`。创建和设提醒用任务 ID / 序号生成操作号。读回目标、清单和时间后才追加正式回执。[目标覆盖复核](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-goal.js#L63-L99)另查唯一 ID、前后依赖和时刻。
5. **最后一条回执丢了怎么办？** [恢复逻辑](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-native.js#L55-L110) 要求唯一且未撤销的版本记录，核对操作号、实体、内容、当前快照和提醒记录。只补证据，不回放旧写入。错误 ID、重复日志或已撤销记录继续保持不确定。[失联实验](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/tests/harness-work.test.cjs#L117-L127)。
6. **不要用模型收尾当回执。** [review / outcome](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-native.js#L302-L348)按已核验动作计数。若[第二条原生提醒缺证据](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/tests/harness-work.test.cjs#L71-L84)，保留已核验的两个待办和一个提醒，第二次提醒未知，第三天未执行。正确反馈是「已建 2 条待办，1 条提醒已核对。第二条提醒需核对，第三天还没创建。」而不是“全部完成”或“全部失败”。

## “提醒已设置”到底能证实哪一步？

[网页](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/todo.html#L9386-L9403)先存 `reminderAt`。[业务 Host](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-host.js#L105-L111)还要求桥调用成功及原生回读。[Android 桥](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/android/app/src/main/java/com/nexa/app/MainActivity.kt#L1339-L1354)先写 ReminderStore，再调用 [ReminderScheduler](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/android/app/src/main/java/com/nexa/app/reminder/ReminderScheduler.kt#L182-L198)，按权限选择精确或非精确路径。[verifyAgentReminder](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/android/app/src/main/java/com/nexa/app/MainActivity.kt#L990-L995)读的是本地 ReminderStore 中同 ID、同时间、尚未触发的记录。

因此，**本地已保存、桥调用成功、原生登记存在、系统实际触发、用户收到通知**是不同证据。该回读不直接询问 AlarmManager 的实时队列。本次回放更只用内存 Map 代替提醒桥；没有手机、系统或线上服务商验收。

## 两个值得保留的反例

[独立诊断](diagnose-159.js.txt)保留上游的生产函数与 fixture 初始化，另加合成输入。下面两项复现的是**差距**，不算成两个功能通过。

- **D1｜结构正确，内容跑题。** 只把三个阅读任务换成“购买图书 / 领取自提码”，仍保留日期和时间。模拟用户看过并批准这个错误提案。结果 `verified/fulfilled`、6 个效果。原实现已有原文对照，但[判定](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/nexa-agent-native.js#L273-L277)不独立证明主题正确。不是绕过确认，也不是线上模型表现。移植时把语义评测与写入验证拆开；“换成购书”只能由明确的目标变更授权。
- **D2｜空报已挡住，还有成本空间。** 连续模拟“已完成”，实际 3 次模拟请求、0 写、`unverified`。[159 的循环](https://github.com/C666249/Nexa/blob/78a926e657ee32654d85653c765018776c3ab792/ui/agent-harness.js#L238-L243)允许两次纠正。PAH 的 B1 建议对完全无新证据的纯空报只纠正一次。不是要求所有正常多步任务两轮结束。

<a id="replay"></a>
## 复跑

第一次没有本地对象时，可联网取指定标签（已有仓库则跳过；以下在本手册根目录运行）：

```sh
git clone --depth 1 --no-checkout --branch nexa-stable-159 https://github.com/C666249/Nexa.git ../Nexa-159
node cases/replay-nexa.cjs ../Nexa-159
```

第二条命令离线运行。需要 Git、Node.js 和可写临时目录；只使用固定 SHA 的对象，不执行工作树文件、不自动拉取缺失对象。五个上游套件为 `harness-native`、`harness-work`、`fusion155-wire`、`agnes156-wire` 和 `nexa-stable158-work-card`，合计 **54/54**。包括生产函数行为、异常协议、选择/确认与资源一致性，也有源码断言，不能统称 54 个端到端场景。原套件通过后另跑 D1/D2。复查其他版本应新增独立案例，不移动这里的基准。

另一次在真实 159 检出目录执行 `node --test tests/*.test.cjs tests/*.test.js`，**429/429**（含上述子集，不相加）。实测环境 Node.js v24.24.0 和 JDK 25.0.5.1+2，须能找到 `javac` 与 `java`；完整套件涉及下载器等非 Agent 行为，并非本库的快速入口。
