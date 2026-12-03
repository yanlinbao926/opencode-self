# 基于原版 `opencode-agy@0.17.0`，我们添加了什么

> 原版 = 上游 [`opencode-agy`](https://github.com/chigarow/antigravity-for-opencode) **0.17.0**（chigarow，MIT），**同步**模型：`execute` 内部 `await runAgy(...)`，没有句柄、没有事件流、没有独立生命周期，返回时任务已结束。
>
> 本仓库 **`opencode-agy-node`** 只在它之上加一层兼容 + 文档 + 模板 + 打包。**不改原版任何逻辑，不加任何新的运行时能力。**

## 代码（就两个文件，其余是文档）

### 1. `bun-polyfill.mjs`

原版构建目标是 Bun：`dist/index.js` 里 `var {spawn} = globalThis.Bun;`（模块加载时解构）并 `Bun.file(...)`。**Node / OpenChamber 上 `globalThis.Bun` 不存在，插件会在注册 `agy` 工具之前直接抛错。** 本文件在原版模块体求值**之前**装最小实现：

- **`Bun.spawn`**：数组参数形式 `(cmdArray, options)`；`stdio: ["pipe","pipe","pipe"]`；`windowsHide`；透传 `cwd` / `env`；返回 `.exited`（`close` → code，null→1）；`.stdout/.stderr` 转 WHATWG `ReadableStream`；`stdin` 保留 Node 可写（原版调 `proc.stdin.end()`）；`proc.kill("SIGTERM"/"SIGKILL")` 可用。
- **`Bun.file`**：`.size` / `.text()` / `.slice(start,end).text()`；额外给 `.arrayBuffer()`（原版不调，无害）。
- **真实 Bun 环境下不做任何事**（检测到 `Bun.spawn` + `Bun.file` 就直接返回）。
- **额外探测 `agy` 位置**：`AGY_BIN_DIR` → Windows `%LOCALAPPDATA%\agy\bin` → `~/.local/bin` → PATH；**不硬编码任何个人绝对路径**。原版仍会 `AGY_NOT_FOUND`。
- **不注入 `tier`、不解析上游 bundle、不改任何工具定义**——0.17.0 默认档位已是 `hydrogen-4-med`（`opts.model ?? TIER_MODEL[opts.tier ?? "hydrogen-4-med"]`）。
- 副作用提醒：本模块会**改写 `process.env.PATH`** 并**设置进程级 `globalThis.Bun`**；对同一进程里的其它插件也可见。

### 2. `index.mjs`

```js
import "./bun-polyfill.mjs";   // 必须在原版之前
import plugin from "opencode-agy";
export default plugin;
```

**不包 `ctx.tool.transform`、不改工具 `execute`、不做 `id` 改写**，原版 `agy` tool + `agy` command + V1/V2 双形态原样透传。

## 其余（原版不带的）

### `agents/agy.md` —— `agy` 子智能体模板

原有定义的**脱敏模板**：`mode: subagent`、`steps: 20`；默认**只读不改**，除非父智能体明确要求修改文件；`prompt` 必须写清范围；`dir` 只能在工作区根内；`timeout` 默认 15m、上限 4h；`sandbox` 只限制终端命令、**不能当只读**；`tier` 不传用 `hydrogen-4-med`、**先 `agy models` 确认，不断言账号档位**；`model` 优先于 `tier`；`yolo` 需显式宿主机同意；`AGY_ERROR [TIMEOUT]` 用 `conversation`/`continue: true` 续跑；不派生子智能体、不向用户提问、不泄密；固定**中文报告格式** + **代码审查四字段**（问题位置 / 严重程度 / 原因分析 / 修改建议，按 🔴🟠🟡🔵 排序）。**新增明确边界：`permissions`（默认 `allow *`）只约束 OpenCode 侧工具，不约束 agy 子进程。**

### `docs/caveats.md` —— 我们实测的结论（不是原版功能）

对 `opencode-agy@0.17.0` + `agy` CLI 1.5.x 的实测记录：

- `--sandbox` **不阻止 shell 写文件**，不是只读；`--mode plan` **不保证只读**（会写 `~/.gemini/antigravity-cli/brain/<uuid>/implementation_plan.md` 并请求批准）；`--dangerously-skip-permissions` 不是实际闸门；print 模式默认放行工具。
- `init.permission_mode` **恒 `request-review`**，`init.tools` 数量不变，**不能回读实际权限模式**；**`--mode auto` 未测**。
- `dir` 限制在 `AGY_WORKSPACE_ROOT` 内，但是**路径校验，不是沙箱**。
- 同步阻塞；**不提供句柄/事件流**；text 输出模式工具阶段实测 **28 秒零输出**；要观测进度用 `agy` CLI `--output-format stream-json`（`init` / `step_update` / `result`），但**插件本身不透传 `--output-format` / `--mode` / `--json-schema`**。
- 输出**读满后才组装**，**有字节上限**；结果只有 `{title, output, metadata}` 一份。
- **取消**：`SIGTERM` → `SIGKILL`；`AbortSignal`；host 超时 +1000ms；Windows 两者映射 TerminateProcess；实测 kill / `taskkill /T /F` 后无残留；Windows Job Object 评估后不必要。
- **失败语义**：无效 model → exit 1、`result.status=ERROR`、无 `init`；print timeout → **exit 3**、`finished_reason=print_timeout`、`AGY_ERROR{status:"DEADLINE_EXCEEDED"}`；`agy` 不在 PATH / `ENOENT` → `AGY_NOT_FOUND`；失败时仍发 `result`；`result.status` 只有 `SUCCESS`/`ERROR`；`result.response` 可能混非法 JSON；瞬时网络（`Eligibility check failed ... EOF`）**与配额/鉴权硬失败要自行分类**；**不要把“标记中断”当物理事实**。
- **`conversationId`**：超时/取消后仍可能拿到，用 `conversation` / `continue` 续跑，不要从头重来。
- **`--json-schema`（agy CLI 本身支持；插件未透传）**：正常时 `structured_output` 通过；对抗输入下最终仍可能是合法的 `{"findings":[]}`——**合法 ≠ 正确**。
- **结果分离保存**：原始事件 / 完整回答 / 结构化结果 / 退出码错误应分开存。
- 原版已 `scrubSecrets` + `redactError`，但**不要把凭证写进报告**；子智能体仍需自查。
- `opencode-with-agy` 是**另一个**项目：注册 **provider `agy`**，**ACP**（`agy acp --disable-telemetry` 长连接），OpenCode v2，**不需要本 shim**，`permission` 默认 `allow`，**不是同名工具冲突**；不建议两条路同时用（同一 `agy` 二进制、共享配额与会话存储、权限语义不同）。本项目**不引入 ACP**。

### `scripts/smoke.mjs` —— 可执行验证

- `npm run smoke:offline`：只检查接线 + `agy --version`，不花配额。
- `npm run smoke`：一次真实的极小 agy 调用（实测 `tier: hydrogen-4-med`、`exit 0`）。

### `scripts/install.ps1` / `scripts/install.sh`

装到 `~/.config/opencode/plugins/opencode-agy-node`、拷 `agents/agy.md`、`npm install`；**不自动改你的 `opencode.jsonc`**（可能含密钥）；**不复制任何密钥**。

### `examples/opencode.jsonc.example`

最小 `plugins` 片段；**绝对路径**；`file://` 形式；**不发布 `apiKey` / 私有代理域名 / 个人绝对路径**。

### 包装与合规

- `package.json`：**`opencode-agy@0.17.0` 精确锁定**、`type: module`、`exports["."]`、`opencode.plugin: true`、`engines.node>=20.6`、MIT。
- `README.md` / `NOTICE` / `LICENSE`（MIT）/ `.gitignore`（`node_modules/`, `package-lock.json`, `*.log`, `.env*`）/ `.gitattributes`（LF / CRLF 规则）。
- `NOTICE`：独立兼容层，非官方；上游 `opencode-agy` MIT `Copyright (c) 2026 chigarow`；**`agy` 本体独立闭源、不分发、不授予任何权利**；`agents/agy.md` 模板按 MIT。
- **不分发 `agy.exe`、不 vendor `node_modules/opencode-agy/dist`、不发布任何密钥或私有配置。**

## 明确没有添加的

异步 / 后台 Job / 句柄 / 事件流 / `stream-json` 解析 / `--mode plan` / `--json-schema` 透传 / `--mode auto` 保证 / `--sandbox` 强化 / patch 生成 / worktree 隔离 / `agy_apply` / 错误分类字段 / 状态持久化 / ACP / 第二套 Subagent 框架。**原版同步 `execute` 原样保留。** `docs/caveats.md` 里关于这些只是实测结论，不是功能。
