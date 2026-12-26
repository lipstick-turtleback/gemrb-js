// GemRB port metadata (generated)
// Upstream: core/Calendar.cpp core/Calendar.h
// Purpose: Calendar implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Calendar.h + core/Calendar.cpp (round 317, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The months.2da-driven calendar. GetMonthName sets the DAY/MONTHNAME/MONTH
// script tokens (the token dictionary is a host service); GetCalendarDay is
// pure. The single-day-month quirk (days[i] != 1 to increment the month
// counter) is kept.

/** Calendar (Calendar.h:15–27). */
export class Calendar {
	/** Calendar() (Calendar.cpp:14–30) — `services.loadTable("months")` returns
	 * rows of { days, name } (QueryFieldSigned col0, QueryFieldAsStrRef col1). */
	constructor(services = {}) {
		this.daysInYear = 0;
		this.days = [];
		this.monthNames = [];
		const loadTable = services.loadTable ?? (() => null);
		const tab = loadTable("months");
		if (!tab) return;
		for (const row of tab) {
			this.days.push(row.days);
			this.daysInYear += row.days;
			this.monthNames.push(row.name);
		}
	}

	/**
	 * GetMonthName (Calendar.cpp:29–44) — sets DAY/MONTHNAME/MONTH tokens.
	 * `services.setToken(key, value)` + `services.getString(strref)`.
	 */
	getMonthName(dayAndMonth, services = {}) {
		const setToken = services.setToken ?? (() => {});
		const getString = services.getString ?? ((s) => String(s));
		let month = 1;
		let dm = dayAndMonth;
		for (let i = 0; i < this.monthNames.length; i++) {
			if (dm < this.days[i]) {
				setToken("DAY", dm + 1);
				setToken("MONTHNAME", getString(this.monthNames[i]));
				setToken("MONTH", month);
				return;
			}
			dm -= this.days[i];
			// ignoring single days (they are not months)
			if (this.days[i] !== 1) month++;
		}
	}

	/** GetCalendarDay (Calendar.cpp:46–57) — day-of-month from a date. */
	getCalendarDay(date) {
		if (!this.daysInYear) return 0;
		let dayAndMonth = date % this.daysInYear;
		for (const day of this.days) {
			if (dayAndMonth < day) break;
			dayAndMonth -= day;
		}
		return dayAndMonth + 1;
	}
}
