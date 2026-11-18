// Simple BG2-style game UI (Preact): left menu, party roster, and draggable windows for
// Inventory, Character record, Spells and Barter. It is a pure projection of engine state
// (rule 5: engine is model, host is view) — interim DOM chrome until the CHU windows are
// fully ported (AGENTS.md "UI implementation strategy").
// SPDX-License-Identifier: GPL-2.0-or-later

import { decodeBmp, IE, parseBam, TYPE_BY_EXT } from "@grb/engine";
import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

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
							const bam = await parseBam({ name: key, bytes }, { compression });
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

/** Draggable, focus-raising window frame with a gothic title bar. */
function Win({ id, title, onClose, z, onFocus, children, width, initial }) {
	const [pos, setPos] = useState(initial);
	const drag = useRef(null);
	return (
		<section
			class="win"
			style={{ left: pos.x, top: pos.y, width, zIndex: z }}
			onPointerDown={() => onFocus(id)}
		>
			<header
				onPointerDown={(e) => {
					drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
					e.currentTarget.setPointerCapture(e.pointerId);
				}}
				onPointerMove={(e) => {
					if (drag.current)
						setPos({ x: e.clientX - drag.current.dx, y: Math.max(0, e.clientY - drag.current.dy) });
				}}
				onPointerUp={() => {
					drag.current = null;
				}}
			>
				<span>{title}</span>
				<button type="button" class="x" aria-label={`Close ${title}`} onClick={() => onClose(id)}>
					×
				</button>
			</header>
			<div class="body">{children}</div>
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

function PartyPicker({ pcs, current, onPick }) {
	return (
		<div class="partypick">
			{pcs.map((pc, i) => (
				<button
					type="button"
					key={pc.getGlobalID()}
					class={pc === current ? "on" : ""}
					onClick={() => onPick(pc)}
				>
					{pc.getName?.(-1) || pc.getScriptName?.() || `PC ${i + 1}`}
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
	const mk = (i, label, big) =>
		i == null || i < 0 ? null : (
			<Slot
				key={i}
				assets={assets}
				index={i}
				slot={at(i)}
				label={label}
				big={big}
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
	return (
		<div class="inv">
			<div class="inv-head">
				<span>{charName(pc)}</span>
				<span>{className(eng, pc)}</span>
			</div>
			<PartyPicker pcs={pcs} current={pc} onPick={setPc} />
			<div class="inv-grid">
				<div class="col">
					<h4>Quiver</h4>
					<div class="row">{L.quiver.map((i) => mk(i, "Ammo"))}</div>
					<h4>Quick weapons</h4>
					<div class="row">{L.weapons.map((i) => mk(i, "Wpn"))}</div>
					<h4>Quick items</h4>
					<div class="row">{L.quick.map((i) => mk(i, "Item"))}</div>
				</div>
				<div class="doll">
					<div class="row">
						{mk(L.helm, "Head")}
						{mk(L.amulet, "Neck")}
						{mk(L.cloak, "Cloak")}
					</div>
					<div class="row">
						{mk(L.armor, "Armor", true)}
						<div class="figure" aria-hidden="true">
							<span>{charName(pc)}</span>
						</div>
						{mk(L.shield, "Shield", true)}
					</div>
					<div class="row">
						{mk(L.gloves, "Hands")}
						{L.rings.map((i) => mk(i, "Ring"))}
					</div>
					<div class="row">
						{mk(L.belt, "Belt")}
						{mk(L.boots, "Boots")}
					</div>
				</div>
				<div class="col stats">
					<div class="stat" title={acTip}>
						<b>{pc.getStat(IE.IE_ARMORCLASS)}</b>
						<i>Armor class</i>
					</div>
					<div class="stat">
						<b>
							{hp}/{mhp}
						</b>
						<i>Hit points</i>
					</div>
					<div class="stat">
						<b>{pc.getStat(IE.IE_TOHIT)}</b>
						<i>THAC0</i>
					</div>
					<div class="stat" title="Main-hand weapon, including strength and proficiency">
						<b>{dmg ? `${dmg.min}–${dmg.max}` : "—"}</b>
						<i>Damage</i>
					</div>
					<div class="stat">
						<b>{pc.getStat(IE.IE_NUMBEROFATTACKS) / 2}</b>
						<i>Attacks / round</i>
					</div>
				</div>
			</div>
			<div class="bar">
				<span class="gold">⛁ {eng.game.partyGold}</span>
				<span class={`hint ${msg ? "err" : ""}`}>
					{msg ||
						hover ||
						(sel
							? `${sel.info?.name ?? ""} — click a slot to move it`
							: "Click an item, then a slot; or drag & drop")}
				</span>
				<span class="weight">{inv.Weight ?? 0} lbs</span>
			</div>
			<h4>Backpack</h4>
			<div class="pack">{L.backpack.map((i) => mk(i))}</div>
			<div class="acts">
				{selStack > 1 && (
					<label class="qty" title="How many to move when you click a destination slot">
						Move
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
					</label>
				)}
				<button type="button" disabled={!sel} onClick={use}>
					Use
				</button>
				<button type="button" disabled={!sel || !area} onClick={drop}>
					Drop
				</button>
			</div>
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
			<PartyPicker pcs={pcs} current={pc} onPick={setPc} />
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
								class="lvlup"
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
					{eng
						.classProgress(pc)
						.map((c) =>
							row(
								`${c.name[0]}${c.name.slice(1).toLowerCase()} — level ${c.level}`,
								c.next ? `${c.xp} / ${c.next} XP` : `${c.xp} XP`,
							),
						)}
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
			<PartyPicker pcs={pcs} current={pc} onPick={setPc} />
			<div class="inv-head">
				<span>{charName(pc)}</span>
				<span>{className(eng, pc)}</span>
			</div>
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
			<PartyPicker pcs={pcs} current={pc} onPick={setPc} />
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
	const weapons = L.weapons.map((idx, i) => ({ i, idx, slot: inv.getSlotItem(idx) }));
	let equippedSlot = -1;
	try {
		equippedSlot = inv.getEquippedSlot();
	} catch {
		/* no equipped weapon */
	}
	// usable consumables across quick + backpack slots, deduped by resref
	const items = new Map();
	for (const i of [...L.quick, ...L.backpack]) {
		const slot = inv.getSlotItem(i);
		const ref = slot?.ItemResRef?.toUpperCase();
		if (!ref || !(ref.startsWith("POTN") || ref.startsWith("SCRL")) || !(slot.Usages?.[0] > 0))
			continue;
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
	return (
		<Panel
			id="actionbar"
			cls="actionbar"
			label={`${charName(pc)} actions`}
			role="toolbar"
			defMode="h"
		>
			<div class="ab-who">
				<Portrait assets={assets} pc={pc} />
				<div class="ab-who-txt">
					<b>{charName(pc)}</b>
					<button
						type="button"
						class="ab-stop"
						title="Stop all selected characters"
						onClick={() => eng.stopParty()}
					>
						■ Stop
					</button>
					<span class="ab-hp">
						<i style={{ width: `${Math.max(0, Math.min(100, (hp / mhp) * 100))}%` }} />
					</span>
					<small>
						{hp}/{mhp}
					</small>
				</div>
			</div>
			<div class="ab-group">
				<h5>Weapons</h5>
				<div class="ab-row">
					{weapons.map(({ i, idx, slot }) =>
						slot?.ItemResRef ? (
							<ActionButton
								key={i}
								assets={assets}
								eng={eng}
								kind="item"
								ref_={slot.ItemResRef}
								equipped={equippedSlot === idx}
								disabled={blocked}
								label="Equip"
								onClick={() => pc.setEquippedQuickSlot?.(i, -1)}
							/>
						) : (
							<span key={i} class="ab empty" />
						),
					)}
				</div>
			</div>
			<div class="ab-group grow">
				<h5>Items</h5>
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
							onClick={() => api.onUseItem?.(pc, ref, ref.startsWith("POTN"))}
						/>
					))}
					{items.size === 0 && <span class="muted">No usable items</span>}
				</div>
			</div>
			<div class="ab-group grow">
				<h5>Spells</h5>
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
								onClick={() => api.onCast?.(pc, sp.ref)}
							/>
						</>
					))}
					{spells.length === 0 && <span class="muted">No memorized spells</span>}
				</div>
			</div>
			<div class="ab-group">
				<h5>Formation</h5>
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
			</div>
			{armed && (
				<button type="button" class="ab-cancel" onClick={() => api.onCancel?.()}>
					Cancel ✕<small>pick a target</small>
				</button>
			)}
		</Panel>
	);
}

/**
 * Floating HUD panel: draggable by its grip, layout toggle (vertical / horizontal / grid), position and
 * mode persisted per id. Double-click the grip to reset. Children render inside `.items`.
 */
const MODE_ICON = { v: "▯", h: "▭", grid: "▦" };
const MODE_NAME = { v: "vertical", h: "horizontal", grid: "grid" };
function Panel({
	id,
	cls,
	tag = "div",
	label,
	defMode = "h",
	modes = ["v", "h", "grid"],
	children,
	role,
}) {
	const key = `grb.ui.${id}`;
	const load = () => {
		try {
			return JSON.parse(localStorage.getItem(key) ?? "null") ?? {};
		} catch {
			return {};
		}
	};
	const [st, setSt] = useState(() => ({ mode: defMode, x: null, y: null, ...load() }));
	const drag = useRef(null);
	const root = useRef(null);
	const persist = (next) => {
		setSt(next);
		try {
			localStorage.setItem(key, JSON.stringify(next));
		} catch {
			/* storage unavailable */
		}
	};
	const Tag = tag;
	const pos =
		st.x == null
			? undefined
			: { left: st.x, top: st.y, right: "auto", bottom: "auto", transform: "none" };
	return (
		<Tag
			ref={root}
			class={`panel ${cls}`}
			data-mode={st.mode}
			style={pos}
			aria-label={label}
			role={role}
		>
			<div
				class="grip"
				role="toolbar"
				aria-label={`${label} window controls`}
				title="Drag to move · double-click to reset"
				onPointerDown={(e) => {
					const r = root.current.getBoundingClientRect();
					const p = root.current.offsetParent.getBoundingClientRect();
					drag.current = {
						dx: e.clientX - r.left,
						dy: e.clientY - r.top,
						p,
						w: r.width,
						h: r.height,
					};
					e.currentTarget.setPointerCapture(e.pointerId);
				}}
				onPointerMove={(e) => {
					const d = drag.current;
					if (!d) return;
					const x = Math.max(0, Math.min(e.clientX - d.p.left - d.dx, d.p.width - d.w));
					const y = Math.max(0, Math.min(e.clientY - d.p.top - d.dy, d.p.height - d.h));
					setSt((s) => ({ ...s, x, y }));
				}}
				onPointerUp={() => {
					if (drag.current) persist({ ...st });
					drag.current = null;
				}}
				onDblClick={() => persist({ mode: defMode, x: null, y: null })}
			>
				<span aria-hidden="true">⠿</span>
				<button
					type="button"
					class="mode"
					title={`Layout: ${MODE_NAME[st.mode]} (click to change)`}
					aria-label={`Change ${label} layout`}
					onPointerDown={(e) => e.stopPropagation()}
					onClick={() =>
						persist({ ...st, mode: modes[(modes.indexOf(st.mode) + 1) % modes.length] })
					}
				>
					{MODE_ICON[st.mode]}
				</button>
			</div>
			<div class="items">{children}</div>
		</Tag>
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

function Menu({ open, toggle, eng }) {
	const log = document.getElementById("combatlog");
	const logOpen = log ? log.style.display !== "none" : false;
	const unread = Number(log?.dataset.unread ?? 0);
	return (
		<Panel id="menu" tag="nav" cls="menu" label="Game windows" defMode="v">
			{MENU.map(([id, label, key, glyph]) => (
				<button
					type="button"
					key={id}
					class={(id === "log" ? logOpen : id === "pause" ? eng?.isPaused() : open[id]) ? "on" : ""}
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
					<span aria-hidden="true">{glyph}</span>
					<kbd>{key}</kbd>
					{id === "log" && unread > 0 && !logOpen ? (
						<em class="badge">{unread > 99 ? "99+" : unread}</em>
					) : null}
				</button>
			))}
		</Panel>
	);
}

function Roster({ eng, assets, pcs, current, onPick }) {
	return (
		<Panel id="roster" tag="aside" cls="roster" label="Party" defMode="v">
			{pcs.map((pc, i) => {
				const hp = pc.getStat(IE.IE_HITPOINTS);
				const mhp = Math.max(1, pc.getStat(IE.IE_MAXHITPOINTS));
				const pct = Math.max(0, Math.min(100, (hp / mhp) * 100));
				return (
					<button
						type="button"
						key={pc.getGlobalID()}
						class={`pc ${pc === current ? "on" : ""} ${eng.game.selected.includes(pc) ? "selected" : ""}`}
						onClick={() => onPick(pc)}
						title={`${charName(pc)} ${hp}/${mhp}`}
					>
						<Portrait assets={assets} pc={pc} />
						<span class="n">{i + 1}</span>
						<span class="hp">
							<i style={{ height: `${pct}%` }} />
						</span>
						<span class="nm">{charName(pc)}</span>
					</button>
				);
			})}
		</Panel>
	);
}

function GameUI({ eng, compression, api }) {
	const assets = useMemo(() => makeAssets(eng, compression), [eng, compression]);
	const [, tick] = useState(0);
	const [open, setOpen] = useState({});
	const [order, setOrder] = useState([]);
	const [current, setCurrent] = useState(null);
	const [storeRef, setStoreRef] = useState("");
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
	const close = (id) => setOpen((o) => ({ ...o, [id]: false }));
	api.toggle = toggle;
	api.openStore = (ref) => {
		setStoreRef(ref);
		setOpen((o) => ({ ...o, store: true }));
		raise("store");
	};
	api.closeStore = () => setStoreRef("");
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
			{win("inventory", "Inventory", 560, { x: 90, y: 20 }, <InventoryWin {...shared} />)}
			{win("character", "Character record", 520, { x: 130, y: 40 }, <CharacterWin {...shared} />)}
			{win(
				"spells",
				"Spells",
				420,
				{ x: 170, y: 30 },
				<SpellsWin {...shared} onCast={(ref) => api.onCast?.(pc, ref)} />,
			)}
			{win(
				"store",
				"Barter",
				620,
				{ x: 110, y: 50 },
				<StoreWin {...shared} storeRef={storeRef} openStore={api.openStore} />,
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
		onCast: null,
		onUseItem: null,
		onCancel: null,
		getArmed: null,
	};
	render(<GameUI eng={eng} compression={compression} api={api} />, root);
	return api;
}
