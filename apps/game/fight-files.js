// The files behind the effects and sounds a fight is likely to need: spells ready to cast, shots, blows and cries
// (docs/engine/mechanics/presentation/rendering.md § First blows).
// Pictures go to the engine's store of them, where the first use looks. Of sounds only the bytes are read, into the
// page's bounded read cache: the engine keeps 40 sounds at a time, and these would push out what is playing.
// SPDX-License-Identifier: GPL-2.0-or-later
import { DAMAGE, IE, SClassID } from "@grb/engine";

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

const text = (bytes, at) =>
	String.fromCharCode(...bytes.subarray(at, at + 8))
		.replace(/\0.*$/s, "")
		.trim();

/**
 * @param {object} services `gameData`, `projectile(index)` (a new one) and `read(name, type)` (the bytes)
 * @returns {{ blows: (actor: object) => [string, Function][], spells: (actor: object) => [string, Function][] }}
 *   pieces of work: a name, by which each is done once, and what to do, which may return more of them
 */
export function createFightFiles({ gameData, projectile, read }) {
	const { IE_BAM_CLASS_ID: BAM, IE_VVC_CLASS_ID: VVC, IE_WAV_CLASS_ID: WAV } = SClassID;
	const file = (name, type) => [
		`${type} ${name}`,
		() => {
			if (gameData.exists(name, type, true)) read(name, type);
		},
	];
	/** A BAM is mostly packed, and unpacking is the longer half, so it goes to the engine's own store of pictures. */
	const unpacked = (name) => [
		`${BAM} ${name}`,
		() => void gameData.getFactoryResource(name, BAM, true),
	];
	const named = (names) => names.filter((name) => name && name !== "*" && name !== "None");
	const sounds = (names) => named(names).map((name) => file(name, WAV));
	/** A picture is a BAM, or a record that names one and up to three sounds (ScriptedAnimation.cpp:191–268). */
	const picture = (name) => [
		`picture ${name}`,
		() => {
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
	];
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
			const shots = hands.map(({ extHeader }) => extHeader.ProjectileAnimation);
			return [...sounds([...heard, ...cries(actor)]), ...shots.map(shot)];
		},
		/** Every spell that can be cast now, once. */
		spells(actor) {
			const ready = actor.spellbook.spells
				.flat()
				.flatMap(({ memorizedSpells }) => memorizedSpells)
				.filter(({ Flags }) => Flags)
				.map(({ SpellResRef }) => SpellResRef.toUpperCase());
			return [...new Set(ready)].map((name) => spellPiece(name, actor));
		},
	};
}
