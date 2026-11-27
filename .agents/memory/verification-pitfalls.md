---
name: Verification pitfalls
description: Distinguish compiler-mock interoperability and transient Metro generation failures from application defects
---

When native-module mocks appear unavailable only in VM-based tests, check default-import interoperability before changing application persistence.

**Why:** Compiler defaults can differ between workspace packages. ES-shaped mocks can become double-wrapped, causing false saved-data-load failures even when the application works.

**How to apply:** Mark ES-module-shaped mocks with `__esModule: true` and supply their default exports. Run verification with the owning package's compiler resolution rather than assuming a root-run script uses identical defaults.

API client generation is not atomic from Metro's perspective: deleting and recreating watched modules can leave stale resolution errors after generation has finished.

**Why:** A missing-generated-client error persisted in the browser preview even though the generated file existed and type checks and both native exports passed.

**How to apply:** Verify the generated outputs before changing dependencies or hand-editing generated code. A Metro restart can be necessary after regeneration; distinguish this development-watcher state from a real missing import.
