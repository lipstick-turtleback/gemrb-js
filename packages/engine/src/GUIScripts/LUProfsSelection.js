// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/LUProfsSelection.py
// Purpose: Weapon-proficiency point allocation (level-up / chargen / dual-class).
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

/** SetupProfsWindow's allocation state (LUProfsSelection.py:221–313) for BG2/EE:
 * the weapprof.2da rows past the BG1 offset, each with its proficiency stat, name,
 * description, class max and current stars. ProfsLeftPress/ProfsRightPress
 * (:399–427) spend/refund points; ProfsSave (:429–451) writes the stats. The window
 * star/button projection and kit-column/max-table limbs are pending; this is the
 * allocation core the level-up window drives. */
export function setupProfsSelection(pc, gameData, className, profPoints) {
	const table = gameData.loadTable("weapprof");
	if (!table) return null;
	const offset = 8; // BG2/EE skip the BG1 proficiency rows (profTableOffset=8)
	const col = table.getColumnIndex(className);
	const rows = [];
	for (let i = offset; i < table.getRowCount(); i++) {
		const name = table.queryFieldAsStrRef(i, 1);
		// SetupProfsWindow (:262–264) keeps invalid rows in their positions and
		// only subtracts them from ProfCount; the projection below disables them.
		const valid = name > 0 && name <= 0x1000000;
		const profID = table.queryFieldUnsigned(i, 0);
		const max = Math.min(col >= 0 ? table.queryFieldUnsigned(i, col) || 0 : 0, 5);
		const current = pc.getStat(profID) & 0x07;
		rows.push({
			profID,
			name,
			desc: table.queryFieldAsStrRef(i, 2),
			max,
			current,
			base: current,
			valid,
		});
	}
	let pointsLeft = profPoints;
	return {
		rows,
		get pointsLeft() {
			return pointsLeft;
		},
		/** ProfsRedraw (:339–348): a row with no proficiency disables its +/- pair,
		 * and the skip list feeds the scrollbar's starting value (:373). */
		scrollProjection(topIndex, numButtons) {
			const skipProfs = [];
			for (let i = 0; i < numButtons; i++) {
				if (rows[topIndex + i]?.max !== 0) continue;
				if (i === 0 || skipProfs.includes(i - 1)) skipProfs.push(i);
			}
			return {
				skipProfs,
				scrollValue: skipProfs.length ? topIndex + skipProfs[skipProfs.length - 1] + 1 : topIndex,
			};
		},
		/** ProfsLeftPress (:399–427): spend a point to raise a proficiency. */
		increment(idx) {
			const r = rows[idx];
			if (!r || !r.valid || r.max <= 0 || pointsLeft <= 0 || r.current >= r.max) return false;
			r.current++;
			pointsLeft--;
			return true;
		},
		/** ProfsRightPress (:381–397): refund a point down to the base stars. */
		decrement(idx) {
			const r = rows[idx];
			if (!r || !r.valid || r.current <= 0 || r.current <= r.base) return false;
			r.current--;
			pointsLeft++;
			return true;
		},
		/** ProfsSave (:429–451): keep the high bits (0x38) and write the new stars.
		 * The Proficiency effect application is pending (engine effect seam). */
		save(actor) {
			for (const r of rows) {
				const old = actor.getStat(r.profID) & 0x38;
				actor.setBase(r.profID, old | r.current);
			}
		},
	};
}
