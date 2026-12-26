// Map::PlayAreaSong law pins — Map.cpp:2222–2281 (engine Map.js:2651+).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

function mapStub(opts = {}) {
	const music = {
		switched: [],
		ended: 0,
		current: opts.current ?? "",
		switchPlayList(name, hard) {
			this.switched.push([name, hard]);
			return opts.switchResult ?? 0;
		},
		end() {
			this.ended++;
		},
		isCurrentPlayList(name) {
			return name === this.current;
		},
	};
	const disabled = [];
	const game = opts.game ?? {
		getMap: () => null,
		combatCounter: 0,
		lastMasterArea: "",
		masterArea: () => opts.masterArea ?? false,
	};
	const map = new AreaMap("AR0600", null, {
		musicMgr: music,
		timeOfDay: opts.timeOfDay ?? (() => 0),
		getMusicPlaylist: opts.getMusicPlaylist ?? ((idx) => opts.playlists?.[idx] ?? ""),
		disableMusicPlaylist: (idx) => disabled.push(idx),
		hasFeature: opts.hasFeature ?? (() => false),
		game,
	});
	map.SongList = opts.songList ?? [];
	map.getScriptName = () => opts.scriptName ?? "AR0600";
	return { map, music, disabled, game };
}

test("Invalid song index selects day or night (Map.cpp:2237–2243)", () => {
	const { map, music } = mapStub({
		songList: [3, 4],
		playlists: { 3: "day.mus", 4: "night.mus" },
		timeOfDay: () => 0, // TimeOfDay(0) false → night (Triggers.cpp:3975)
	});
	map.playAreaSong(0xffff);
	assert.deepEqual(music.switched, [["night.mus", false]]);

	const day = mapStub({
		songList: [3, 4],
		playlists: { 3: "day.mus", 4: "night.mus" },
		timeOfDay: () => 1, // TimeOfDay(0) true → day
	});
	day.map.playAreaSong(0xffff);
	assert.deepEqual(day.music.switched, [["day.mus", false]]);
});

test("Star playlist eases off; silent areas stop re-loading (:2252–2264)", () => {
	const { map, music } = mapStub({ songList: [0], playlists: { 0: "*" }, hasFeature: () => true });
	map.playAreaSong(1, true);
	assert.equal(music.ended, 1, ":2261 end for a star playlist");
	assert.equal(music.switched.length, 0);
	// second call: silent area path (:2240–2244)
	map.playAreaSong(1, true);
	assert.equal(music.ended, 2, "silent-area branch keeps ending");
	assert.equal(music.switched.length, 0, "no reload attempts");
});

test("Failed switch disables the musiclist entry (:2271–2275)", () => {
	const { map, music, disabled } = mapStub({
		songList: [3, 4, 2],
		playlists: { 2: "broken.mus" },
		switchResult: -1,
	});
	map.playAreaSong(2, true);
	assert.deepEqual(disabled, [2]);
});

test("Battle song arms the combat counter (:2277–2279)", () => {
	const { map, game } = mapStub({ songList: [5], playlists: { 5: "battle.mus" } });
	map.playAreaSong(3, true); // AreaSong::Battle
	assert.equal(game.combatCounter, 150);
});

test("restart=false keeps the current playlist (:2267–2268)", () => {
	const { map, music } = mapStub({
		songList: [0, 1],
		playlists: { 1: "same.mus" },
		current: "same.mus",
	});
	map.playAreaSong(1, false);
	assert.equal(music.switched.length, 0);
	map.playAreaSong(1, true);
	assert.deepEqual(music.switched, [["same.mus", false]]);
});

test("importArea wires the ARE song block into Map.SongList (GetSongs :483–488)", async () => {
	// AREFormat decodes the song header onto the entities record; importArea must expose
	// it on the area header the Map reads, else every area falls back to a zero SongList
	// (songlist row 0 = G3Blank, a silent track) — the "Playing Blank/BlankA..." bug.
	const { readFileSync } = await import("node:fs");
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { importArea } = await import("../src/plugins/AREImporter/AREImporter.js");
	const { TileMap } = await import("../src/core/TileMap.js");
	const bytes = new Uint8Array(
		readFileSync(
			new URL("../../formats/test/fixtures/gemrb-demo/override/AR0100.ARE", import.meta.url),
		),
	);
	const header = parseAre({ name: "AR0100", bytes });
	const entities = parseAreEntities(bytes, header);
	assert.ok(
		entities.songs?.songList?.some((v) => v !== 0),
		"fixture has a real song list",
	);
	const music = {
		switched: [],
		switchPlayList(name, hard) {
			this.switched.push([name, hard]);
			return 0;
		},
		end() {},
		isCurrentPlayList: () => false,
	};
	const map = importArea(
		{ name: "AR0100", header, entities },
		{
			tileMap: new TileMap({}),
			hasFeature: () => false,
			mapServices: {
				musicMgr: music,
				getMusicPlaylist: (idx) => `song${idx}.mus`,
				disableMusicPlaylist: () => {},
				timeOfDay: () => 1, // day → SongList[0]
				game: { getMap: () => null, combatCounter: 0, lastMasterArea: "", masterArea: () => false },
			},
		},
	);
	assert.deepEqual(map.SongList, entities.songs.songList, "Map.SongList is the ARE song block");
	map.playAreaSong(0xffff);
	const dayIdx = entities.songs.songList[0];
	assert.deepEqual(music.switched, [[`song${dayIdx}.mus`, false]]);
});
