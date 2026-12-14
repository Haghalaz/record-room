import { useSyncExternalStore } from "react";
import { type CollectionItem, discogsService } from "#/services/discogs";
import { type Artwork, getAllArtwork, subscribeArtwork } from "#/store/artwork";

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

/*
 * O ano que você deu (para discos sem ano no Discogs) entra no próprio item:
 * fileira, ordenação, modal e estatísticas passam a usá-lo sem saber de onde
 * veio. Os itens trocados são guardados, para a lista só mudar de verdade
 * quando um ano mudar (e não a cada cor de vinil ajustada).
 */
const dated = new WeakMap<CollectionItem, CollectionItem>();
let view: { src: State; art: Record<string, Artwork>; out: State } | null =
	null;

function withYears(src: State, art: Record<string, Artwork>): State {
	const items = src.items.map((i) => {
		const year = i.basic_information.year
			? 0
			: (art[i.basic_information.id]?.year ?? 0);
		if (!year) return i;
		const hit = dated.get(i);
		if (hit?.basic_information.year === year) return hit;
		const next = { ...i, basic_information: { ...i.basic_information, year } };
		dated.set(i, next);
		return next;
	});
	const prev = view?.src === src ? view.out : null;
	if (prev?.items.every((p, k) => p === items[k])) return prev;
	return items.every((p, k) => p === src.items[k]) ? src : { ...src, items };
}

function snapshot() {
	const art = getAllArtwork();
	if (view?.src !== state || view.art !== art)
		view = { src: state, art, out: withYears(state, art) };
	return view.out;
}

export function useCollection() {
	return useSyncExternalStore((l) => {
		listeners.add(l);
		const off = subscribeArtwork(l);
		return () => {
			listeners.delete(l);
			off();
		};
	}, snapshot);
}
