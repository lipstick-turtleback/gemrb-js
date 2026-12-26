// Interface::LoadPlugins (Interface.cpp:1153–1190): skip/delay flags from the
// config, the loader walk, zero plugins throws, required 2DA/INI/TLK/BAM
// availability throws; RunInitializers runs after loading. Plus the audio
// member stores (:1312–1331).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	getAudioDrv,
	getAudioSettings,
	getPluginFlags,
	loadPlugins,
	setAudioDriver,
	setAudioSettings,
} from "../src/core/Interface.js";

const mgr = PluginMgr.Get();
const REQUIRED = [
	SClassID.IE_2DA_CLASS_ID,
	SClassID.IE_INI_CLASS_ID,
	SClassID.IE_TLK_CLASS_ID,
	SClassID.IE_BAM_CLASS_ID,
];
function registerRequired() {
	for (const id of REQUIRED) mgr.registerPlugin(id, () => ({}));
}
function unregisterRequired() {
	for (const id of REQUIRED) mgr.plugins.delete(id);
}

test("skip/delay config arms the plugin flags (:1156–1162)", () => {
	unregisterRequired();
	assert.throws(
		() =>
			loadPlugins({ config: { SkipPlugin: "Audio", DelayPlugin: "" }, loadPluginsImpl: () => {} }),
		/Plugin Loading Failed/,
	); // zero plugins (:1182)
	assert.equal(getPluginFlags().get("AUDIO"), 0); // SKIP
});

test("loaded plugins run initializers and satisfy the required set (:1180–1190)", () => {
	registerRequired();
	let ran = 0;
	mgr.registerInitializer(() => {
		ran++;
	});
	const walked = [];
	loadPlugins({
		config: {},
		loadPluginsImpl: (flags) => walked.push(flags),
	});
	assert.equal(ran, 1);
	assert.equal(walked.length, 1);
	unregisterRequired();
});

test("a missing required plugin throws (:1186–1190)", () => {
	registerRequired();
	mgr.plugins.delete(SClassID.IE_TLK_CLASS_ID);
	assert.throws(
		() => loadPlugins({ config: {}, loadPluginsImpl: () => {} }),
		/Missing required plugin/,
	);
	unregisterRequired();
});

test("audio member stores round-trip (:1312–1331)", () => {
	const driver = { play: () => {} };
	const settings = { sampleFrequency: 44100 };
	setAudioDriver(driver);
	setAudioSettings(settings);
	assert.equal(getAudioDrv(), driver);
	assert.equal(getAudioSettings(), settings);
	setAudioDriver(null);
	setAudioSettings(null);
	assert.equal(getAudioDrv(), null);
});
