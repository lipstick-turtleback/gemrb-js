// SPDX-License-Identifier: GPL-2.0-or-later
import { testTimedInventoryRoundTrip } from "./save-pipeline-fixtures.js";

testTimedInventoryRoundTrip({
	edition: "BG2:EE",
	data: "Baldur's Gate II Enhanced Edition",
	flag: "GRB_TEST_EE",
	ee: true,
});
