// The files behind the effects and sounds a fight is likely to need: spells ready to cast, shots, blows and cries
// (docs/engine/mechanics/presentation/rendering.md § First blows).
// Pictures go to the engine's store of them, where the first use looks. Of sounds only the bytes are read, into the
// page's bounded read cache: the engine keeps 40 sounds at a time, and these would push out what is playing.
// SPDX-License-Identifier: GPL-2.0-or-later
import { DAMAGE, IE, resolveSpellNameFromNumber, SClassID } from "@gemrb-js/engine";

/** Effects that show a picture or play a sound, by their numbers in BG2:EE: PlaySound, VisualSpellHit, PlayVisualEffect. */
const SOUND = 174;
const SPELL_HIT = 141;
const PICTURE = 215;
/** What a creature shouts in a fight: the names in the file of its animation, and the rows of its table (Actor.cpp:8917–8952). */
const CRIES = /attack|damage|die|death|battle/i;
const CRY_ROWS = [0, 8, 10, 16, 22, 24, 26, 34];
const BLOWS = [
	DAMAGE.DAMAGE_PIERCING,
	DAMAGE.DAMAGE_SLASHING,
	DAMAGE.DAMAGE_CRUSHING,
	DAMAGE.DAMAGE_MISSILE,
];

/** Script actions that cast without a spellbook (Actions.cpp:2719–2764). */
const FORCED = /^(really)?forcespell/i;
/** The endings of an armor's sounds; the game has six or eight of them (Actor.cpp:6860–6890). */
const CLANKS = ["", ..."abcdefgh"];

const text = (bytes, at) =>
	String.fromCharCode(...bytes.subarray(at, at + 8))
		.replace(/\0.*$/s, "")
		.trim();

/**
 * @param {object} services `gameData`, `projectile(index)` (a new one) and `read(name, type)` (the bytes)
 * @returns {{ blows: (actor: object) => [string, Function][], spells: (actor: object) => [string, Function][] }}
 *   pieces of work: a name, by which each is done once, what to do, which may return more of them, and the file it reads
 */
export function createFightFiles({ gameData, projectile, read }) {
	const { IE_BAM_CLASS_ID: BAM, IE_VVC_CLASS_ID: VVC, IE_WAV_CLASS_ID: WAV } = SClassID;
	const { IE_VEF_CLASS_ID: VEF, IE_2DA_CLASS_ID: TABLE } = SClassID;
	const file = (name, type) => [
		`${type} ${name}`,
		() => {
			if (gameData.exists(name, type, true)) read(name, type);
		},
		[name, type],
	];
	/** A BAM is mostly packed, and unpacking is the longer half, so it goes to the engine's own store of pictures. */
	const unpacked = (name) => [
		`${BAM} ${name}`,
		() => void gameData.getFactoryResource(name, BAM, true),
		[name, BAM],
	];
	const named = (names) => names.filter((name) => name && name !== "*" && name !== "None");
	const sounds = (names) => named(names).map((name) => file(name, WAV));
	/**
	 * A picture is a BAM, or a record that names one and up to three sounds (ScriptedAnimation.cpp:191–268), or a list
	 * of such parts (GameData.cpp:259–280).
	 */
	const picture = (name) => [
		`picture ${name}`,
		() => {
			if (gameData.exists(name, VEF, true) || gameData.exists(name, TABLE, true))
				return (gameData.getVEFObject(name)?.entries ?? []).flatMap(({ resourceName, sound }) =>
					sound ? sounds([resourceName]) : pictures([resourceName]),
				);
			if (!gameData.exists(name, VVC, true)) return [unpacked(name)];
			const bytes = read(name, VVC);
			if (!bytes || bytes.length < 0x98) return [];
			const own = [0x78, 0x80, 0x90].map((at) => text(bytes, at));
			return [...named([text(bytes, 8)]).map(unpacked), ...sounds(own)];
		},
	];
	const pictures = (names) => named(names).map(picture);
	const shot = (index) => [
		`shot ${index}`,
		() => {
			const { BAMRes1, BAMRes2, FiringSound, ArrivalSound, travelData, Extension } =
				projectile(index) ?? {};
			const { VVCRes, Spread, Secondary, SoundRes, AreaSound } = Extension ?? {};
			return [
				...pictures([BAMRes1, BAMRes2, ...(travelData?.trailBAM ?? []), VVCRes, Spread, Secondary]),
				...sounds([FiringSound, ArrivalSound, SoundRes, AreaSound]),
			];
		},
	];
	const results = (effects) => {
		if (effects.some((fx) => fx.Opcode === SPELL_HIT) && !gameData.spellHits.length)
			gameData.readResRefTable("shtable", gameData.spellHits);
		return effects.flatMap((fx) => {
			if (fx.Opcode === SOUND) return sounds([fx.Resource]);
			if (fx.Opcode === PICTURE) return pictures([fx.Resource]);
			return fx.Opcode === SPELL_HIT ? pictures([gameData.spellHits[fx.Parameter2]]) : [];
		});
	};
	/** The words and the light of casting. The engine names the sound itself, to a listener in place of the player. */
	const casting = (spell, actor) => {
		const heard = [];
		const services = Object.create(actor.services, {
			playDirectional: { value: (name) => void heard.push(name) },
		});
		const nobody = { getOrientation: () => 0, Pos: actor.Pos };
		const queue = { getOwner: () => nobody, addEffect() {} };
		for (const duration of [2, 10])
			spell.addCastingGlow(queue, duration, actor.getStat(IE.IE_SEX), services);
		heard.push(spell.CompletionSound);
		return [...sounds(heard), ...pictures([gameData.castingGlows[spell.CastingGraphics]])];
	};
	const spellPiece = (name, actor) => [
		`spell ${name}`,
		() => {
			const spell = gameData.getSpell(name, true);
			if (!spell) return [];
			const level = actor.getCasterLevel(spell.SpellType);
			const header = spell.ext_headers[spell.getHeaderIndexFromLevel(level)];
			const pieces = [
				...casting(spell, actor),
				...(header ? [shot(header.ProjectileAnimation), ...results(header.features)] : []),
			];
			gameData.freeSpell(spell, name, false);
			return pieces;
		},
		[name, SClassID.IE_SPL_CLASS_ID],
	];
	/** The spells a script forces, by its compiled form, which creatures share. */
	const forced = new WeakMap();
	const forcedBy = (script, nameOf) => {
		if (!forced.has(script)) {
			const actions = script.responseBlocks
				.flatMap(({ responseSet }) => responseSet?.responses ?? [])
				.flatMap(({ actions }) => actions ?? [])
				.filter((action) => FORCED.test(nameOf(action.actionID) ?? ""));
			const names = actions.map(
				(action) => action.resref0Parameter || resolveSpellNameFromNumber(action.int0Parameter),
			);
			forced.set(script, [...new Set(names.map((name) => name.toUpperCase()))]);
		}
		return forced.get(script);
	};
	/** The number in the names of an armor's sounds, "" without any. GetArmorSound itself would roll a die for one of them. */
	const armorOf = (actor) => {
		if ((actor.getBase(IE.IE_ANIMATION_ID) & 0xf00) === 0x200) return ""; // robes (Actor.cpp:11768)
		const code = actor.getArmorCode()?.replaceAll("\0", "").trim();
		return code === "1" ? "" : code;
	};
	const cries = (actor) => {
		const own = actor.getAnimationFile()?.sounds;
		if (own) return [...own].flatMap(([slot, names]) => (CRIES.test(slot) ? names : []));
		const { tab } = actor.getSoundTable(true);
		if (!tab) return [];
		return CRY_ROWS.flatMap((row) =>
			Array.from({ length: tab.getColumnCount(row) }, (_, i) => tab.queryField(row, i).split(" ")),
		).flat();
	};
	return {
		/** Swings, shots, hits on this one's armor, and cries. */
		blows(actor) {
			const heard = [];
			const hands = actor.weaponInfo.filter(({ extHeader }) => extHeader);
			for (const { itemtype } of hands)
				for (let i = gameData.getSwingCount(itemtype); i > 0; i--)
					heard.push(gameData.getItemSound(itemtype, "", i + 1).sound);
			const listener = Object.create(actor, {
				services: {
					value: Object.create(actor.services, {
						playSound: { value: (name) => void heard.push(name) },
					}),
				},
			});
			for (const type of BLOWS) listener.playHitSound(null, type, false);
			const armor = armorOf(actor);
			if (armor) heard.push(...CLANKS.map((end) => `ARM_0${armor}${end}`));
			const shots = hands.map(({ extHeader }) => extHeader.ProjectileAnimation);
			return [...sounds([...heard, ...cries(actor)]), ...shots.map(shot)];
		},
		/** The sounds of steps on the ground where this one stands. */
		steps(actor) {
			const heard = [];
			const count = actor.getAnimationFile()?.steps?.count ?? actor.anims?.getWalkSoundCount() ?? 0;
			for (let step = 0; step < count; step++) {
				const listener = Object.create(actor, {
					Timers: { value: {} },
					services: {
						value: Object.create(actor.services, {
							playSound: { value: (name) => void heard.push(name) },
							roll: { value: () => step },
						}),
					},
				});
				listener.playWalkSound();
			}
			return sounds(heard);
		},
		/** Every spell that can be cast now and those its scripts force, once. */
		spells(actor) {
			const ready = actor.spellbook.spells
				.flat()
				.flatMap(({ memorizedSpells }) => memorizedSpells)
				.filter(({ Flags }) => Flags)
				.map(({ SpellResRef }) => SpellResRef.toUpperCase());
			const { scriptRuntime } = actor.services;
			const scripts = actor.Scripts.map((slot) => slot?.script).filter(
				(script) => script?.responseBlocks,
			);
			const nameOf = (id) => scriptRuntime.getActionName(id);
			const all = [...ready, ...scripts.flatMap((script) => forcedBy(script, nameOf))];
			return [...new Set(all)].map((name) => spellPiece(name, actor));
		},
	};
}

/**
 * What a conversation needs when somebody nearby begins one: its text, and the window it is held in.
 * @param {object} services `people`, `backgrounds` (names), `window()` (the pictures of its buttons), `has(ref, type)`,
 *   `read(ref, type)`, `loadBackground(ref)` and `loadButton(ref)`
 */
export function talkFiles({ people, backgrounds, window, has, read, loadBackground, loadButton }) {
	const { IE_DLG_CLASS_ID: DLG, IE_MOS_CLASS_ID: MOS, IE_BAM_CLASS_ID: BAM } = SClassID;
	const piece = (load, type) => (ref) => [
		`${type} ${ref}`,
		() => void (has(ref, type) && load(ref, type)),
		[ref, type],
	];
	const texts = people
		.map((actor) => actor.getDialog())
		.filter((ref) => ref && !/^none$/i.test(ref));
	if (!texts.length) return [];
	return [
		...texts.map(piece(read, DLG)),
		...backgrounds.filter(Boolean).map(piece((ref) => loadBackground(ref), MOS)),
		["talk window", () => window().map(piece((ref) => loadButton(ref), BAM))],
	];
}
