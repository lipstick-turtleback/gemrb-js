// SPDX-License-Identifier: GPL-2.0-or-later
// Test-environment defaults (owner directive, r1628): the BG2:EE real-data checks
// are the DEFAULT real-data target — every `npm test` run includes them unless
// explicitly disabled (GRB_TEST_EE=0). Classic-BG2 demo checks (GRB_TEST_DATA=1)
// are NOT default: enable them only when EE data is confirmed working and before
// a final commit (`npm run test:data`).
//
// Loaded via `node --test --import ./scripts/test-env.mjs` in the test scripts,
// so the flag is set before any test file is imported.

if (process.env.GRB_TEST_EE === undefined) process.env.GRB_TEST_EE = "1";

// Deterministic dice for the whole suite (r1650): the live engine now seeds the
// RNG from the clock, exactly like upstream (RNG.cpp:19–35), so a session's rolls
// differ run to run. Tests need the opposite — pin the injected-RNG law's fixed
// stream here, once, for every test file; a test that wants another seed calls
// seedInstance() itself.
const { seedInstance } = await import("../packages/engine/src/core/RNG.js");
seedInstance(5489);
