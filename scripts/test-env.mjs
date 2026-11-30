// Test-environment defaults (owner directive, r1628): the BG2:EE real-data checks
// are the DEFAULT real-data target — every `npm test` run includes them unless
// explicitly disabled (GRB_TEST_EE=0). Classic-BG2 demo checks (GRB_TEST_DATA=1)
// are NOT default: enable them only when EE data is confirmed working and before
// a final commit (`npm run test:data`).
//
// Loaded via `node --test --import ./scripts/test-env.mjs` in the test scripts,
// so the flag is set before any test file is imported.

if (process.env.GRB_TEST_EE === undefined) process.env.GRB_TEST_EE = "1";
