// SPDX-License-Identifier: GPL-2.0-or-later
// The list of the release check and the folder of its approved pictures (tests/pictures/README.md).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { BG1_RECIPES, IWDEE_RECIPES, SAVE_RECIPES } from "@gemrb-js/scenarios";
import { markFailed, selectScenes } from "../src/check.js";
import { failureOf, PICTURES } from "../src/places.js";
import { describeIssue, pictureBaseline, writeList, writeSheet } from "../src/report.js";
import { SCENES, SETS, SHORT } from "../src/scenes.js";
import { bySave, chooseScenes, describeSetup, shares } from "../src/setup.js";

const VERBS = [
	"click",
	"drag",
	"hold",
	"key",
	"mouse",
	"play",
	"right",
	"run",
	"talk",
	"type",
	"wheel",
];

test("the release check covers all three games, each from a save that can be made", () => {
	assert.ok(SCENES.length >= 187, String(SCENES.length));
	assert.equal(new Set(SCENES.map(({ id }) => id)).size, SCENES.length, "one name each");
	const recipes = new Set([...SAVE_RECIPES, ...BG1_RECIPES, ...IWDEE_RECIPES].map(({ id }) => id));
	for (const { id, set, title, save, steps } of SCENES) {
		assert.ok(SETS.includes(set) && title, id);
		assert.match(id, /^(bg1|bg2|iwdee)-[a-z0-9-]+$/, "its game comes first");
		assert.ok(save === null || recipes.has(save) || /^fight-\d+$/.test(save), `${id}: ${save}`);
		for (const step of steps) {
			assert.equal(Object.keys(step).length, 1, id);
			assert.ok(VERBS.includes(Object.keys(step)[0]), `${id}: ${JSON.stringify(step)}`);
		}
	}
	const strips = SCENES.filter(({ moments }) => moments);
	assert.ok(strips.every(({ moments }) => moments.length === 12));
	assert.ok(strips.every(({ moments }) => moments.every((at, i) => at > (moments[i - 1] ?? 0))));
	for (const set of SETS) {
		const scenes = SCENES.filter((scene) => scene.set === set);
		assert.ok(scenes.length > (["bg1", "iwdee"].includes(set) ? 9 : 30), set);
		assert.ok(
			scenes.every(({ game }) => game === (["bg1", "iwdee"].includes(set) ? set : undefined)),
			set,
		);
	}
});

test("scenes are chosen by name, beginning or set, and one save is made once", () => {
	const ids = (...wanted) => chooseScenes(wanted).map(({ id }) => id);
	assert.equal(ids().length, SCENES.length);
	assert.deepEqual(
		ids("bg2-temple", "bg2-shop"),
		["bg2-shop", "bg2-temple"],
		"in the order of the list",
	);
	assert.ok(ids("bg2-cast-*").every((id) => id.startsWith("bg2-cast-")));
	assert.ok(chooseScenes(["windows"]).every(({ set }) => set === "windows"));
	assert.throws(() => chooseScenes(["no-such"]), /no scene or set 'no-such'/);
	const groups = bySave(SCENES);
	const starts = new Set(SCENES.map(({ save, game }) => save ?? `${game}`));
	assert.equal(groups.length, starts.size, "the menus of two games are two");
	assert.equal(groups.flat().length, SCENES.length);
});

test("the short set has scenes of the list, from few saves", () => {
	const short = chooseScenes(SHORT);
	assert.equal(short.length, SHORT.length);
	assert.ok(bySave(short).length <= 9, "each save costs as much time as a scene");
});

test("a scene whose group broke down has failed, though its old picture lies there", (t) => {
	const [scene] = SCENES;
	const file = failureOf(scene.id);
	if (existsSync(file)) return t.skip("the last check has a failure of its own there");
	t.after(() => rmSync(file, { force: true }));
	markFailed([scene], 0, "its group ended");
	assert.ok(!existsSync(file), "it was drawn since the group began");
	markFailed([scene], Date.now(), "its group ended");
	assert.equal(readFileSync(file, "utf8"), "its group ended");
});

test("the sheet puts failures first and marks what changed", () => {
	const scene = (id) => ({ id, set: "windows", title: `<${id}>`, frame: [100, 50] });
	const sheet = writeSheet([
		{ scene: scene("a"), state: "same", notes: [] },
		{ scene: scene("b"), state: "changed", pixels: 90, box: [10, 5, 20, 10], notes: ["cut"] },
		{ scene: scene("c"), state: "failed", notes: ["why"] },
	]);
	const order = [...sheet.matchAll(/<figure class="(\w+)"/g)].map((m) => m[1]);
	assert.deepEqual(order, ["failed", "changed", "same"]);
	assert.match(sheet, /left:10%;top:10%;width:10%;height:10%/);
	assert.match(sheet, /&lt;b&gt;/);
	assert.match(sheet, /1 failed, 1 changed, 0 new, 1 the same/);
	assert.equal(
		describeIssue({
			kind: "text cut",
			window: "GUIREC 2",
			id: 7,
			text: "Str",
			shown: "St",
			room: 9,
			wide: 12,
		}),
		"GUIREC 2 control 7: text cut 'Str' shows 'St' (needs 12, has 9)",
	);
});

test("a setup file holds all that makes the scene", () => {
	const scene = SCENES.find(({ id }) => id === "bg2-cast-fireball");
	const setup = describeSetup(scene);
	assert.equal(setup.recipe.id, scene.save);
	assert.equal(setup.steps.length, scene.steps.length);
	assert.ok(
		setup.steps.some(
			({ run, with: arg }) => run && JSON.stringify(arg ?? "").includes("WIZARD_FIREBALL"),
		),
	);
	assert.throws(() => writeList("no markers", [scene]), /markers/);
	assert.match(
		writeList("a<!-- pictures -->old<!-- /pictures -->b", [scene]),
		/^a[\s\S]*- \[.*\]\(bg2-cast-fireball\.webp\) · \[setup\]\(bg2-cast-fireball\.json\)[\s\S]*b$/,
	);
});

test("pictures use HEAD unless the reviewer explicitly selects a frozen Git index", () => {
	const calls = [];
	const git = (cmd, args) => {
		calls.push([cmd, ...args]);
		return "abc123\n";
	};
	assert.equal(pictureBaseline(undefined, git), "HEAD");
	assert.deepEqual(calls, []);
	assert.equal(pictureBaseline(true, git), "abc123");
	assert.deepEqual(calls, [["git", "write-tree"]]);
});

test("every scene has its approved picture, made as the scene says now", () => {
	const files = readdirSync(PICTURES).filter((name) => /\.(webp|json)$/.test(name));
	const wanted = SCENES.flatMap(({ id }) => [`${id}.json`, `${id}.webp`]);
	assert.deepEqual(files.sort(), wanted.sort(), "npm run release:check");
	for (const scene of SCENES) {
		assert.ok(existsSync(join(PICTURES, `${scene.id}.webp`)));
		const kept = JSON.parse(readFileSync(join(PICTURES, `${scene.id}.json`), "utf8"));
		const setup = describeSetup(scene);
		if (scene.expected) {
			const id = Number(scene.expected.split(" ")[1]);
			assert.ok(kept.windows.includes(id), scene.id + " needs " + scene.expected);
		}
		for (const key of Object.keys(setup))
			assert.deepEqual(kept[key], setup[key], `${scene.id}: ${key}`);
	}
	const readme = readFileSync(join(PICTURES, "README.md"), "utf8");
	assert.equal(readme, writeList(readme, SCENES));
});

test("the work is shared out in small groups, each from one save, with nothing lost", () => {
	const groups = shares(SCENES, 5);
	assert.ok(
		groups.every((group) => group.length <= 5 && new Set(group.map(({ save }) => save)).size === 1),
	);
	assert.deepEqual(new Set(groups.flat()), new Set(SCENES));
	assert.equal(groups.flat().length, SCENES.length);
});

test("the game filter applies before matching names, sets and short lists", () => {
	for (const [game, tag, count] of [
		["bgee", "bg1", 18],
		["bg2ee", undefined, 160],
		["iwdee", "iwdee", 100],
	]) {
		const selected = selectScenes([], game);
		assert.equal(selected.length, count);
		assert.equal(selected.find((scene) => scene.id.endsWith("-autopause"))?.firstRun, true);
		assert.ok(selected.every((s) => s.game === tag));
		assert.ok(selectScenes([], game, true).every((s) => selected.includes(s)));
	}
	assert.equal(selectScenes(["iwdee-g*"], "iwdee")[0].id, "iwdee-gameplay");
	assert.throws(() => selectScenes(["bg1-options"], "iwdee"), /no scene/);
	assert.throws(() => selectScenes([], "bad"), /Unknown game/);
});
