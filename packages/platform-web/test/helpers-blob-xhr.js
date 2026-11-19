// SPDX-License-Identifier: GPL-2.0-or-later
// Node stand-in for the browser's synchronous blob: XHR (blob-sync.js): createObjectURL records
// the slice; a sync GET returns its bytes as an x-user-defined string. Slices must expose
// `_bytes` (the mocks below do), since Node cannot read a Blob synchronously.

export function installBlobXhr() {
	const urls = new Map();
	let n = 0;
	const prev = {
		XHR: globalThis.XMLHttpRequest,
		create: URL.createObjectURL,
		revoke: URL.revokeObjectURL,
	};
	URL.createObjectURL = (blob) => {
		const url = `blob:test/${++n}`;
		urls.set(url, blob);
		return url;
	};
	URL.revokeObjectURL = (url) => urls.delete(url);
	globalThis.XMLHttpRequest = class {
		open(_m, url, async) {
			if (async !== false) throw new Error("test XHR is sync-only");
			this.url = url;
		}
		overrideMimeType() {}
		send() {
			const bytes = urls.get(this.url)._bytes;
			this.status = 200;
			this.responseText = String.fromCharCode(...bytes);
		}
	};
	return () => {
		globalThis.XMLHttpRequest = prev.XHR;
		URL.createObjectURL = prev.create;
		URL.revokeObjectURL = prev.revoke;
	};
}

/** A Blob-like whose slices carry their bytes (for the stand-in XHR). */
export function mockBlob(bytes) {
	return {
		size: bytes.length,
		_bytes: bytes,
		slice(a, b) {
			return mockBlob(bytes.slice(a, Math.min(b, bytes.length)));
		},
		async arrayBuffer() {
			return Uint8Array.from(bytes).buffer;
		},
	};
}
