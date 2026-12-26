// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PathFinderScheduler.cpp core/PathFinderScheduler.h
// Purpose: PathFinderScheduler implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import {
	FindPathRequestIds,
	FindPathRequestPriority,
	NULL_PATH_REQUEST_ID,
} from "./PathFinderRequest.js";
import { calculateQueuedPath } from "./PathFinderWorker.js";
import { OwningTileProps } from "./TileProps.js";

const expirationFrames = 60; // PathFinderScheduler.h:245

/**
 * The worker's traversability grid (PathFinderScheduler.cpp:987–993): a **copy** of the map's
 * `TraversabilityCache::Data_t`. `TraversabilityCache::Update` (TraversabilityCache.cpp:141–260) is
 * the one builder of that token grid — `ClearOldPosition`/`MarkNewPosition` keep it current — and
 * upstream's scheduler only ever copies it into an immutable per-request snapshot. The port used to
 * re-derive the same grid here with a second walker, which drifted from the cache exactly as two
 * hand-written copies of one law do: it omitted the spare "dumpster" cell the cache appends
 * (:322–332), used `getSizeCategory?.() ?? circleSize` where the cache uses `getSizeCategory()`
 * unconditionally, and re-called `validTarget` itself. One builder, one copy.
 */
function traversabilityGridOf(map, size) {
	const data = map.traversabilityCache?.getData?.() ?? null;
	const cells = size.w * size.h;
	if (data && data.length === cells + 1) return data.slice(); // +1 dumpster cell (:322–332)
	// The cache sizes itself lazily: a map whose only actors appeared this very frame (or a map
	// with none at all) still holds the empty buffer, which really does mean "no marks". Say so
	// rather than silently substituting a grid the cache never built (rule 12).
	Log(
		LogLevel.DEBUG,
		"PathFinderScheduler",
		"traversability cache not sized yet for {}:{} — publishing an empty grid ({})",
		size.w,
		size.h,
		data ? data.length : "no cache",
	);
	return new Uint8Array(cells);
}

/** Immediate, queued and worker modes (PathFinderScheduler.cpp:181–276,341–468). */
/**
 * The terrain half of a snapshot (PathFinderScheduler.cpp:657):
 * `tilePropsSnapshot[mapID] = make_shared<const OwningTileProps>(CopyFrom(map->tileProps))`.
 * Upstream hands a thread that shared copy; a worker message has to carry bytes, so the
 * packed copy is flattened to `{width, height, props}` — one representation on both sides of
 * the boundary, rebuilt worker-side through `OwningTileProps::MakeEmpty`.
 * @param {import("./TileProps.js").TileProps} tileProps
 */
function packedTerrain(tileProps) {
	const copy = OwningTileProps.copyFrom(tileProps);
	const props = copy.getPropPtr();
	return {
		width: copy.size.w,
		height: copy.size.h,
		props: props ? props.slice() : new Uint32Array(0),
	};
}

export class PathFinderScheduler {
	#ids = new FindPathRequestIds();
	#frame = 0;
	#snapshotVersion = 0;
	#incoming = new Map();
	#scheduled = Array.from({ length: FindPathRequestPriority.Immediate }, () => new Map());
	#found = new Map();
	#published = [];
	#snapshots = new Map();
	#workers = [];
	#started = false;
	/** `lastRequestFrameNumber` (PathFinderScheduler.cpp:52,68) — the frame RequestPath last ran. */
	#lastRequestFrame = 0;
	/** `lastCacheUpdateFrameNumber` (:53,642) — the frame the snapshots were last refreshed. */
	#lastCacheUpdateFrame = 0;
	/**
	 * `cancelledQueue` (:35, :87–90, :127–131, :520–547) — the ids a RequestPath/CancelPath
	 * superseded, applied at the next Sync rather than in place. The entry stays in `#scheduled`
	 * until then, which is what keeps `isRequestLive` honest for that window.
	 */
	#cancelled = [];

	/**
	 * @param {{ mode?: "immediate" | "queued", workerCount?: number,
	 * createWorker?: (index: number) => {run: (job: object) => Promise<object>, stop: () => void} }} [options]
	 */
	constructor(options = {}) {
		this.start(options);
	}

	start({ mode = "immediate", workerCount = 3, createWorker } = {}) {
		if (this.#started) return;
		this.#started = true;
		this.mode = mode;
		if (!createWorker) return;
		for (let index = 0; index < workerCount; index++) {
			try {
				this.#workers.push({ worker: createWorker(index), busy: false, snapshotVersion: 0 });
			} catch (err) {
				// rule-12 marked port addition (host worker seam, no upstream counterpart):
				// keep workers already started; with none, use the configured main-thread mode.
				Log(
					LogLevel.ERROR,
					"PathFinderScheduler",
					`worker ${index} failed to start: ${err?.message ?? err}`,
				);
				break;
			}
		}
	}

	stop() {
		const workers = this.#workers;
		this.#workers = [];
		for (const slot of workers) slot.worker.stop();
		// PathFinderScheduler.cpp:270–272 — the counters restart with the scheduler.
		this.#frame = 0;
		this.#lastRequestFrame = 0;
		this.#lastCacheUpdateFrame = 0;
		this.#incoming.clear();
		for (const queue of this.#scheduled) queue.clear();
		this.#cancelled.length = 0; // :259 cancelledQueue.clear()
		this.#found.clear();
		this.#published = [];
		this.#snapshots.clear();
		this.#started = false;
	}

	/** RequestPath (PathFinderScheduler.cpp:65–109). */
	requestPath(request) {
		// :68 — "lastRequestFrameNumber = currentSyncFrameNumber": the trigger the Sync cache gate
		// reads (:475).
		this.#lastRequestFrame = this.#frame;
		// :71–77 — a pending request from this instigator is dropped here.
		for (const [id, entry] of this.#incoming) {
			if (entry.request.instigatorIdentity === request.instigatorIdentity)
				this.#incoming.delete(id);
		}
		// :79–91 — one already in a scheduled queue is only *queued* for cancellation: Sync's
		// 1.2–1.4 limb erases it (:520–547), so until then the id is still live.
		for (const queue of this.#scheduled) {
			for (const [id, entry] of queue) {
				if (entry.request.instigatorIdentity === request.instigatorIdentity)
					this.#cancelled.push(id);
			}
		}

		const id = this.#ids.next();
		if (
			(!this.#workers.length && this.mode === "immediate") ||
			request.priority === FindPathRequestPriority.Immediate
		) {
			if (request.map && request.instigatorIdentity) {
				request.instigatorIdentity.onPathCalculated(
					request.map.calculateImmediatePath(request),
					request,
				);
			}
			return NULL_PATH_REQUEST_ID;
		}

		this.#incoming.set(id, { request });
		return id;
	}

	/** CancelPath, IsRequestLive and result ownership (PathFinderScheduler.cpp:112–179). */
	cancelPath(id) {
		// :113–135 — incoming goes now; a scheduled request is only queued for the next Sync (the
		// worker may be computing it), and a delivered result is dropped here.
		if (this.#incoming.delete(id)) return;
		if (this.#scheduled.some((queue) => queue.has(id))) {
			this.#cancelled.push(id);
			return;
		}
		this.#found.delete(id);
	}

	isRequestLive(id) {
		return this.#incoming.has(id) || this.#found.has(id) || this.#scheduled.some((q) => q.has(id));
	}

	/** IsPathCalculated (PathFinderScheduler.cpp:137–141): a result is ready. */
	isPathCalculated(id) {
		return this.#found.has(id);
	}

	/** TakeCalculatedPath (PathFinderScheduler.cpp:151–160): move the path out of
	 * the entry — the entry stays until RemoveFoundPath (:172–179), so a second
	 * take yields an empty path. */
	takeCalculatedPath(id) {
		const entry = this.#found.get(id);
		if (!entry) return [];
		const path = entry.path;
		entry.path = [];
		return path;
	}

	/** TakeCompletedRequest (PathFinderScheduler.cpp:162–170): move the request out. */
	takeCompletedRequest(id) {
		const entry = this.#found.get(id);
		if (!entry) return {};
		const request = entry.request;
		entry.request = null;
		return request;
	}

	/** RemoveFoundPath (PathFinderScheduler.cpp:172–179). */
	removeFoundPath(id) {
		this.#found.delete(id);
	}

	/** Drain result slots ahead of actor stepping or during sync (PathFinderScheduler.cpp:306–338,558–589). */
	drainCompletedPathsEarly() {
		for (const { id, entry, result } of this.#published) {
			const { request } = entry;
			const queue = this.#scheduled[request.priority];
			// Compare entry identity as well as ID. A cancelled task can finish after ID wraparound.
			if (queue.get(id) !== entry) continue;
			queue.delete(id);
			request.pathfindingFlags = result.pathfindingFlags;
			const path = result.path.map((node) => ({
				...node,
				point: new Point(node.point.x, node.point.y),
			}));
			this.#found.set(id, { path, request });
		}
		this.#published.length = 0;
	}

	/** Sync (PathFinderScheduler.cpp:341–468,558–705). */
	sync(maps) {
		++this.#frame;
		this.drainCompletedPathsEarly();
		// The zero-worker pass processes the previous batch before accepting new orders.
		if (!this.#workers.length) {
			for (const queue of this.#scheduled) {
				for (const [id, { request }] of queue) {
					const snapshot = this.#snapshots.get(request.map);
					if (snapshot) {
						const payload = this.#workerRequest(request);
						const path = calculateQueuedPath(snapshot, payload, request.map.pathFinderOptions());
						request.pathfindingFlags = payload.pathfindingFlags;
						this.#found.set(id, { path, request });
					} else {
						// Same case as the worker path below (PathFinderScheduler.cpp:975–981):
						// the map went away before the request ran, so upstream cancels it via
						// workerCancelledQueue. The zero-worker pass is a port seam (upstream
						// always has workers), and it must not drop the request silently
						// (w10 WORLD-17, rule 12).
						Log(
							LogLevel.WARNING,
							"PathFinder",
							"Path request {} dropped: map {} went away before dispatch",
							id,
							request.map?.getScriptName?.() ?? "?",
						);
					}
				}
				queue.clear();
			}
		}

		// 0. Update every map's traversability cache outside the locks (:470–482). The gate is
		// upstream's comparison, not "a request is pending": `lastRequestFrameNumber >=
		// lastCacheUpdateFrameNumber` means "a request arrived at or after the last refresh", which
		// is also true on the first Sync (0 >= 0) and for the frame after traffic stops. Those two
		// frames refresh a cache the port used to leave one frame stale.
		const shouldSyncCache = this.#lastRequestFrame >= this.#lastCacheUpdateFrame;
		const wasTravUpdated = shouldSyncCache
			? maps.map((map) => {
					if (!map?.updateTraversabilityCache) return false;
					return Boolean(map.updateTraversabilityCache());
				})
			: [];

		// 1. Apply the cancellations RequestPath/CancelPath queued instead of erasing in place
		// (:520–547): 1.2/1.3 drop the id from every scheduled queue, 1.4 also drops a result that
		// arrived in the meantime.
		if (this.#cancelled.length) {
			for (const id of this.#cancelled) {
				for (const queue of this.#scheduled) queue.delete(id);
				this.#found.delete(id);
			}
			this.#cancelled.length = 0;
		}

		// 2.1 — expire stale scheduled requests (:601–616); unchanged, and deliberately after the
		// cancellations so a cancelled id cannot be published as an empty path.
		for (const queue of this.#scheduled) {
			for (const [id, { request, frame }] of queue) {
				if (this.#frame - frame < expirationFrames) continue;
				queue.delete(id);
				this.#found.set(id, { path: [], request });
			}
		}

		// 3.1 — hand the incoming requests to their priority queues (:617–625). Unconditional:
		// a request frame need not be a cache-refresh frame, and vice versa.
		for (const [id, entry] of this.#incoming) {
			entry.frame = this.#frame;
			this.#scheduled[entry.request.priority].set(id, entry);
		}
		this.#incoming.clear();

		// 4.1/4.2 — refresh the snapshots on a shouldSyncCache frame only (:640–689).
		if (shouldSyncCache) {
			this.#lastCacheUpdateFrame = this.#frame; // :642
			this.#captureSnapshots(maps, wasTravUpdated);
		}
		// 4.3 — stale map removal is not gated on shouldSyncCache (:683–702).
		this.#dropStaleSnapshots(maps);

		for (const slot of this.#workers) this.#dispatchNext(slot);
	}

	/** 4.3 (:683–702) — a map that no longer exists loses its snapshot, every frame. */
	#dropStaleSnapshots(maps) {
		const live = new Set(maps);
		for (const map of this.#snapshots.keys()) if (!live.has(map)) this.#snapshots.delete(map);
	}

	/**
	 * Update the snapshot handles at frame boundaries (PathFinderScheduler.cpp:640–689).
	 *
	 * The two halves of step 4 are not the same law, and collapsing them is what the port did:
	 * - 4.1 traversability: re-copied **only** for maps whose cache changed this frame. Upstream
	 *   bumps the snapshot version instead of copying, so a request that claims the map later
	 *   re-takes the data once for everyone; here the copy is taken now, gated the same way.
	 * - 4.2 terrain + actors: rebuilt for **every** map on any shouldSyncCache frame — that is
	 *   the expensive half upstream too, and it is deliberate: a worker must see the map and the
	 *   world as they are at dispatch time, not as they were when the cache last changed.
	 * 4.3 (maps that no longer exist) is `#dropStaleSnapshots`, outside this gate (:683).
	 * @param {object[]} maps every live map
	 * @param {boolean[]} wasTravUpdated per-map "the traversability cache changed this frame"
	 */
	#captureSnapshots(maps, wasTravUpdated = []) {
		for (const [index, map] of maps.entries()) {
			const tileProps = map?.tileProps;
			if (!tileProps) continue;
			const previous = this.#snapshots.get(map);
			this.#snapshots.set(map, {
				version: ++this.#snapshotVersion,
				terrain: packedTerrain(tileProps),
				// 4.1 — an unchanged cache keeps its published copy (and its version), so a busy
				// frame costs nothing here; a changed one (or a new map) re-takes the data.
				traversability:
					previous && !wasTravUpdated[index]
						? previous.traversability
						: traversabilityGridOf(map, tileProps.size),
				actors: map.actors.map((actor) => ({
					identity: actor.getGlobalID(),
					pos: { x: actor.Pos.x, y: actor.Pos.y },
					smPos: { x: actor.SMPos.x, y: actor.SMPos.y },
					circleSize: actor.circleSize,
					isPC: actor.isPC(),
					blocksSearchMap: actor.blocksSearchMap(),
				})),
			});
		}
	}

	#workerRequest(request) {
		// Host worker message channels cannot clone a live actor or map.
		return {
			instigatorIdentity: request.instigatorIdentity?.getGlobalID(),
			instigatorScriptName: request.instigatorScriptName,
			source: request.source,
			destination: request.destination,
			actorSMPos: request.actorSMPos,
			actorCircleSize: request.actorCircleSize,
			minDistance: request.minDistance,
			selfBumpable: request.selfBumpable,
			pathfindingFlags: request.pathfindingFlags,
			canRePathIgnoringActors: request.canRePathIgnoringActors,
			blocksSearchMaps: request.blocksSearchMaps,
		};
	}

	/** Claim oldest untaken work from the highest nonempty priority (PathFinderScheduler.cpp:921–969). */
	#dispatchNext(slot) {
		if (slot.busy) return;
		for (const queue of this.#scheduled) {
			for (const [id, entry] of queue) {
				if (entry.taken) continue;
				const snapshot = this.#snapshots.get(entry.request.map);
				if (!snapshot) {
					// PathFinderScheduler.cpp:975–981 — "the map went away between the request
					// being made and it being picked up": upstream pushes the id onto
					// workerCancelledQueue, which the sync pass then unwinds. Nothing of this
					// request ever ran here, so deleting the entry is that cancel — but it is
					// logged, because the requester's isPathCalculated never becomes true
					// (w10 WORLD-17, rule 12).
					Log(
						LogLevel.WARNING,
						"PathFinder",
						"Path request {} dropped: map {} went away before dispatch",
						id,
						entry.request.map?.getScriptName?.() ?? "?",
					);
					queue.delete(id);
					continue;
				}
				this.#run(slot, id, entry, snapshot);
				return;
			}
		}
	}

	/** Private calculation and asynchronous publication (PathFinderScheduler.cpp:1021–1063). */
	async #run(slot, id, entry, snapshot) {
		slot.busy = true;
		entry.taken = true;
		try {
			const result = await slot.worker.run({
				request: this.#workerRequest(entry.request),
				snapshot: slot.snapshotVersion === snapshot.version ? undefined : snapshot,
			});
			if (!this.#workers.includes(slot)) return;
			slot.snapshotVersion = snapshot.version;
			if (this.#scheduled[entry.request.priority].get(id) === entry) {
				this.#published.push({ id, entry, result });
			}
		} catch (err) {
			// rule-12 marked port addition (host worker seam): a crashed worker must not vanish silently
			Log(
				LogLevel.ERROR,
				"PathFinderScheduler",
				`worker path computation failed: ${err?.message ?? err}`,
			);
			const index = this.#workers.indexOf(slot);
			if (index < 0) return;
			this.#workers.splice(index, 1);
			slot.worker.stop();
			entry.taken = false;
			for (const worker of this.#workers) this.#dispatchNext(worker);
			return;
		}
		slot.busy = false;
		this.#dispatchNext(slot);
	}

	/** OnMapDeletion (PathFinderScheduler.cpp:709–764). */
	onMapDeletion(map) {
		for (const queue of [this.#incoming, ...this.#scheduled, this.#found]) {
			for (const [id, { request }] of queue) {
				if (request.map === map) queue.delete(id);
			}
		}
		this.#published = this.#published.filter(({ entry }) => entry.request.map !== map);
		this.#snapshots.delete(map);
	}
}
