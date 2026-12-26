// SPDX-License-Identifier: GPL-2.0-or-later
// Deterministic dice for every test that runs the engine (r1650): the live engine seeds the
// RNG from the clock, exactly like upstream (RNG.cpp:19–35), so a session's rolls differ run
// to run. Tests need the opposite: this pins the injected-RNG law's fixed stream once, before
// each test file. A test that wants another seed calls seedInstance() itself.
// The test runner loads this file for the engine and for all projects that use it.
import { seedInstance } from "../src/core/RNG.js";

seedInstance(5489);
