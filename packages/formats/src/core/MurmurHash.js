// GemRB port metadata (generated)
// Upstream: core/MurmurHash.cpp core/MurmurHash.h
// Purpose: MurmurHash implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/MurmurHash.h + MurmurHash.cpp (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The simplified incremental MurmurHash3 x86_32 variant GemRB uses for palette
// versioning: one Feed per uint32 word (no tail bytes), finalization XORs
// calls*4 (not a byte length). All arithmetic is uint32 — Math.imul + >>> 0
// at every C++ overflow point.

/** MurmurHash (MurmurHash.h:15–23) — a uint32 value wrapper. */
export class MurmurHash {
	constructor(value = 0) {
		this.value = value >>> 0;
	}

	equals(other) {
		return this.value === (typeof other === "number" ? other >>> 0 : other.value);
	}

	notEquals(other) {
		return !this.equals(other);
	}
}

/** MurmurHash3_32 (MurmurHash.cpp:27–50) — the Hasher alias. */
export class MurmurHash3_32 {
	constructor() {
		this.state = 0;
		this.calls = 0;
	}

	/** Feed (MurmurHash.cpp:27–37). */
	feed(value) {
		let v = value >>> 0;
		v = Math.imul(v, 0xcc9e2d51) >>> 0;
		v = ((v << 15) | (v >>> 17)) >>> 0;
		v = Math.imul(v, 0x1b873593) >>> 0;

		let s = (this.state ^ v) >>> 0;
		s = ((s << 13) | (s >>> 19)) >>> 0;
		s = (Math.imul(s, 5) + 0xe6546b64) >>> 0;
		this.state = s;
		this.calls++;
	}

	/** GetHash (MurmurHash.cpp:39–50) — fmix32 over state ^ calls*4. */
	getHash() {
		let hash = this.state;
		hash = (hash ^ ((this.calls * 4) >>> 0)) >>> 0;
		hash = (hash ^ (hash >>> 16)) >>> 0;
		hash = Math.imul(hash, 0x85ebca6b) >>> 0;
		hash = (hash ^ (hash >>> 13)) >>> 0;
		hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
		hash = (hash ^ (hash >>> 16)) >>> 0;
		return new MurmurHash(hash);
	}
}

export { MurmurHash as Hash, MurmurHash3_32 as Hasher };
