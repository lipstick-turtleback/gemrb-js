// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/ViewInterfaces.h
// Purpose: ViewInterfaces declarations for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// ViewInterfaces.h declares the interfaces GemRB's GUI composes controls out of:
//   * `Scrollable` (ScrollDelta/ScrollTo) — folded into `core/GUI/ScrollView.js`'s
//     ContentView (`canLockFocus() → false`, ScrollView.h:29) and the scrollbar contracts.
//   * `ActionResponder<T>` (Responder, responderStack, ActionKey,
//     SetAction/PerformAction/SupportsAction, IsExecutingResponseHandler) — ported in
//     `core/GUI/Control.js`: `controlActionKey()` is `ControlActionKey::BuildKeyValue`
//     (`type | mod << 8 | button << 16 | count << 24`) with `ACTION_DEFAULT_KEY` =
//     ControlActionKey(Click, 0, GEM_MB_ACTION, 1) (Control.h:47), `responderStack` is
//     pushed/popped around the handler (Control.cpp:319–323), and `Window.js` consumes
//     `Responder`/`isExecutingResponseHandler` (Window.cpp:363–367,383–385,621).
// There is no separate JS file because the two protocols are C++ interfaces, not behavior:
// JS needs no vtable, so each consumer owns its fold. Recorded in docs/engine/decisions.md
// (r1744 S5-16).
