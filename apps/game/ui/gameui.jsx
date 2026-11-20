// Simple BG2-style game UI (Preact): left menu, party roster, and draggable windows for
// Inventory, Character record, Spells and Barter. It is a pure projection of engine state
// (rule 5: engine is model, host is view) — interim DOM chrome until the CHU windows are
// fully ported (AGENTS.md "UI implementation strategy").
// SPDX-License-Identifier: GPL-2.0-or-later

import { decodeBmp, IE, Inventory, parseBam, TYPE_BY_EXT } from "@grb/engine";
import { render } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";

const ABILITIES = [
	["Strength", IE.IE_STR],
	["Dexterity", IE.IE_DEX],
	["Constitution", IE.IE_CON],
	["Intelligence", IE.IE_INT],
	["Wisdom", IE.IE_WIS],
	["Charisma", IE.IE_CHR],
];
const SAVES = [
	["Paralyze / Death / Poison", IE.IE_SAVEVSDEATH],
	["Rod / Staff / Wand", IE.IE_SAVEVSWANDS],
	["Petrify / Polymorph", IE.IE_SAVEVSPOLY],
	["Breath Weapon", IE.IE_SAVEVSBREATH],
	["Spell", IE.IE_SAVEVSSPELL],
];
const RESISTS = [
	["Fire", IE.IE_RESISTFIRE],
	["Cold", IE.IE_RESISTCOLD],
	["Electricity", IE.IE_RESISTELECTRICITY],
	["Acid", IE.IE_RESISTACID],
	["Magic", IE.IE_RESISTMAGIC],
	["Slashing", IE.IE_RESISTSLASHING],
	["Piercing", IE.IE_RESISTPIERCING],
	["Crushing", IE.IE_RESISTCRUSHING],
	["Missile", IE.IE_RESISTMISSILE],
];
const BOOKS = ["Priest", "Wizard", "Innate"];

/** Small cache: resource → decoded icon data URL / string name (both async, deduplicated). */
function makeAssets(eng, compression) {
	const icons = new Map();
	const names = new Map();
	return {
		icon(ref) {
			if (!ref) return Promise.resolve(null);
			const key = ref.toUpperCase();
			if (!icons.has(key)) {
				icons.set(
					key,
					(async () => {
						const bytes = await eng.scheduler.getBytes(key, TYPE_BY_EXT.bam).catch(() => null);
						if (!bytes) return null;
						try {
							const bam = await parseBam(
								{ name: key, bytes },
								{ compression, scheduler: eng.scheduler },
							);
							const d = bam.decodeFrame(bam.cycles[0]?.firstFrame ?? 0, bam.palette);
							const cv = document.createElement("canvas");
							cv.width = d.w;
							cv.height = d.h;
							cv.getContext("2d").putImageData(
								new ImageData(new Uint8ClampedArray(d.rgba), d.w, d.h),
								0,
								0,
							);
							return cv.toDataURL();
						} catch {
							return null;
						}
					})(),
				);
			}
			return icons.get(key);
		},
		/** Character portrait BMP (CRE small/large portrait resref) → data URL, or null. */
		portrait(ref) {
			if (!ref || ref === "*") return Promise.resolve(null);
			const key = `PORT:${ref.toUpperCase()}`;
			if (!icons.has(key)) {
				icons.set(
					key,
					(async () => {
						const bytes = await eng.scheduler
							.getBytes(ref.toUpperCase(), TYPE_BY_EXT.bmp)
							.catch(() => null);
						if (!bytes) return null;
						try {
							const d = decodeBmp({ name: ref, bytes });
							const cv = document.createElement("canvas");
							cv.width = d.width;
							cv.height = d.height;
							cv.getContext("2d").putImageData(
								new ImageData(new Uint8ClampedArray(d.rgba), d.width, d.height),
								0,
								0,
							);
							return cv.toDataURL();
						} catch {
							return null;
						}
					})(),
				);
			}
			return icons.get(key);
		},
		async item(ref) {
			const up = ref.toUpperCase();
			await eng.cache.prefetchItem(up).catch(() => {});
			const it = eng.gameData.getItem(up, true);
			return it ?? null;
		},
		name(strref) {
			if (strref == null || strref < 0) return Promise.resolve("");
			if (!names.has(strref))
				names.set(
					strref,
					eng.prefetchString(strref).catch(() => ""),
				);
			return names.get(strref);
		},
	};
}

/** Resolve an item resref to {name, icon, item} once its data has been prefetched. */
function useItem(assets, ref) {
	const [info, setInfo] = useState(null);
	useEffect(() => {
		let alive = true;
		setInfo(null);
		if (!ref) return;
		(async () => {
			const item = await assets.item(ref);
			if (!alive || !item) return;
			const [name, icon] = await Promise.all([
				assets.name(item.ItemNameIdentified > 0 ? item.ItemNameIdentified : item.ItemName),
				assets.icon(item.ItemIcon || `I${ref}`),
			]);
			if (alive) setInfo({ name: name || ref, icon, item });
		})();
		return () => {
			alive = false;
		};
	}, [assets, ref]);
	return info;
}

function Slot({
	assets,
	slot,
	index,
	label,
	big,
	onSelect,
	onHover,
	onMove,
	selected,
	className = "",
}) {
	const ref = slot?.ItemResRef || "";
	const info = useItem(assets, ref);
	const qty = slot?.Usages?.[0] > 1 ? slot.Usages[0] : 0;
	return (
		<button
			type="button"
			class={`slot ${big ? "big" : ""} ${selected ? "sel" : ""} ${ref ? "full" : ""} ${className}`}
			title={info?.name ?? label ?? ""}
			draggable={Boolean(ref)}
			onDragStart={(e) => e.dataTransfer?.setData("text/plain", String(index))}
			onDragOver={(e) => onMove && e.preventDefault()}
			onDrop={(e) => {
				e.preventDefault();
				const from = Number(e.dataTransfer?.getData("text/plain"));
				if (Number.isInteger(from) && from !== index) onMove?.(from, index);
			}}
			onClick={() => (ref ? onSelect?.(slot, info) : onMove && onSelect?.(null, null))}
			onMouseEnter={() => onHover?.(ref ? (info?.name ?? ref) : (label ?? ""))}
			onMouseLeave={() => onHover?.("")}
		>
			{info?.icon ? <img src={info.icon} alt={info.name} /> : ref ? <span>·</span> : null}
			{!ref && label ? <i>{label}</i> : null}
			{qty ? <b>{qty}</b> : null}
		</button>
	);
}

/** Per-browser UI memory (window positions, dock widths): best-effort localStorage. */
const store = {
	get(key, fallback) {
		try {
			return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
		} catch {
			return fallback;
		}
	},
	set(key, value) {
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch {
			/* storage unavailable */
		}
	},
};

/** Keep a window's top-left inside its container (title bar always reachable). */
const clampPos = (el, pos) => {
	const p = el?.offsetParent?.getBoundingClientRect();
	if (!p) return pos;
	const w = el.offsetWidth;
	return {
		x: Math.round(Math.max(0, Math.min(pos.x, p.width - Math.min(w, p.width)))),
		y: Math.round(Math.max(0, Math.min(pos.y, p.height - 48))),
	};
};

/**
 * Window shell for every panel: title bar (drag to move, double-click to recentre), close
 * button, scrolling body. Position is remembered per window id and kept on screen.
 */
function Win({ id, title, onClose, z, onFocus, children, width, initial }) {
	const key = `grb.ui.win.${id}`;
	const [pos, setPos] = useState(() => store.get(key, initial));
	const root = useRef(null);
	const drag = useRef(null);
	useLayoutEffect(() => {
		const c = clampPos(root.current, pos);
		if (c.x !== pos.x || c.y !== pos.y) setPos(c);
	}, []);
	return (
		<section
			ref={root}
			class="win"
			role="dialog"
			aria-label={title}
			style={{ left: pos.x, top: pos.y, width, zIndex: z }}
			onPointerDown={() => onFocus(id)}
		>
			<header
				class="win-bar"
				role="toolbar"
				aria-label={`${title} window`}
				title="Drag to move · double-click to recentre"
				onPointerDown={(e) => {
					if (e.target.closest("button")) return;
					drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
					e.currentTarget.setPointerCapture(e.pointerId);
				}}
				onPointerMove={(e) => {
					const d = drag.current;
					if (d) setPos(clampPos(root.current, { x: e.clientX - d.dx, y: e.clientY - d.dy }));
				}}
				onPointerUp={() => {
					if (drag.current) store.set(key, pos);
					drag.current = null;
				}}
				onDblClick={() => {
					store.set(key, null);
					setPos(clampPos(root.current, initial));
				}}
			>
				<h2>{title}</h2>
				<button
					type="button"
					class="win-x"
					aria-label={`Close ${title}`}
					onClick={() => onClose(id)}
				>
					×
				</button>
			</header>
			<div class="win-body">{children}</div>
		</section>
	);
}

/** Portrait tile: the actor's CRE portrait BMP, or a letter placeholder until it loads. */
function Portrait({ assets, pc, large }) {
	const ref = large ? pc.LargePortrait : pc.SmallPortrait;
	const [url, setUrl] = useState(null);
	useEffect(() => {
		let alive = true;
		setUrl(null);
		assets.portrait(ref).then((u) => alive && setUrl(u));
		return () => {
			alive = false;
		};
	}, [assets, ref]);
	return url ? (
		<img class="portrait" src={url} alt="" />
	) : (
		<span class="face">{charName(pc).slice(0, 1)}</span>
	);
}

/** Which party member a window shows: portrait chips, one per PC. */
function PartyPicker({ assets, pcs, current, onPick }) {
	if (pcs.length < 2) return null;
	return (
		<div class="who" role="tablist" aria-label="Party member">
			{pcs.map((pc) => (
				<button
					type="button"
					role="tab"
					key={pc.getGlobalID()}
					class={pc === current ? "on" : ""}
					aria-selected={pc === current}
					title={charName(pc)}
					onClick={() => onPick(pc)}
				>
					<Portrait assets={assets} pc={pc} />
					<span>{charName(pc)}</span>
				</button>
			))}
		</div>
	);
}

const className = (eng, pc) => {
	const id = pc.getStat(IE.IE_CLASS);
	const raw = pc.services?.id2ClassName?.[id] ?? `Class ${id}`;
	return raw.replaceAll("_", " / ");
};
const charName = (pc) => pc.getName?.(-1) || pc.getScriptName?.() || "Unnamed";

function InventoryWin({ eng, assets, pc, pcs, setPc }) {
	const [hover, setHover] = useState("");
	const [sel, setSel] = useState(null); // {index, slot, info}
	const [msg, setMsg] = useState("");
	const [qty, setQty] = useState(0); // 0 = move the whole stack
	const inv = pc.inventory;
	const L = eng.slotLayout();
	const at = (i) => inv.getSlotItem(i);
	const selStack =
		sel && at(sel.index)?.Flags & 0x80 /* STACKED */ ? (at(sel.index)?.Usages[0] ?? 0) : 0;
	const moveQty = selStack > 1 ? Math.min(Math.max(qty, 1), selStack) : 0;
	const area = pc.getCurrentArea?.();
	const move = async (from, to) => {
		const r = eng.moveInventoryItem(
			pc,
			from,
			to,
			from === sel?.index && moveQty < selStack ? moveQty : 0,
		);
		if (r.ok) {
			setMsg("");
			setSel(null);
		} else {
			const text = r.hc != null ? await eng.getHCStringAsync?.(r.hc) : "";
			setMsg(text || "That item can't go there.");
		}
	};
	// click an item, then click a slot to move it; clicking another item swaps/merges; or drag & drop
	const onSlot = (i) => (slot, info) => {
		if (sel && sel.index !== i) return void move(sel.index, i);
		setSel(slot ? { index: i, slot, info } : null);
	};
	const mk = (i, label, big, area) =>
		i == null || i < 0 ? null : (
			<Slot
				key={i}
				assets={assets}
				index={i}
				slot={at(i)}
				label={label}
				big={big}
				className={area ? `ga-${area}` : ""}
				selected={sel?.index === i}
				onSelect={onSlot(i)}
				onHover={setHover}
				onMove={move}
			/>
		);
	const drop = () => {
		if (!sel || !area) return;
		const taken = inv.removeItem(sel.index);
		if (taken) area.addItemToLocation(pc.Pos, taken);
		setSel(null);
	};
	const use = () => {
		const ref = sel?.slot?.ItemResRef;
		if (ref && eng.canIssuePlayerCommand?.()) eng.useItemCommand(pc, ref.toUpperCase());
	};
	const hp = pc.getStat(IE.IE_HITPOINTS);
	const mhp = pc.getStat(IE.IE_MAXHITPOINTS);
	const cd = eng.combatDetails(pc, 0);
	const dmg = eng.damageRange(cd);
	const acTip = cd.AC
		? `Natural ${cd.AC.Natural}, armor ${cd.AC.Armor}, shield ${cd.AC.Shield}, deflection ${cd.AC.Deflection}, dexterity ${cd.AC.Dexterity}, other ${cd.AC.Generic}`
		: "";
	const stat = (value, label, tip) => (
		<div class="tile" title={tip}>
			<b>{value}</b>
			<span>{label}</span>
		</div>
	);
	return (
		<div class="inv">
			<PartyPicker assets={assets} pcs={pcs} current={pc} onPick={setPc} />
			<div class="inv-top">
				<section class="doll" aria-label="Equipment">
					{mk(L.helm, "Head", false, "helm")}
					{mk(L.amulet, "Neck", false, "amulet")}
					{mk(L.cloak, "Cloak", false, "cloak")}
					{mk(L.armor, "Armor", true, "armor")}
					<div class="ga-fig figure" aria-hidden="true">
						<Portrait assets={assets} pc={pc} large />
					</div>
					{mk(L.shield, "Shield", true, "shield")}
					{mk(L.gloves, "Hands", false, "gloves")}
					{mk(L.rings[0], "Ring", false, "ring1")}
					{mk(L.rings[1], "Ring", false, "ring2")}
					{mk(L.belt, "Belt", false, "belt")}
					{mk(L.boots, "Boots", false, "boots")}
				</section>
				<section class="inv-side">
					<div class="tiles">
						{stat(pc.getStat(IE.IE_ARMORCLASS), "AC", acTip)}
						{stat(`${hp}/${mhp}`, "HP")}
						{stat(pc.getStat(IE.IE_TOHIT), "THAC0")}
						{stat(
							dmg ? `${dmg.min}–${dmg.max}` : "—",
							"Damage",
							"Main-hand weapon, including strength and proficiency",
						)}
						{stat(pc.getStat(IE.IE_NUMBEROFATTACKS) / 2, "Attacks")}
					</div>
					<h4>Weapons</h4>
					<div class="row">{L.weapons.map((i) => mk(i, "Wpn"))}</div>
					<h4>Quiver</h4>
					<div class="row">{L.quiver.map((i) => mk(i, "Ammo"))}</div>
					<h4>Quick items</h4>
					<div class="row">{L.quick.map((i) => mk(i, "Item"))}</div>
				</section>
			</div>
			<h4>Backpack</h4>
			<div class="pack">{L.backpack.map((i) => mk(i))}</div>
			<footer class="win-foot">
				<span class="gold" title="Party gold">
					⛁ {eng.game.partyGold}
				</span>
				<span class="weight" title="Carried weight">
					{inv.Weight ?? 0} lb
				</span>
				<span class={`hint ${msg ? "err" : ""}`}>
					{msg ||
						hover ||
						(sel
							? `${sel.info?.name ?? ""} — pick a slot`
							: "Click an item, then a slot · or drag")}
				</span>
				{selStack > 1 && (
					<span class="qty" title="How many to move when you click a destination slot">
						<button type="button" onClick={() => setQty(Math.max(1, (qty || selStack) - 1))}>
							−
						</button>
						<b>{qty ? Math.min(qty, selStack) : selStack}</b>
						<button type="button" onClick={() => setQty(Math.min(selStack, (qty || selStack) + 1))}>
							+
						</button>
						<button type="button" onClick={() => setQty(0)}>
							All
						</button>
					</span>
				)}
				<button type="button" class="btn" disabled={!sel} onClick={use}>
					Use
				</button>
				<button type="button" class="btn" disabled={!sel || !area} onClick={drop}>
					Drop
				</button>
			</footer>
		</div>
	);
}

function CharacterWin({ eng, assets, pc, pcs, setPc }) {
	const [tab, setTab] = useState("overview");
	const [note, setNote] = useState("");
	const gender = pc.getStat(IE.IE_SEX) === 2 ? "Female" : "Male";
	const row = (label, value) => (
		<div class="kv" key={label}>
			<span>{label}</span>
			<b>{value}</b>
		</div>
	);
	const cd = eng.combatDetails(pc, 0);
	const dmg = eng.damageRange(cd);
	const str = pc.getStat(IE.IE_STR);
	const extra = pc.getStat(IE.IE_STREXTRA);
	const tabs = [
		["overview", "Overview"],
		["saves", "Saves & resistances"],
	];
	return (
		<div class="rec">
			<PartyPicker assets={assets} pcs={pcs} current={pc} onPick={setPc} />
			<div class="rec-grid">
				<aside class="rec-id">
					<Portrait assets={assets} pc={pc} large />
					<b>{charName(pc)}</b>
					<span class="muted">{className(eng, pc)}</span>
					<span class="muted">{gender}</span>
					{(() => {
						const lu = eng.canLevelUp(pc);
						return (
							<button
								type="button"
								class="btn primary"
								disabled={!lu.can}
								title={
									lu.can
										? `Advance to level ${lu.newLevel}`
										: lu.reason === "unsupported-class"
											? "This class combination is not supported yet"
											: "Not enough experience"
								}
								onClick={async () => {
									const r = await eng.levelUp(pc);
									setNote(
										r.ok
											? `${r.classes.map((c) => `${c.name[0]}${c.name.slice(1).toLowerCase()} ${c.level} → ${c.newLevel}`).join(", ")}  (+${r.hp} HP)`
											: "Can't level up.",
									);
								}}
							>
								Level up
							</button>
						);
					})()}
					{note && <span class="msg">{note}</span>}
					{eng.classProgress(pc).map((c) => (
						<div class="xp" key={c.name}>
							<div class="xp-line">
								<span>
									{c.name[0]}
									{c.name.slice(1).toLowerCase()}
								</span>
								<b>Level {c.level}</b>
							</div>
							<span class="xp-bar" aria-hidden="true">
								<i
									style={{
										width: `${c.next ? Math.max(0, Math.min(100, (c.xp / c.next) * 100)) : 100}%`,
									}}
								/>
							</span>
							<small>{c.next ? `${c.xp} / ${c.next} XP` : `${c.xp} XP`}</small>
						</div>
					))}
					{row("Lore", Math.max(0, pc.getStat(IE.IE_LORE)))}
					{row("Reputation", eng.game.reputation)}
				</aside>
				<section>
					<div class="tabs" role="tablist">
						{tabs.map(([id, label]) => (
							<button
								type="button"
								role="tab"
								key={id}
								class={tab === id ? "on" : ""}
								aria-selected={tab === id}
								onClick={() => setTab(id)}
							>
								{label}
							</button>
						))}
					</div>
					{tab === "overview" && (
						<div class="cols">
							<div>
								<h4>Abilities</h4>
								{ABILITIES.map(([n, stat]) =>
									row(
										n,
										stat === IE.IE_STR && str === 18 && extra ? `18/${extra}` : pc.getStat(stat),
									),
								)}
							</div>
							<div>
								<h4>Combat</h4>
								{row("Armor class", pc.getStat(IE.IE_ARMORCLASS))}
								{row(
									"Hit points",
									`${pc.getStat(IE.IE_HITPOINTS)} / ${pc.getStat(IE.IE_MAXHITPOINTS)}`,
								)}
								{row("THAC0", pc.getStat(IE.IE_TOHIT))}
								{row("Attacks / round", pc.getStat(IE.IE_NUMBEROFATTACKS) / 2)}
								{dmg && row("Damage", `${dmg.min}–${dmg.max}`)}
							</div>
							{cd.AC && (
								<div>
									<h4>Armor class breakdown</h4>
									{row("Natural", cd.AC.Natural)}
									{row("Armor", cd.AC.Armor)}
									{row("Shield", cd.AC.Shield)}
									{row("Deflection", cd.AC.Deflection)}
									{row("Dexterity", cd.AC.Dexterity)}
									{row("Other", cd.AC.Generic)}
								</div>
							)}
							{cd.ToHitStats && (
								<div>
									<h4>To-hit breakdown</h4>
									{row("Base THAC0", cd.ToHitStats.Base)}
									{row("Weapon", cd.ToHitStats.Weapon)}
									{row("Proficiency", cd.ToHitStats.Proficiency)}
									{row("Ability", cd.ToHitStats.Ability)}
									{row("Other", cd.ToHitStats.Generic)}
								</div>
							)}
						</div>
					)}
					{tab === "saves" && (
						<div class="cols">
							<div>
								<h4>Saving throws</h4>
								{SAVES.map(([n, stat]) => row(n, pc.getStat(stat)))}
							</div>
							<div>
								<h4>Resistances</h4>
								{RESISTS.map(([n, stat]) => row(n, `${pc.getStat(stat)}%`))}
							</div>
						</div>
					)}
				</section>
			</div>
		</div>
	);
}

/** Spell icon + name for one spellbook entry, resolved asynchronously. */
function useSpell(eng, assets, ref) {
	const [info, setInfo] = useState(null);
	useEffect(() => {
		let alive = true;
		(async () => {
			await eng.cache.prefetchSpell(ref).catch(() => {});
			const spl = eng.gameData.getSpell(ref, true);
			if (!spl || !alive) return;
			const [name, icon] = await Promise.all([
				assets.name(spl.SpellName),
				assets.icon(spl.SpellbookIcon ?? ""),
			]);
			if (alive) setInfo({ name, icon });
		})();
		return () => {
			alive = false;
		};
	}, [assets, eng, ref]);
	return info;
}

function KnownRow({ eng, assets, entry, canMemorize, onMemorize }) {
	const info = useSpell(eng, assets, entry.ref);
	return (
		<button
			type="button"
			class={`spell ${entry.mem ? "ready" : ""}`}
			disabled={!canMemorize}
			onClick={onMemorize}
			title={canMemorize ? "Memorize" : "No free slot at this level"}
		>
			{info?.icon ? <img src={info.icon} alt="" /> : <span class="ph" />}
			<span>{info?.name || entry.ref}</span>
			{entry.mem ? <b>×{entry.mem}</b> : null}
		</button>
	);
}

function SlotIcon({ eng, assets, ref_, ready, onClick }) {
	const info = useSpell(eng, assets, ref_ ?? "");
	return (
		<button
			type="button"
			class={`mslot ${ref_ ? (ready ? "ready" : "pending") : "empty"}`}
			disabled={!ref_}
			onClick={onClick}
			title={
				ref_
					? `${info?.name ?? ref_} — ${ready ? "ready" : "needs rest"} · click to forget`
					: "Empty slot"
			}
		>
			{ref_ && info?.icon ? <img src={info.icon} alt="" /> : null}
		</button>
	);
}

/** Spellbook: Known (book tabs + level pager) | Memorized (slots per level). */
function SpellsWin({ eng, assets, pc, pcs, setPc }) {
	const book = pc.spellbook;
	const types = [];
	for (let type = 0; book && type < book.getTypes(); type++) {
		const known = Array.from(
			{ length: book.getSpellLevelCount(type) },
			(_, l) => book.spells[type][l],
		).some((sm) => sm.knownSpells.length || sm.SlotCount);
		if (known) types.push(type);
	}
	const [type, setType] = useState(null);
	const [lvl, setLvl] = useState(0);
	const [, bump] = useState(0);
	const t = types.includes(type) ? type : (types[0] ?? 0);
	const levels = book ? book.getSpellLevelCount(t) : 0;
	const L = Math.min(lvl, Math.max(0, levels - 1));
	const sm = book?.spells[t]?.[L];
	const countMem = (sml, ref) =>
		sml.memorizedSpells.filter((m) => m.SpellResRef.toUpperCase() === ref.toUpperCase()).length;
	const free = sm ? sm.SlotCountWithBonus - sm.memorizedSpells.length : 0;
	return (
		<div class="spells">
			<PartyPicker assets={assets} pcs={pcs} current={pc} onPick={setPc} />
			{types.length === 0 && <p class="muted">{charName(pc)} knows no spells.</p>}
			{types.length > 0 && (
				<>
					<div class="tabs" role="tablist">
						{types.map((ty) => (
							<button
								type="button"
								role="tab"
								key={ty}
								class={ty === t ? "on" : ""}
								onClick={() => setType(ty)}
							>
								{BOOKS[ty] ?? `Book ${ty}`}
							</button>
						))}
					</div>
					<div class="cols">
						<div>
							<h4>Known</h4>
							<div class="pager">
								<button
									type="button"
									disabled={L <= 0}
									onClick={() => setLvl(L - 1)}
									aria-label="Previous level"
								>
									‹
								</button>
								<b>Level {L + 1}</b>
								<button
									type="button"
									disabled={L >= levels - 1}
									onClick={() => setLvl(L + 1)}
									aria-label="Next level"
								>
									›
								</button>
							</div>
							{sm?.knownSpells.length === 0 && <p class="muted">No spells known at this level.</p>}
							{sm?.knownSpells.map((ks) => (
								<KnownRow
									key={ks.SpellResRef}
									eng={eng}
									assets={assets}
									entry={{ ref: ks.SpellResRef, mem: countMem(sm, ks.SpellResRef) }}
									canMemorize={free > 0}
									onMemorize={() => {
										eng.memorizeSpell(pc, t, L, ks.SpellResRef);
										bump((n) => n + 1);
									}}
								/>
							))}
						</div>
						<div>
							<h4>Memorized</h4>
							{Array.from({ length: levels }, (_, l) => {
								const m = book.spells[t][l];
								if (!m.SlotCountWithBonus && !m.memorizedSpells.length) return null;
								const total = Math.max(m.SlotCountWithBonus, m.memorizedSpells.length);
								return (
									<div key={l} class="mrow">
										<span class="lv">{l + 1}</span>
										<div class="mslots">
											{Array.from({ length: total }, (_, i) => {
												const ms = m.memorizedSpells[i];
												return (
													<SlotIcon
														key={i}
														eng={eng}
														assets={assets}
														ref_={ms?.SpellResRef}
														ready={Boolean(ms?.Flags)}
														onClick={() => {
															eng.unmemorizeSpell(pc, t, l, ms.SpellResRef);
															bump((n) => n + 1);
														}}
													/>
												);
											})}
										</div>
									</div>
								);
							})}
							<p class="muted">New picks become ready after the party rests.</p>
						</div>
					</div>
				</>
			)}
		</div>
	);
}

const REASONS = {
	gold: "Not enough gold.",
	stock: "Not enough in stock.",
	space: "No room in that backpack.",
	unsellable: "The merchant won't buy that.",
	"not-for-sale": "This merchant isn't selling.",
	"no-identify": "This merchant doesn't identify items.",
	identified: "Already identified.",
	unavailable: "That room isn't available.",
	"not-an-inn": "This isn't an inn.",
	caught: "You were caught stealing!",
	"no-steal": "You can't steal that.",
	missing: "That item isn't there.",
};

/** Barter window over an engine StoreSession (eng.openStoreSession): Buy / Sell / Identify,
 * plus Rooms (inns), Drinks (taverns) and Cures (temples). All rules live in the engine. */
function StoreWin({ eng, assets, pc, pcs, setPc, storeRef, openStore }) {
	const [sess, setSess] = useState(null); // null = none/loading, false = not found
	const [tab, setTab] = useState("buy");
	const [msg, setMsg] = useState({ text: "", ok: true });
	const [input, setInput] = useState(storeRef ?? "");
	const [, bump] = useState(0);
	useEffect(() => {
		setInput(storeRef ?? "");
		setSess(null);
		if (!storeRef) return;
		let alive = true;
		eng
			.openStoreSession(storeRef)
			.then(async (s) => {
				if (s) await assets.name(s.store.StoreName);
				if (alive) setSess(s ?? false);
			})
			.catch(() => alive && setSess(false));
		return () => {
			alive = false;
		};
	}, [eng, assets, storeRef]);
	const done = (r, okText) => {
		setMsg({ ok: r.ok, text: r.ok ? okText : (REASONS[r.reason] ?? "That didn't work.") });
		if (r.closed) openStore(""); // a failed theft ends the visit
		bump((n) => n + 1);
	};
	const L = eng.slotLayout();
	const sellables = [];
	if (sess) {
		for (const i of [...L.quick, ...L.backpack]) {
			const slot = pc.inventory.getSlotItem(i);
			if (slot?.ItemResRef) sellables.push([i, slot]);
		}
	}
	const type = sess?.store.Type;
	const tabs = [
		["buy", "Buy"],
		["sell", "Sell"],
		["identify", "Identify"],
	];
	if (sess && sess.store.Flags & 8 /* StoreActionFlags.Steal */) tabs.push(["steal", "Steal"]);
	if (type === 2) tabs.push(["rooms", "Rooms"]);
	if (sess?.store.drinks.length) tabs.push(["drinks", "Drinks"]);
	if (sess?.store.cures.length) tabs.push(["cures", "Cures"]);
	const cur = tabs.some(([id]) => id === tab) ? tab : "buy";
	const ROOMS = ["Peasant", "Merchant", "Noble", "Royal"];
	return (
		<div class="store">
			<PartyPicker assets={assets} pcs={pcs} current={pc} onPick={setPc} />
			<form
				class="storepick"
				onSubmit={(e) => {
					e.preventDefault();
					openStore(input.trim());
				}}
			>
				<input
					value={input}
					onInput={(e) => setInput(e.currentTarget.value)}
					placeholder="store resref (e.g. STO0101)"
				/>
				<button type="submit">Open</button>
				<span class="gold">⛁ {eng.game.partyGold}</span>
			</form>
			{msg.text && <p class={msg.ok ? "msg" : "msg bad"}>{msg.text}</p>}
			{sess === false && <p class="muted">Store not found.</p>}
			{!storeRef && <p class="muted">Talk to a merchant, or enter a store resref.</p>}
			{sess && (
				<>
					<div class="tabs" role="tablist">
						{tabs.map(([id, label]) => (
							<button
								type="button"
								role="tab"
								key={id}
								class={cur === id ? "on" : ""}
								onClick={() => setTab(id)}
							>
								{label}
							</button>
						))}
					</div>
					{cur === "buy" &&
						sess.store.items.map((si, idx) => (
							<StoreRow
								key={`${idx}${si.ItemResRef}`}
								assets={assets}
								ref_={si.ItemResRef}
								cost={sess.price("sell", si.ItemResRef)}
								label="Buy"
								sub={si.InfiniteSupply === -1 ? "∞" : `x${si.AmountInStock}`}
								onAct={() => done(sess.buy(pc, idx), `Bought ${si.ItemResRef}.`)}
							/>
						))}
					{cur === "sell" &&
						sellables.map(([i, slot]) => {
							const can = sess.actionsFor(pc, slot) & 2; /* StoreActionFlags.Sell */
							return (
								<StoreRow
									key={i}
									assets={assets}
									ref_={slot.ItemResRef}
									cost={sess.price("buy", slot.ItemResRef, slot.Usages?.[0] ?? 1)}
									label="Sell"
									disabled={!can}
									sub={can ? "" : "not wanted"}
									onAct={() => done(sess.sell(pc, i), `Sold ${slot.ItemResRef}.`)}
								/>
							);
						})}
					{cur === "steal" &&
						sess.store.items.map((si, idx) => (
							<StoreRow
								key={`${idx}${si.ItemResRef}`}
								assets={assets}
								ref_={si.ItemResRef}
								cost={0}
								label="Steal"
								sub={`${Math.max(0, Math.min(100, pc.getStat(IE.IE_PICKPOCKET) - 1 - sess.store.StealFailureChance))}%`}
								onAct={() => done(sess.steal(pc, idx), `You lifted ${si.ItemResRef}.`)}
							/>
						))}
					{cur === "identify" &&
						sellables
							.filter(([, slot]) => !(slot.Flags & 1))
							.map(([i, slot]) => (
								<StoreRow
									key={i}
									assets={assets}
									ref_={slot.ItemResRef}
									cost={sess.store.IDPrice}
									label="Identify"
									onAct={() => done(sess.identify(pc, i), `Identified ${slot.ItemResRef}.`)}
								/>
							))}
					{cur === "rooms" &&
						ROOMS.map((n, tier) => (
							<div class="srow" key={n}>
								<span class="nm">{n} room</span>
								<b>{sess.store.RoomPrices[tier]}</b>
								<button
									type="button"
									disabled={!(sess.store.AvailableRooms & (1 << tier))}
									onClick={() => done(sess.rentRoom(tier), `Rented a ${n.toLowerCase()} room.`)}
								>
									Rent
								</button>
							</div>
						))}
					{cur === "drinks" &&
						sess.store.drinks.map((d, i) => (
							<div class="srow" key={i}>
								<span class="nm">Drink #{i + 1}</span>
								<b>{d.Price}</b>
								<button type="button" onClick={() => done(sess.buyDrink(i), "Cheers!")}>
									Buy
								</button>
							</div>
						))}
					{cur === "cures" &&
						sess.store.cures.map((c, i) => (
							<div class="srow" key={i}>
								<span class="nm">{c.CureResRef}</span>
								<b>{c.Price}</b>
								<button
									type="button"
									onClick={() => done(sess.buyCure(i, pc), `Cured ${charName(pc)}.`)}
								>
									Cast on {charName(pc)}
								</button>
							</div>
						))}
				</>
			)}
		</div>
	);
}

function StoreRow({ assets, ref_, cost, label, onAct, disabled, sub }) {
	const info = useItem(assets, ref_);
	return (
		<div class="srow">
			{info?.icon ? <img src={info.icon} alt="" /> : <span class="ph" />}
			<span class="nm">
				{info?.name ?? ref_} {sub ? <i>{sub}</i> : null}
			</span>
			<b>{cost}</b>
			<button type="button" disabled={disabled} onClick={onAct}>
				{label}
			</button>
		</div>
	);
}

/** One container item: icon, resolved name, stack size; the whole row takes it. */
function LootRow({ assets, entry, onTake, disabled }) {
	const info = useItem(assets, entry.resref);
	const qty = entry.usages?.[0] > 1 ? entry.usages[0] : 0;
	return (
		<button
			type="button"
			class="lrow"
			disabled={disabled}
			title={`Take ${info?.name ?? entry.resref}`}
			onClick={onTake}
		>
			<span class="ic">{info?.icon ? <img src={info.icon} alt="" /> : null}</span>
			<span class="nm">{info?.name ?? entry.resref}</span>
			{qty ? <b>×{qty}</b> : null}
			<span class="take" aria-hidden="true">
				Take
			</span>
		</button>
	);
}

/**
 * Container / ground-pile contents (GemRB GUICONT: the container window opened by
 * Container::Open → GameControl). Interim DOM projection: the host owns the take logic
 * (Inventory::RemoveItem → AddSlotItem); this only lists and forwards clicks.
 */
function LootWin({ assets, loot }) {
	const { title, actor, items, onTake, onTakeAll } = loot;
	const canTake = loot.canTake(); // re-evaluated on the 4 Hz projection tick
	return (
		<div class="loot">
			<p class="loot-who">
				<span>
					Looting as <b>{actor}</b>
				</span>
				<span>
					{items.length} item{items.length === 1 ? "" : "s"}
				</span>
			</p>
			<section class="loot-list" aria-label={`${title} contents`}>
				{items.map((it, idx) => (
					<LootRow
						key={`${it.slot}:${it.resref}`}
						assets={assets}
						entry={it}
						disabled={!canTake}
						onTake={() => onTake(idx)}
					/>
				))}
				{items.length === 0 && <p class="muted loot-empty">Empty</p>}
			</section>
			<div class="loot-foot">
				<button
					type="button"
					class="primary"
					disabled={!canTake || !items.length}
					onClick={onTakeAll}
				>
					Take all
				</button>
			</div>
		</div>
	);
}

/** Icon button for one actionable thing (item or spell) with a count badge and tooltip. */
function ActionButton({
	assets,
	eng,
	kind,
	ref_,
	count,
	equipped,
	armed,
	disabled,
	onClick,
	label,
}) {
	const [info, setInfo] = useState(null);
	useEffect(() => {
		let alive = true;
		(async () => {
			if (kind === "spell") {
				await eng.cache.prefetchSpell(ref_).catch(() => {});
				const spl = eng.gameData.getSpell(ref_, true);
				if (!spl || !alive) return;
				const [name, icon] = await Promise.all([
					assets.name(spl.SpellName),
					assets.icon(spl.SpellbookIcon ?? ""),
				]);
				if (alive) setInfo({ name, icon });
			} else {
				const item = await assets.item(ref_);
				if (!item || !alive) return;
				const [name, icon] = await Promise.all([
					assets.name(item.ItemNameIdentified > 0 ? item.ItemNameIdentified : item.ItemName),
					assets.icon(item.ItemIcon || `I${ref_}`),
				]);
				if (alive) setInfo({ name, icon });
			}
		})();
		return () => {
			alive = false;
		};
	}, [assets, eng, kind, ref_]);
	const title = `${info?.name || ref_}${label ? ` — ${label}` : ""}`;
	return (
		<button
			type="button"
			class={`ab ${kind} ${equipped ? "equipped" : ""} ${armed ? "armed" : ""}`}
			title={title}
			aria-label={title}
			disabled={disabled}
			onClick={onClick}
		>
			{info?.icon ? (
				<img src={info.icon} alt="" />
			) : (
				<span>{(info?.name || ref_).slice(0, 2)}</span>
			)}
			{count > 1 ? <b>{count}</b> : null}
		</button>
	);
}

/** Bottom action bar for the selected character: quick weapons, usable items, memorized
 * spells. Click arms/uses; armed targets are shown with a cancel affordance. */
function ActionBar({ eng, assets, pc, api }) {
	const blocked = !eng.canIssuePlayerCommand?.();
	const armed = api.getArmed?.() ?? null;
	const inv = pc.inventory;
	const L = eng.slotLayout();
	// ActionsWindow.py:1581–1635 reads the quickslot mapping, including fist and magic slots.
	const weapons = L.weapons.map((_, i) => eng.getQuickWeapon(pc, i));
	const equippedSlot = inv.getEquippedSlot();
	// usable consumables across quick + backpack slots, deduped by resref
	const items = new Map();
	for (const i of [...L.quick, ...L.backpack]) {
		const slot = inv.getSlotItem(i);
		const ref = slot?.ItemResRef?.toUpperCase();
		if (!ref || !/^(POTN|SCRL|WAND)/.test(ref) || !(slot.Usages?.[0] > 0)) continue;
		items.set(ref, (items.get(ref) ?? 0) + (slot.Usages[0] || 1));
	}
	// memorized spells grouped by level, deduped with a count
	const spells = [];
	const book = pc.spellbook;
	if (book) {
		for (let type = 0; type < book.getTypes(); type++) {
			for (let lvl = 0; lvl < book.getSpellLevelCount(type); lvl++) {
				const counts = new Map();
				for (const ms of book.spells[type][lvl].memorizedSpells)
					if (ms.Flags) counts.set(ms.SpellResRef, (counts.get(ms.SpellResRef) ?? 0) + 1);
				for (const [ref, n] of counts) spells.push({ ref, n, lvl, type });
			}
		}
	}
	const hp = pc.getStat(IE.IE_HITPOINTS);
	const mhp = Math.max(1, pc.getStat(IE.IE_MAXHITPOINTS));
	const who = (
		<div class="ab-who">
			<Portrait assets={assets} pc={pc} />
			<div class="ab-who-txt">
				<span class="ab-who-line">
					<b>{charName(pc)}</b>
					<small>
						{hp}/{mhp}
					</small>
				</span>
				<span class="ab-hp">
					<i style={{ width: `${Math.max(0, Math.min(100, (hp / mhp) * 100))}%` }} />
				</span>
				<button
					type="button"
					class="ab-stop"
					title="Stop all selected characters"
					onClick={() => eng.stopParty()}
				>
					■ Stop
				</button>
			</div>
			{armed && (
				<button type="button" class="ab-cancel" onClick={() => api.onCancel?.()}>
					Cancel ✕<small>pick a target</small>
				</button>
			)}
		</div>
	);
	const weaponRow = (
		<div class="ab-row">
			{weapons.map(({ slot, item }, i) => {
				const single = slot === Inventory.getFistSlot() || slot === Inventory.getMagicSlot();
				return item?.ItemResRef &&
					(!single || weapons.findIndex((weapon) => weapon.slot === slot) === i) ? (
					<ActionButton
						key={i}
						assets={assets}
						eng={eng}
						kind="item"
						ref_={item.ItemResRef}
						equipped={equippedSlot === slot}
						disabled={blocked}
						label={equippedSlot === slot ? "Attack with" : "Equip"}
						onClick={() => eng.pressQuickWeapon(pc, i)}
					/>
				) : (
					<span key={i} class="ab empty" />
				);
			})}
		</div>
	);
	const itemRow = (
		<div class="ab-row">
			{[...items].map(([ref, n]) => (
				<ActionButton
					key={ref}
					assets={assets}
					eng={eng}
					kind="item"
					ref_={ref}
					count={n}
					armed={armed === ref}
					disabled={blocked}
					label={ref.startsWith("POTN") ? "Drink" : "Use on a target"}
					onClick={() => api.onUseItem?.(pc, ref)}
				/>
			))}
			{items.size === 0 && <span class="muted">No usable items</span>}
		</div>
	);
	const spellRow = (
		<div class="ab-row">
			{spells.map((sp, idx) => (
				<>
					{idx > 0 && (spells[idx - 1].lvl !== sp.lvl || spells[idx - 1].type !== sp.type) && (
						<span class="sep" />
					)}
					<ActionButton
						key={`${sp.type}${sp.lvl}${sp.ref}`}
						assets={assets}
						eng={eng}
						kind="spell"
						ref_={sp.ref}
						count={sp.n}
						armed={armed === sp.ref}
						disabled={blocked}
						label={`${BOOKS[sp.type] ?? "Spell"} level ${sp.lvl + 1}`}
						onClick={() => api.onCast?.(pc, sp.ref, sp.type)}
					/>
				</>
			))}
			{spells.length === 0 && <span class="muted">No memorized spells</span>}
		</div>
	);
	const formation = (
		<select
			class="ab-form"
			value={eng.getFormationInfo().selected}
			onChange={(e) => eng.setFormation(Number(e.currentTarget.value))}
			aria-label="Party formation"
		>
			{eng.getFormationInfo().names.map((n, i) => (
				<option key={i} value={i}>
					{n}
				</option>
			))}
		</select>
	);
	return (
		<Dock
			id="actionbar"
			label={`${charName(pc)} actions`}
			sections={[
				{ id: "who", body: who, width: 170, min: 150 },
				{ id: "weapons", title: "Weapons", body: weaponRow, width: 200, min: 60 },
				{ id: "items", title: "Items", body: itemRow, width: 200, min: 60 },
				{ id: "spells", title: "Spells", body: spellRow, fill: true, min: 120 },
				{ id: "formation", title: "Formation", body: formation, width: 150, min: 90 },
			]}
		/>
	);
}

/**
 * Full-width action dock pinned to the bottom of the viewport. Sections sit side by side,
 * separated by drag handles that resize them (widths persisted per section; double-click a
 * handle to reset). Each section clips its content and scrolls horizontally — the mouse wheel
 * scrolls sideways too. One `fill` section takes the remaining width; a handle resizes the
 * neighbour that is not the filler.
 */
function Dock({ id, label, sections }) {
	const key = `grb.ui.${id}.widths`;
	const [widths, setWidths] = useState(() => {
		try {
			return JSON.parse(localStorage.getItem(key) ?? "null") ?? {};
		} catch {
			return {};
		}
	});
	const drag = useRef(null);
	const save = (w) => {
		try {
			localStorage.setItem(key, JSON.stringify(w));
		} catch {
			/* storage unavailable */
		}
	};
	const widthOf = (s) => widths[s.id] ?? s.width;
	const out = [];
	sections.forEach((s, i) => {
		if (i > 0) {
			const a = sections[i - 1];
			// resize the left neighbour unless it is the filler, else the right one (inverted)
			const target = a.fill ? s : a;
			const sign = a.fill ? -1 : 1;
			out.push(
				<hr
					key={`h-${s.id}`}
					class="dock-handle"
					aria-orientation="vertical"
					aria-label={`Resize ${target.title ?? target.id}`}
					title="Drag to resize · double-click to reset"
					onPointerDown={(e) => {
						const el = e.currentTarget.parentElement.querySelector(`[data-sec="${target.id}"]`);
						drag.current = { x: e.clientX, w: el.getBoundingClientRect().width };
						e.currentTarget.setPointerCapture(e.pointerId);
					}}
					onPointerMove={(e) => {
						const d = drag.current;
						if (!d) return;
						const w = Math.max(target.min ?? 40, Math.round(d.w + sign * (e.clientX - d.x)));
						setWidths((o) => ({ ...o, [target.id]: w }));
					}}
					onPointerUp={() => {
						if (drag.current) setWidths((o) => (save(o), o));
						drag.current = null;
					}}
					onDblClick={() =>
						setWidths((o) => {
							const { [target.id]: _, ...rest } = o;
							save(rest);
							return rest;
						})
					}
				/>,
			);
		}
		out.push(
			<section
				key={s.id}
				class={`dock-sec ${s.fill ? "fill" : ""}`}
				data-sec={s.id}
				aria-label={s.title}
				style={s.fill ? { minWidth: s.min } : { flexBasis: widthOf(s), minWidth: s.min }}
			>
				{s.title && <h5>{s.title}</h5>}
				<div
					class="dock-scroll"
					onWheel={(e) => {
						const el = e.currentTarget;
						if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
							el.scrollLeft += e.deltaY;
							e.preventDefault();
						}
					}}
				>
					{s.body}
				</div>
			</section>,
		);
	});
	return (
		<div class="actionbar dock" role="toolbar" aria-label={label}>
			{out}
		</div>
	);
}

const MENU = [
	["inventory", "Inventory", "I", "🎒"],
	["character", "Character record", "C", "🛡"],
	["spells", "Spells", "S", "📖"],
	["store", "Barter", "B", "⚖"],
	["log", "Game log", "L", "📜"],
	["pause", "Pause / resume", "Space", "⏯"],
	["rest", "Rest", "Z", "🛏"],
];

/** Left rail: one button per game window / command, with its hotkey. */
function Menu({ open, toggle, eng }) {
	const log = document.getElementById("combatlog");
	const logOpen = log ? log.style.display !== "none" : false;
	const unread = Number(log?.dataset.unread ?? 0);
	return (
		<nav class="rail" aria-label="Game windows">
			{MENU.map(([id, label, key, glyph]) => {
				const on = id === "log" ? logOpen : id === "pause" ? eng?.isPaused() : open[id];
				return (
					<button
						type="button"
						key={id}
						class={on ? "on" : ""}
						aria-pressed={Boolean(on)}
						title={`${label} (${key})`}
						aria-label={label}
						onClick={() =>
							id === "log"
								? window.dispatchEvent(new Event("grb-toggle-log"))
								: id === "rest"
									? void eng.restParty()
									: id === "pause"
										? eng.setPause(!eng.isPaused(), { forced: true })
										: toggle(id)
						}
					>
						<span class="glyph" aria-hidden="true">
							{glyph}
						</span>
						<kbd>{key === "Space" ? "␣" : key}</kbd>
						{id === "log" && unread > 0 && !logOpen ? (
							<em class="badge">{unread > 99 ? "99+" : unread}</em>
						) : null}
					</button>
				);
			})}
		</nav>
	);
}

/** Right column: party portraits with HP; click to select. */
function Roster({ eng, assets, pcs, current, onPick }) {
	return (
		<aside class="party" aria-label="Party">
			{pcs.map((pc, i) => {
				const hp = pc.getStat(IE.IE_HITPOINTS);
				const mhp = Math.max(1, pc.getStat(IE.IE_MAXHITPOINTS));
				const pct = Math.max(0, Math.min(100, (hp / mhp) * 100));
				const sel = eng.game.selected.includes(pc);
				return (
					<button
						type="button"
						key={pc.getGlobalID()}
						class={`pc ${pc === current ? "on" : ""} ${sel ? "selected" : ""} ${pct <= 25 ? "low" : ""}`}
						aria-pressed={sel}
						onClick={() => onPick(pc)}
						title={`${charName(pc)} — ${hp}/${mhp} HP`}
					>
						<Portrait assets={assets} pc={pc} />
						<span class="n">{i + 1}</span>
						<span class="nm">{charName(pc)}</span>
						<span class="hp" aria-hidden="true">
							<i style={{ width: `${pct}%` }} />
						</span>
					</button>
				);
			})}
		</aside>
	);
}

function GameUI({ eng, compression, api }) {
	const assets = useMemo(() => makeAssets(eng, compression), [eng, compression]);
	const [, tick] = useState(0);
	const [open, setOpen] = useState({});
	const [order, setOrder] = useState([]);
	const [current, setCurrent] = useState(null);
	const [storeRef, setStoreRef] = useState("");
	const [loot, setLoot] = useState(null);
	// 4 Hz projection refresh of engine state (HP, gold, selection…)
	useEffect(() => {
		const t = setInterval(() => tick((n) => n + 1), 250);
		return () => clearInterval(t);
	}, []);
	const pcs = eng.game.pcs;
	const pc = pcs.includes(current)
		? current
		: (eng.game.selected.find((a) => pcs.includes(a)) ?? pcs[0]);
	const raise = (id) => setOrder((o) => [...o.filter((x) => x !== id), id]);
	const toggle = (id) => {
		setOpen((o) => ({ ...o, [id]: !o[id] }));
		raise(id);
	};
	const close = (id) => {
		if (id === "loot") loot?.onClose?.();
		setOpen((o) => ({ ...o, [id]: false }));
	};
	// Esc closes the frontmost open window
	const openRef = useRef(null);
	openRef.current = { open, order, close };
	useEffect(() => {
		const onKey = (e) => {
			if (e.key !== "Escape" || e.target.closest?.("input, select, textarea")) return;
			const { open: o, order: ord, close: c } = openRef.current;
			const top = [...ord].reverse().find((id) => o[id]) ?? Object.keys(o).find((id) => o[id]);
			if (!top) return;
			e.preventDefault();
			c(top);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);
	api.toggle = toggle;
	api.openStore = (ref) => {
		setStoreRef(ref);
		setOpen((o) => ({ ...o, store: true }));
		raise("store");
	};
	api.closeStore = () => setStoreRef("");
	api.showLoot = (l) => {
		setLoot(l);
		setOpen((o) => (o.loot ? o : { ...o, loot: true }));
		if (!loot) raise("loot");
	};
	api.hideLoot = () => {
		setLoot(null);
		setOpen((o) => ({ ...o, loot: false }));
	};
	const z = (id) => 10 + order.indexOf(id);
	if (!pc) return <Menu open={open} toggle={toggle} eng={eng} />;
	const shared = { eng, assets, pc, pcs, setPc: setCurrent };
	const win = (id, title, width, initial, body) =>
		open[id] && (
			<Win
				id={id}
				title={title}
				width={width}
				initial={initial}
				z={z(id)}
				onClose={close}
				onFocus={raise}
			>
				{body}
			</Win>
		);
	return (
		<>
			<Menu open={open} toggle={toggle} eng={eng} />
			<Roster
				eng={eng}
				assets={assets}
				pcs={pcs}
				current={pc}
				onPick={(p) => {
					setCurrent(p);
					eng.game.selectActor?.(p, true, 1 /* SELECT_REPLACE */);
				}}
			/>
			{eng.isPaused() && <div class="paused-badge">Paused</div>}
			<ActionBar eng={eng} assets={assets} pc={pc} api={api} />
			{win("inventory", "Inventory", 600, { x: 90, y: 16 }, <InventoryWin {...shared} />)}
			{win("character", "Character record", 640, { x: 120, y: 24 }, <CharacterWin {...shared} />)}
			{win(
				"spells",
				"Spells",
				560,
				{ x: 150, y: 24 },
				<SpellsWin {...shared} onCast={(ref) => api.onCast?.(pc, ref)} />,
			)}
			{win(
				"store",
				"Barter",
				560,
				{ x: 110, y: 24 },
				<StoreWin {...shared} storeRef={storeRef} openStore={api.openStore} />,
			)}
			{loot &&
				win(
					"loot",
					loot.title,
					360,
					{ x: Math.max(90, Math.round((globalThis.innerWidth ?? 1000) / 2 - 180)), y: 40 },
					<LootWin assets={assets} loot={loot} />,
				)}
		</>
	);
}

/**
 * Mount the UI into `root`. Returns an api: toggle(id), openStore(ref), closeStore(),
 * and a settable `onCast(pc, spellRef)` hook the host uses to arm spell targeting.
 */
export function mountGameUI(root, { eng, compression }) {
	const api = {
		toggle() {},
		openStore() {},
		closeStore() {},
		showLoot() {},
		hideLoot() {},
		onCast: null,
		onUseItem: null,
		onCancel: null,
		getArmed: null,
	};
	render(<GameUI eng={eng} compression={compression} api={api} />, root);
	return api;
}
