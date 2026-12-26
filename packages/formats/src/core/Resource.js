// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Resource.h
// Purpose: Resource declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Resource.h (round 380, wave 8).
//
// Resource is an alias for ImporterBase (Resource.h:34) — the base class for
// all resources. The two template aliases collapse to JS idioms: ResRefMap
// (Resource.h:28, unordered_map<ResRef, T, CstrHashCI>) is a case-insensitive
// Map, and ResourceHolder (Resource.h:37, shared_ptr<T>) is plain garbage
// collection. ImporterBase itself lives in ResourceMgr.js (round 318).

export { ImporterBase as Resource } from "./ResourceMgr.js";
