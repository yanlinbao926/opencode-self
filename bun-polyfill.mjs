// Minimal Bun -> Node compatibility layer for opencode-agy.
//
// opencode-agy is built for Bun and destructures `globalThis.Bun.spawn` at
// module load time (dist/index.js). OpenChamber and the plain `opencode` CLI
// run plugins on Node, where `globalThis.Bun` does not exist, so the plugin
// throws before it can register the `agy` tool.
//
// This module installs only the two Bun APIs the plugin actually touches:
//   - Bun.spawn(cmdArray, options)  -> child with .exited, .stdout/.stderr
//                                      as WHATWG streams
//   - Bun.file(path)                -> .size, .text(), .slice().text()
//
// It is a side-effect module: import it before importing opencode-agy.

import { spawn as nodeSpawn } from "node:child_process";
import { statSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const hasRealBun =
  typeof globalThis.Bun?.spawn === "function" &&
  typeof globalThis.Bun?.file === "function";

if (!hasRealBun) {
  // agy is not always on PATH (the installer drops it in a per-user dir and
  // does not always update the machine PATH). Prepend it if we can find it.
  const candidates = [
    process.env.AGY_BIN_DIR,
    path.join(process.env.LOCALAPPDATA ?? "", "agy", "bin"),
    path.join(process.env.HOME ?? "", ".local", "bin"),
  ].filter(Boolean);

  const pathVar = process.env.PATH ?? process.env.Path ?? "";
  const parts = pathVar.split(path.delimiter).filter(Boolean);
  const lower = new Set(parts.map((p) => p.toLowerCase()));
  for (const dir of candidates) {
    if (lower.has(dir.toLowerCase())) continue;
    try {
      if (statSync(path.join(dir, process.platform === "win32" ? "agy.exe" : "agy")).isFile()) {
        parts.unshift(dir);
        break;
      }
    } catch {
      // not there, try the next candidate
    }
  }
  process.env.PATH = parts.join(path.delimiter);

  function toWebStream(nodeStream) {
    return new ReadableStream({
      start(controller) {
        nodeStream.on("data", (chunk) => controller.enqueue(new Uint8Array(chunk)));
        nodeStream.on("end", () => controller.close());
        nodeStream.on("error", (err) => controller.error(err));
      },
      cancel() {
        nodeStream.destroy();
      },
    });
  }

  globalThis.Bun = {
    // Bun.spawn accepts (cmdArray, options) or (file, argsArray, options).
    spawn(cmd, args, opts = {}) {
      let file;
      let argv;
      let options;
      if (Array.isArray(cmd)) {
        [file, ...argv] = cmd;
        options = args ?? {};
      } else {
        file = cmd;
        argv = args ?? [];
        options = opts;
      }

      const child = nodeSpawn(file, argv, {
        cwd: options.cwd,
        env: options.env,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });

      // Bun exposes a promise that resolves with the exit code.
      child.exited = new Promise((resolve) => {
        child.once("close", (code) => resolve(code ?? 1));
      });

      child.stdout = toWebStream(child.stdout);
      child.stderr = toWebStream(child.stderr);
      return child;
    },

    file(filePath) {
      return {
        get size() {
          return statSync(filePath).size;
        },
        async text() {
          return readFileSync(filePath, "utf8");
        },
        async arrayBuffer() {
          const buf = readFileSync(filePath);
          return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        },
        slice(start, end) {
          return {
            async text() {
              return readFileSync(filePath, "utf8").slice(start, end);
            },
          };
        },
      };
    },
  };
}

// Re-exported so callers can `import "./bun-polyfill.mjs"` and get a value.
export const bunPolyfillInstalled = !hasRealBun;
export const selfDir = path.dirname(fileURLToPath(import.meta.url));
