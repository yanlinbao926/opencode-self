// Plugin entry point.
//
// The Bun polyfill is a side-effect import and MUST stay above the plugin
// import: opencode-agy reads `globalThis.Bun` while its module body evaluates.
import "./bun-polyfill.mjs";

import plugin from "opencode-agy";

export default plugin;
