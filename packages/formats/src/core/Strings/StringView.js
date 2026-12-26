// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Strings/StringView.h
// Purpose: StringView declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Strings/StringView.h (round 382, wave 8).
//
// StringViewImp — a pre-C++17 std::string_view: a constant view into an
// existing buffer (data + len). JS strings are already immutable views, so the
// port wraps a string with a begin offset and a length; erase() truncates the
// view (not the underlying buffer) and makeString() yields an owned string.
// The SFINAE constructor overloads collapse to (str, begpos, endpos).

/** StringView (StringView.h:148, StringViewImp<const char>). */
export class StringView {
	static npos = Number.MAX_SAFE_INTEGER; // size_type(-1) sentinel

	constructor(str = "", begpos = 0, endpos = StringView.npos) {
		const end = endpos === StringView.npos ? str.length : endpos;
		this.data = str; // StringView.h:142
		this.begin = begpos;
		this.len = Math.max(0, end - begpos); // StringView.h:143
	}

	/** c_str (StringView.h:69–72). */
	cStr() {
		return this.data.slice(this.begin, this.begin + this.len);
	}

	toString() {
		return this.cStr();
	}

	/** length (StringView.h:74–77). */
	get length() {
		return this.len;
	}

	/** empty (StringView.h:79–82). */
	empty() {
		return this.len === 0;
	}

	/** operator[] (StringView.h:114–117). */
	charAt(i) {
		return this.data[this.begin + i];
	}

	/** operator== (StringView.h:119–126) — case-sensitive Traits::compare. */
	equals(other) {
		const s = other instanceof StringView ? other.cStr() : String(other);
		if (s.length !== this.len) return false;
		return this.cStr() === s;
	}

	notEquals(other) {
		return !this.equals(other);
	}

	/** operator bool (StringView.h:128–131) — data != nullptr. */
	toBoolean() {
		return this.data != null;
	}

	/** erase (StringView.h:96–99) — truncate the view to index. */
	erase(index) {
		this.len = index;
	}

	/** clear (StringView.h:91–94). */
	clear() {
		this.erase(0);
	}

	/** MakeString (StringView.h:138–141) — an owned copy. */
	makeString() {
		return this.cStr();
	}

	*[Symbol.iterator]() {
		for (let i = 0; i < this.len; i++) yield this.data[this.begin + i];
	}
}
