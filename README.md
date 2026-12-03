# opencode-agy-node

> Run [opencode-agy](https://github.com/chigarow/antigravity-for-opencode) on **Node** (OpenChamber / `opencode` CLI) with a ~100-line Bun compatibility layer. Ship a ready-made `agy` subagent definition. Not an official project; not affiliated with Google or Antigravity.

让 `opencode-agy` 在 **Node** 运行时下工作的 OpenCode 插件，附带一个开箱即用的 `agy` 子智能体定义。

## 为什么需要它

`opencode-agy` 构建目标是 Bun。它的 `dist/index.js` 里有 `var {spawn} = globalThis.Bun;`，并调用 `Bun.file(...)`。而 **OpenChamber 内置的 OpenCode 跑在 Node 上**，`globalThis.Bun` 不存在，插件会在注册 `agy` 工具之前直接抛错。

本插件只做一件事：在 `opencode-agy` 的模块体求值**之前**，往 `globalThis.Bun` 上装两个最小实现——`Bun.spawn`（数组参数形式 + `.exited` + WHATWG 流）和 `Bun.file`。不改上游任何代码，不包业务逻辑，不注入 tier（0.17.0 的默认档位 `hydrogen-4-med` 已经是对的）。

真实 Bun 环境下本模块不做任何事。

## 安装

### 1. 安装 Antigravity CLI

```bash
# 自行从官方渠道安装 agy，然后
agy login
agy models        # 确认你的账号实际可用哪些档位
```

`agy` 必须能在 PATH 里找到；找不到时本插件还会查 `AGY_BIN_DIR`、Windows `%LOCALAPPDATA%\agy\bin`、`~/.local/bin`。**本仓库不分发 `agy.exe`。**

### 2. clone 本仓库

```bash
git clone <your-fork-url> opencode-agy-node
cd opencode-agy-node
npm install
```

### 3. 注册插件

Windows：`pwsh scripts/install.ps1`
macOS/Linux：`./scripts/install.sh`

或者手动编辑 `~/.config/opencode/opencode.jsonc`，在 `plugins` 里加：

```jsonc
"file:///absolute/path/to/opencode-agy-node/"
```

**绝对路径**。OpenChamber 需要 `file://` 形式。参见 `examples/opencode.jsonc.example`。

### 4. 安装子智能体定义

把 `agents/agy.md` 复制到 `~/.config/opencode/agents/agy.md`（install 脚本会做）。安装脚本不会碰你现有的配置和密钥。

### 5. `opencode-with-agy` 是另一回事，但不建议两条路同时用

[ilyhalight/opencode-with-agy](https://github.com/ilyhalight/opencode-with-agy) 是**另一个**项目，不是本插件。先纠正一条常见误解：**它不注册 `agy` 工具**。它注册的是**模型 provider `agy`**（`agy/<model>`），把 Antigravity 接成你的 OpenCode 会话所用的模型；与 agy 通信走 **ACP**（`agy acp --disable-telemetry`，JSON-RPC 长连接）；要求 **OpenCode v2**；不需要本插件的 Bun polyfill。

本插件走的是 `opencode-agy` 的“直连 agy CLI 的 headless 子进程”路线：注册 **`agy` tool**（主 agent 外包子任务）+ 一个用户命令 `agy`，每次冷启动 `agy`，不用 ACP。

**没有同名冲突**——tool `agy`、command `agy`、provider `agy` 是三个不同命名空间，两个都装不会互相覆盖。但不建议两条路同时用，因为：

- 两个都 spawn 同一个 `agy` 二进制，共享同一账号配额和 agy 会话存储。
- 权限语义不同：`opencode-with-agy` 的 `permission` **默认 `allow`**，会自动批准 agy 的 permission request；本插件只传 `sandbox` / `yolo`。要分别核对谁能放行什么。
- 语义不同：`agy` tool = “给我一个结果”，`agy/xxx` provider = “用 agy 跑我这轮对话”。本项目明确不引入 ACP，因为要的是可观测的同步子进程。

## 验证

```bash
npm run smoke:offline   # 只检查接线 + agy 在不在，不花配额
npm run smoke           # 一次真实的极小 agy 调用
```

成功时会输出 `ok: agy tool registered on Node` 和 `tier: hydrogen-4-med` 之类的结果。

## 安全：读 `docs/caveats.md`

本项目最重要的产出是**实测结论**，不是代码。至少要知道这四条：

1. `--sandbox` **不阻止 shell 写文件**，不是“只读”。
2. `--mode plan` **不保证只读**。
3. `init.permission_mode` 恒为 `request-review`，**不能**回读实际权限模式。
4. `agents/agy.md` 里的 `permissions`（默认 `allow *`）**只约束 OpenCode 侧工具，不约束 agy 子进程**。想要安全边界，必须靠 agy 参数映射和 OS 级隔离，见 `docs/caveats.md`。

`agents/agy.md` 默认是“只读不改”，但那是**提示词约定**，不是强制。真要让 agy 不能写，请在你自己的 OS 级沙箱里跑它。

## 目录

```
index.mjs             插件入口：先装 polyfill，再 re-export opencode-agy
bun-polyfill.mjs      Bun.spawn / Bun.file 最小实现 + agy 路径探测
agents/agy.md         agy 子智能体定义模板
docs/caveats.md       实测结论与已知限制
examples/             opencode.jsonc 片段
scripts/              install.ps1 / install.sh / smoke.mjs
```

## 依赖

`opencode-agy@0.17.0`（精确锁定，MIT，上游 chigarow）。peer dependency 为 `@opencode-ai/plugin` / `@opencode/plugin`（由宿主 OpenCode 提供）。Node ≥ 20.6。

## 许可证

MIT，见 `LICENSE`。第三方归属见 `NOTICE`。`agy` 本体是独立的闭源产品，不随本仓库分发，使用它受其自身条款约束。
