---
name: Cross-package test compiler interoperability
description: Avoid false native-storage failures caused by default-import mocks
---

When native-module mocks appear unavailable only in VM-based tests, check default-import interoperability before changing application persistence.

**Why:** Compiler defaults can differ between workspace packages. ES-shaped mocks can become double-wrapped, causing false saved-data-load failures even when the application works.

**How to apply:** Mark ES-module-shaped mocks with `__esModule: true` and supply their default exports. Run verification with the owning package's compiler resolution rather than assuming a root-run script uses identical defaults.
