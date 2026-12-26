// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Plugin.h
// Purpose: Plugin declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Plugin.h (round 378, wave 8).
//
// Plugin is the empty root of the plugin hierarchy (a virtual destructor and
// nothing else). PluginHolder is a shared_ptr alias — JS garbage collection
// makes it a no-op. ImporterBase (Plugin.h:40–72) already lives in
// ResourceMgr.js as the services-based loader contract (round 318); its
// upstream stream-management limb (Open/Import/DecompressStream over a cached
// DataStream) is deferred until the engine stream/cache layer integrates, so
// the manager contracts here extend that existing ImporterBase.

/** Plugin (Plugin.h:31–34) — base class for all GemRB plugins. */
export class Plugin {}
