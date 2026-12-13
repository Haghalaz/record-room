import { useSyncExternalStore } from "react";
import { type CollectionItem, discogsService } from "#/services/discogs";

interface State {
	status: "idle" | "loading" | "ready" | "error";
	items: CollectionItem[];
	error?: string;
}

let state: State = { status: "idle", items: [] };
let stale = false;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: State) {
	state = next;
	for (const l of listeners) l();
}

/** Carrega a coleção inteira uma vez; `force` ou invalidate() recarregam. */
export function loadCollection(force = false) {
	if (inflight) return inflight;
	if (!force && !stale && state.status === "ready") return Promise.resolve();
	stale = false;
	set({ ...state, status: "loading", error: undefined });
	inflight = discogsService
		.getAllMyCollection()
		.then((items) => set({ status: "ready", items }))
		.catch((e) =>
			set({
				status: "error",
				items: state.items,
				error: String(e.message ?? e),
			}),
		)
		.finally(() => {
			inflight = null;
		});
	return inflight;
}

export function resetCollection() {
	stale = false;
	set({ status: "idle", items: [] });
}

export function useCollection() {
	return useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => state,
	);
}
