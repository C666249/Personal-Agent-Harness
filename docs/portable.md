# 0.3 接入说明：哪段能复用，哪段必须自己写

[首页](../README.md) · [开发入口](../AGENTS.md) · [交叉审核](../REVIEW.md) · [真实模型实验](../evaluations/live-model-qwen3.md)

## 先选执行环境

| 你的宿主 | 可直接带走 | 仍要实现 |
| --- | --- | --- |
| Node 24 | 本地安装包、引擎、SQLite、注册表、交互协议、模型编解码器 | 身份、授权、业务对象、目标判定和传输 |
| Android WebView | 同一份 JS 引擎与协议，通过脚本打包；可照着独立 Android 样例做桥接 | 受控的加密与存储接口、宿主生命周期和真实业务工具 |
| 纯原生 Android | 运行契约、状态迁移和反例 | Kotlin/Java 端口及其验收。这里没有可直接依赖的 AAR |

**安装 Node 包**。在检出的版本根目录执行 `npm pack --ignore-scripts`。在另一项目运行 `npm install --offline --ignore-scripts /绝对路径/c666249-personal-agent-harness-0.3.0.tgz`。无需从 npm 注册表获取运行依赖。通过 `require('@c666249/personal-agent-harness')` 读取公开接口，声明见 [index.d.ts](https://github.com/C666249/Personal-Agent-Harness/blob/main/index.d.ts)。不包含研究归档、模型、私钥、测试 APK 或样例数据库。

这是仓库所有者自用的私有包配置，不是 npm 上已发布的包。根目录没有项目总许可证；[原始研究的许可文件](https://github.com/C666249/Personal-Agent-Harness/blob/main/research/originals/LICENSE)保持原位，不能据此推定整库的授权范围。

## 最小接入：一个受控的本地数值设置

下面假定宿主已经核验“把左声道调到 0.25”的对象、权限和值。目标来自宿主，不能拿模型刚提议的参数当成原始目标。示例修改的是一条合成记录，不是手机音量。

```js
const {Store,Engine,Registry,object,string,records}=require('@c666249/personal-agent-harness');

async function setGain(model, authorize) {
  const store=new Store();
  try {
    const actor='fixture',scope='mix';
    const rows=records({store,actor,scope});
    const goal={effect:'adjust',tool:'set_gain',entity:'left',expected:{level:0.25}};
    const registry=new Registry().add({
      name:goal.tool,description:'设置左声道增益',access:'write',permission:'mix.write',
      risk:'low',confirm:false,cancellable:false,recoverable:['wrong_level'],available:()=>true,
      parameters:object({level:{type:'number',minimum:0,maximum:1}}),
      result:object({entity:string}),
      ...rows.write(c=>c.args.level===goal.expected.level
        ? {entity:goal.entity,expected:{level:c.args.level}}
        : {error:'wrong_level'})
    });
    const engine=new Engine({store,registry,actor,scope,model,authorize,
      assess:rows.exactGoal([goal]),panelTtlMs:90000});
    const id=engine.start({session:'qa',goal:'把左声道增益设到 0.25',
      permissions:['mix.write'],effects:[{id:'adjust',tool:'set_gain'}]});
    return {view:await engine.run(id),actual:rows.get('left')};
  } finally {store.close();}
}
```

- **宿主仍然做决定**：`authorize` 只在当前身份持有此操作权限时返回严格的 true。`resolve` 在准备阶段核对业务值，可返回错误或结构化选择。只把允许外发的字段交给模型。
- **可复用的写入路径**：`records.write` 支持 JSON 单记录，读取版本、事务条件写、操作号去重、回读、对账、逆操作和逆操作核验。不要用它模拟通知已送达或歌曲已播放。它既不调用外部 API，也不提供分布式原子性。
- **可复用的目标判定**：`exactGoal` 用独立输入快照，核对效果数、工具、对象、操作记录、当前版本和实际值。限不同记录的精确写入。它是最后一道检查，不能代替写前校验。需要允许额外只读步骤、定性判断、同一对象多次写入或自定义等价关系时，自己写 `assess`。
- **数值**：`number` 接受有限浮点数，`integer` 限安全整数。两者支持 minimum、maximum 和 exclusiveMinimum、exclusiveMaximum；没有隐式字符串转换。仍是 Schema 子集，不宣称支持 multipleOf、oneOf 或任意精度。钱款和离散档位宜用明确的整数单位。

[完整的可运行安装验收](https://github.com/C666249/Personal-Agent-Harness/blob/main/scripts/package-smoke.cjs)包含测试模型、类型负例、执行及撤销。它将打包后的归档安装到新目录，避免误用仓库源码。

## 模型接入与能力边界

```js
const {chat}=require('@c666249/personal-agent-harness');
const profiles=chat.createProfiles({
  local_cpu:{stream:false,requireDone:false,echo:false,tools:true}
});
const model=chat.adapter({
  profiles,provider:'local_cpu',model:'pah-qwen3-1.7b',route:'fixture-only',
  send:(req,{signal})=>fetch('http://127.0.0.1:18178/v1/chat/completions',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(req),signal,redirect:'error'
  })
});
```

`createProfiles` 只对当前宿主生效，不修改内置 DeepSeek 和 Agnes。配置不可变；切换自定义策略会改变模型绑定，不能继续消费原任务。tools=false 会在请求前拒绝工具，也拒绝未请求的调用。echo 只影响同一工具往返中的协议字段，不能用于展示推理。模型、账号、端点或路由发生变化时应更换 route 并重测。

这个目录扩展的是 **Chat Completions 兼容的通信选项**，不是万能协议转换器。只有真实服务测试才能判断兼容性。可显式调用 `await chat.probe(model)` 试一次 2 请求的随机回执往返，不接业务工具，不代表语义准确度。默认 CI 不启动推理服务或访问模型账号。

[本地 Qwen3 实验](../evaluations/live-model-qwen3.md)给了一个反例：明确设到 0.35 能成功，改成“从 0.20 提高 15 个百分点”却提议写回 0.20。宿主拒绝，任务只完成读取。**拦住错写算正确保护，不算完成用户要求。** 此类请求应考虑让已授权的业务工具执行确定性的档位运算，并另测听懂“提高多少”与“提高到多少”的差异。

## 任务、面板与撤销

- `engine.listTasks({limit:25,after:null})` 按任务键稳定分页。下一页传回 `after:page.next`，null 表示结束；每次上限 100，仅当前应用和用户，不返回正文、授权列表、原始结果。不是时间倒序或跨页事务快照。自定义存储要提供同样隔离的 taskIds。
- 持久化 `formatVersion:1` 与行版本 revision 分开。旧 0.2 无版本检查点先验证结构，查看不写回；下次正常条件保存才升级。未知版本不降级、不清空。版本检查不等于对不可信数据库做完整性认证。
- `panelTtlMs` 默认 60000，宿主可设置正整数毫秒。已创建面板沿用原期限，重开不续命。记忆单次外发令牌的限制与 UI 有效期互不相干。
- 同步 `undo(id,effect)` 保留。异步接口用 `await engine.undoMany(id,['insert','playlist'])`，只处理明确选中的效果，按真实完成顺序逆序检查依赖、权限和对象。返回 undone、pending、reason、view；判断整批成功须检查没有 pending 且 reason 为空。它不是跨对象原子回滚。用户中途修改会阻止覆盖，已撤销的部分不会自动重做。
- 逆操作有持久化预留。中断、超时、异步证明拒绝或返回 false 时，保留 unknown，不把 Promise 当作成功。使用 `await engine.reconcileUndo(id)` 只核对，不再发送逆操作。普通写入对账仍为 `reconcile(id)`。普通工具 verify / reconcile 须同步提供证明；当前没有通用异步远程核验协议。

## Android 16 实验怎么复跑

[独立测试宿主](https://github.com/C666249/Personal-Agent-Harness/tree/main/examples/android)没有网络权限。开发机需要 Node 24、JDK 21、Android SDK 36、Build Tools 36.0.0、zip、adb。使用一次性 Android 16 x86_64 默认镜像、720 × 1600、320 dpi、解锁后执行。不要指定个人手机。

```sh
out=$(mktemp -d)
bash examples/android/build.sh "$out"
bash examples/android/accept.sh emulator-5554 "$out/fixture.apk"
```

[打包脚本](https://github.com/C666249/Personal-Agent-Harness/blob/main/scripts/bundle-webview.cjs)只收录显式依赖，包含同一套 Engine、Registry、planner、context、interaction、records、checkpoint 和 chat；不将 Node SQLite 或 Node 加密模块塞进浏览器。宿主 Java 提供随机数、SHA-256 和 SQLite；JS 暂存写入后在一个原生事务提交条件更新与凭证，**不支持事务回调内读自己的未提交写入**。只用于受信任本地资产和合成数据；不要把这个 JS 桥挂到能浏览任意网页的 WebView。

四次启动之间使用 force-stop。第一阶段越界 1.4 被拒绝，改为 0.25 后呈现选择；第二阶段恢复面板，ADB 实际点击，提交后故意丢回执；第三阶段对账，只补做第二条，再异步逆序撤销；第四阶段重新读出原值及行版本。应用选择、执行、存储、冷启动真实，模型响应仍是替身。没有测试实体手机、不同版本 WebView、系统通知、真实播放器、UI 流畅性或在同一设备上运行 Qwen。

[Android 验收工作流](https://github.com/C666249/Personal-Agent-Harness/actions/workflows/android.yml) · [原始运行契约](runtime.md) · [面板协议](interaction.md)
