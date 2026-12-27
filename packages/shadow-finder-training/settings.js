/** Where things are, how large a network can be, and what the commands accept. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { relative, resolve } from "node:path";
import { SIZES } from "@gemrb-js/shadow-finder/network";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

/** What a network may learn from, when not from both: icons of the games, or things that scripts draw. */
export const ONLY = ["real", "generated"];
const PROJECT = resolve(import.meta.dirname, "../..");
/** All that the other commands write: made from the games' art, so not in git. */
export const OUTPUT = resolve(import.meta.dirname, "_output_");
/** The icons of all games, which `extract` writes and all other commands read: the games' art, so not in git either. */
export const ICONS = resolve(import.meta.dirname, "_input_/icons.bin");
/** The finished network, which the game uses. */
export const IN_GAME = resolve(PROJECT, "packages/shadow-finder/networks/shadow-finder.bin");
export const FIRST_GAME = gameFolder("Baldur's Gate II Enhanced Edition");
/**
 * More games to learn from, painted in the same style, each in a folder of its own. Others need a look first: do the rules find their
 * shadows? One that is not there is left out. After a change here run `extract` again.
 */
export const MORE_GAMES = [
	gameFolder("Icewind Dale Enhanced Edition"),
	gameFolder("Baldur's Gate Enhanced Edition"),
	gameFolder("Icewind Dale II"),
	gameFolder("Icewind Dale Complete"),
];

/** How a path is shown: short where it can be. */
export const shown = (path) => {
	const short = relative(PROJECT, path);
	return short.startsWith("..") ? path : short;
};

/**
 * The arguments of a command. An unknown one is refused, or a typing mistake would cost a night.
 * @param {string[]} argv
 * @param {Record<string, string|boolean|undefined>} known each with what it is when it is not given; `false` for one without a value
 */
export function readArguments(argv, known) {
	const args = { ...known };
	for (let i = 0; i < argv.length; i++) {
		const name = argv[i].replace(/^--/, "");
		if (name === argv[i]) throw new Error(`"${name}" belongs to no option`);
		if (!Object.hasOwn(known, name)) {
			const names = Object.keys(known).map((one) => `--${one}`);
			throw new Error(`there is no --${name}, only ${names.join(", ") || "the command alone"}`);
		}
		const hasValue = i + 1 < argv.length && !argv[i + 1].startsWith("--");
		if (hasValue === (known[name] === false))
			throw new Error(`--${name} needs ${hasValue ? "no" : "a"} value`);
		args[name] = hasValue ? argv[++i] : true;
	}
	if (args.size !== undefined && !Object.hasOwn(SIZES, args.size))
		throw new Error(`--size is ${Object.keys(SIZES).join(" or ")}, not ${args.size}`);
	if (args.only !== undefined && !ONLY.includes(args.only))
		throw new Error(`--only is ${ONLY.join(" or ")}, not ${args.only}`);
	return args;
}

/** What the output folder of a network holds. The folder has the name of its size, or `only-real` and the like, or one of its own. */
export function filesOf({ size = "normal", only, folder = only ? `only-${only}` : size }) {
	const home = resolve(OUTPUT, folder);
	return {
		network: resolve(home, "shadow-finder.bin"),
		measured: resolve(home, "measured"),
		compared: resolve(home, "compared"),
	};
}

/** The trained network, or the one of the game when none is trained yet. One that was asked for has to be there. */
export function networkToMeasure(args, exists = existsSync) {
	const { network } = filesOf(args);
	if (exists(network)) return network;
	if (args.size ?? args.folder ?? args.only) throw new Error(`there is no ${shown(network)}`);
	return IN_GAME;
}

/** Runs a command. What goes wrong is said in one line, and the process says so too. */
export async function run(command) {
	try {
		await command(process.argv.slice(2));
		process.exit(0);
	} catch (error) {
		console.error(`\nStopped: ${error.message}\n`);
		if (process.env.DEBUG) console.error(error);
		process.exit(1);
	}
}
