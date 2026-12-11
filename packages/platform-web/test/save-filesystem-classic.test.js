// SPDX-License-Identifier: GPL-2.0-or-later
import { testSaveRoundTrip } from "./save-filesystem-fixtures.js";

// Separate workers let each edition release its booted game data on exit.
testSaveRoundTrip({
	label: "BG2 demo",
	flag: "GRB_TEST_DATA",
	folder: "bg2-demo/game",
	enhancedEdition: false,
});
