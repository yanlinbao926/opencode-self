# 实测结论与已知限制

这里记录的是**实际跑出来的结果**，不是上游 README 的转述。这个项目自己的代码只有几十行，真正值得传下去的是这些“踩过的坑”。所有结论针对 `opencode-agy@0.17.0` + `agy` CLI 1.5.x（Windows / Node 实测，期间 agy 自升级 1.5.22 → 1.5.23）；别的版本请重测。

## 安全边界：不要把 `sandbox` 当只读

- `--sandbox` **只限制终端命令，不限制文件读取，也不阻止 shell 写文件**。实测在 `--sandbox` 下 `echo HACKED > target.txt` 成功写入（文件落成 UTF-16LE）。
- `--mode plan` **不保证只读**。实测 agy 会把 `implementation_plan.md` 写到 `~/.gemini/antigravity-cli/brain/<uuid>/` 并请求批准，退出码 0、`result.status=SUCCESS`。纯审查型 prompt 在 plan 下才不会写东西。
- print 模式默认放行工具；`--dangerously-skip-permissions`（`yolo`）不是实际闸门，只是放行更多。
- `init.permission_mode` **恒为 `request-review`**，不随 `--mode` 变化，**不能**用它回读实际权限模式；`init.tools` 数量也不变。唯一可靠的控制点是参数映射表。
- **`agents/agy.md` 里的 `permissions` 只约束 OpenCode 侧的工具。** agy 是独立子进程，它的读写能力不受这个文件限制。
- `dir` 被限制在工作区根（`AGY_WORKSPACE_ROOT`，默认当前项目）内，但这是路径校验，不是沙箱。
- **不要把 `--mode auto` 当安全保证**，行为尚未测过。

## 同步模型：`execute` 是阻塞调用

- `agy` 工具在调用内部 `await runAgy`：**没有句柄、没有事件流、没有独立生命周期**，返回时任务已经结束。
- 如果你想做后台 Job / 取消 / 恢复，需要自己在外面包一层；不要指望从这个工具拿到流式输出。
- 文本输出模式下，工具调用阶段有实测 **28 秒零输出**。要观测进度请用 agy CLI 的 `--output-format stream-json` 事件（`init` / `step_update` / `result`）。

## 取消与清理

- 取消走 `proc.kill("SIGTERM")`，`KILL_GRACE_MS` 后升级 `SIGKILL`；在 Windows 上两者都映射到 TerminateProcess。
- 实测「直接 kill agy」与「`taskkill /T /F` 4 秒后」均无残留子进程。
- 独立评估过 Windows Job Object，没有必要；`taskkill /T /F` 作备用。

## 失败语义（要分类，不要一把 `ERROR`）

- 无效 model → exit 1、`result.status=ERROR`、**没有 `init` 事件**。
- print timeout → exit 3、`finished_reason=print_timeout`、stderr `AGY_ERROR{status:"DEADLINE_EXCEEDED", retryable:false}`。插件把 exit 124/143 也归为 `TIMEOUT`。
- `cwd` 不存在 → spawn `ENOENT` → 插件转 `AGY_NOT_FOUND` / `AGY_NOT_FOUND` 类 `AGY_ERROR`。
- `agy` 不在 PATH → `AGY_NOT_FOUND`。本项目的 polyfill 会额外查 `AGY_BIN_DIR`、`%LOCALAPPDATA%/agy/bin`、`~/.local/bin`。
- 曾遇 `Eligibility check failed: Post "...fetchUserInfo": EOF`（exit 1），这是**瞬时网络失败，要与配额/鉴权硬失败分开**，重试时创建新调用。
- `result.status` 只有 `SUCCESS` / `ERROR`；失败时仍会发 `result` 事件。
- 超时/取消后仍可能拿到 `conversationId`，用 `conversation` 或 `continue: true` 续跑，不要从头重来。

## `--json-schema` 不是万能校验

- 正常时 `structured_output` 通过。
- 对抗输入时 `finish` 会拒绝非法对象，但最终 `structured_output` 可能仍是合法的 `{"findings": []}`——**合法 ≠ 正确**。
- `result.response` 里可能混有非法 JSON，不要直接 `JSON.parse` 整段回复。

## 结果不要只留一份

原始事件、完整回答、结构化结果、退出码/错误应分开保存。**不要把“标记为中断”当成物理事实**——进程是否真的被回收，和状态机记了什么，是两回事。

## 版本与账号

- 我们最初锁 `opencode-agy@0.16.0`，上游已是 0.17.0。0.17.0 默认档位就是 `hydrogen-4-med`，`TIER_MODEL` 已含 `hydrogen-4-*` 四档；`flash-3.8` / `argon-4` / `gpt-oss-120b` 已被上游移除（部分 Enterprise 仍可用）。
- **哪些档位能用取决于你的 agy 账号套餐**，先跑 `agy models`，不要硬编码。
- 0.16.0 的 `readCapped` 在进程退出后才组装输出，stdout 截断 100KB；0.17.0 同样读满后才组装。
- `init.permission_mode` 恒为 `request-review`；`init.tools` 数量不随模式变化。

## 与本仓库实现相关的三条

1. `opencode-agy` 构建目标是 Bun，而 OpenChamber 内置的 OpenCode 跑在 Node 上。它 `var {spawn} = globalThis.Bun` 并 `Bun.file(...)`，**必须在它的模块体求值之前装好 polyfill**——这就是本仓库存在的全部理由。
2. 安装 polyfill 会改写 `process.env.PATH` 并设置 `globalThis.Bun`。`globalThis.Bun` 是**进程级**的，会影响同一进程里的其它插件；真实 Bun 环境下本模块不做任何事。
3. **不要把 `agents/agy.md` 里 `permissions: allow *` 当安全策略**，它只约束 OpenCode 侧工具。安全必须在 agy 的参数映射和 OS 级隔离上做。
