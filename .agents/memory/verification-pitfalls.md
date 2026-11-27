---
name: Verification pitfalls
description: Compiler-mock interoperability, transient Metro failures, and source-control versus runtime integration access
---

When native-module mocks appear unavailable only in VM-based tests, check default-import interoperability before changing application persistence.

**Why:** Compiler defaults can differ between workspace packages. ES-shaped mocks can become double-wrapped, causing false saved-data-load failures even when the application works.

**How to apply:** Mark ES-module-shaped mocks with `__esModule: true` and supply their default exports. Run verification with the owning package's compiler resolution rather than assuming a root-run script uses identical defaults.

API client generation is not atomic from Metro's perspective: deleting and recreating watched modules can leave stale resolution errors after generation has finished.

**Why:** A missing-generated-client error persisted in the browser preview even though the generated file existed and type checks and both native exports passed.

**How to apply:** Verify the generated outputs before changing dependencies or hand-editing generated code. A Metro restart can be necessary after regeneration; distinguish this development-watcher state from a real missing import.

GitHub source-control authorization and app-runtime connector authorization are separate access paths in this workspace.

**Why:** The managed GitHub CLI could authenticate and create/push a private repository after the Git pane was connected, even though runtime connector discovery returned no connections.

**How to apply:** For repository operations, verify the account available through the managed source-control tools before concluding that GitHub access is unavailable. An empty runtime connector list alone does not establish that the Git pane's authorization failed. Never inspect or export tokens to work around the distinction.
