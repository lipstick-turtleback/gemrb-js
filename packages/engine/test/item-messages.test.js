// SPDX-License-Identifier: GPL-2.0-or-later
// GOTITEM-1: "The Party Has Gained An Item:" names the item.
import assert from "node:assert/strict";
import test from "node:test";
import { DisplayMessage, StrRefs } from "../src/core/DisplayMessage.js";
import { HCStrings } from "../src/includes/strrefs.js";

test("a message that ends in a colon names the item, any other stays as it is", () => {
	for (const [text, shown] of [
		["The Party Has Gained An Item: ", "The Party Has Gained An Item: Long Sword"],
		["You have gained an item", "You have gained an item"],
	]) {
		const said = [];
		const messages = new DisplayMessage({
			getString: () => text,
			hasFeedback: () => true,
			getItemName: ({ ItemResRef }) => (ItemResRef === "SW1H04" ? "Long Sword" : ""),
			displayMessage: (line) => said.push(line),
		});
		messages.displayMsgCentered(HCStrings.GotItem, 0, undefined, { ItemResRef: "SW1H04" });
		assert.deepEqual(said, [shown]);
	}
});

/** A table of one column, as the 2DA reader gives it. */
const table = (rows, fallback) => ({
	queryDefault: () => fallback,
	queryField: (row, column) => (column === 1 ? fallback : (rows[row] ?? fallback)),
	queryFieldAsStrRef: (row) => Number(rows[row] ?? fallback) >>> 0,
});

test("a line that upstream leaves out comes from the game's own list, and no other (ENGINELINES-1)", () => {
	const strings = { [HCStrings.WeaponIneffective]: "-1", [HCStrings.SnareFailed]: "77" };
	const lines = {
		STRREF_FEEDBACK_IMMUNE_TO_WEAPON: "11025",
		STRREF_FEEDBACK_SNAREFAILED: "56378",
	};
	const SRefs = new StrRefs();
	SRefs.loadTable("strings", (name) =>
		name === "strings" ? table(strings, "-1") : table(lines, "0"),
	);
	assert.equal(SRefs.get(HCStrings.WeaponIneffective), 11025);
	assert.equal(SRefs.get(HCStrings.SnareFailed), 77, "upstream's own line stays");
	assert.equal(SRefs.get(HCStrings.SnareSucceed), 0xffffffff, "not in the list: silent");
	assert.deepEqual([...SRefs.fromGame], [HCStrings.WeaponIneffective]);

	const classic = new StrRefs();
	classic.loadTable("strings", (name) => (name === "strings" ? table(strings, "-1") : null));
	assert.equal(classic.get(HCStrings.WeaponIneffective), 0xffffffff);
});

test("NAMELESS-1: nobody is told of a helper item without a name", () => {
	const said = [];
	const messages = new DisplayMessage({
		getString: () => "The Party Has Lost An Item: ",
		hasFeedback: () => true,
		getItemName: ({ ItemResRef }) => (ItemResRef === "MONHP1" ? "" : ItemResRef),
		displayMessage: (line) => said.push(line),
	});
	for (const ItemResRef of ["MONHP1", "SW1H04"])
		messages.displayMsgCentered(HCStrings.LostItem, 0, undefined, { ItemResRef });
	assert.deepEqual(said, ["The Party Has Lost An Item: SW1H04"]);
});
