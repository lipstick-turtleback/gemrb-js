// SPDX-License-Identifier: GPL-2.0-or-later
import { testTimedInventoryRoundTrip } from "./save-pipeline-fixtures.js";

testTimedInventoryRoundTrip({
	edition: "classic BG2",
	data: "bg2-demo/game",
	flag: "GRB_TEST_DATA",
	ee: false,
});
