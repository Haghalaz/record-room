import { useSyncExternalStore } from "react";
import type { CollectionItem } from "#/services/discogs";
import { artistOf } from "./collectionView";

/*
 * Como a fileira da tela principal é montada: em que ordem e se ela dá a
 * volta (infinita) ou tem começo e fim. Fica salvo no navegador.
 */

export type ShelfSort = "added" | "artist" | "title" | "year-asc" | "year-desc";

export const SORTS: Array<{ value: ShelfSort; label: string }> = [
	{ value: "added", label: "Adicionados recentemente" },
	{ value: "artist", label: "Artista (A–Z)" },
	{ value: "title", label: "Título (A–Z)" },
	{ value: "year-asc", label: "Ano (mais antigo)" },
	{ value: "year-desc", label: "Ano (mais novo)" },
];

export interface ShelfPrefs {
	sort: ShelfSort;
	infinite: boolean;
}

const KEY = "recordroom.shelf";
const DEFAULTS: ShelfPrefs = { sort: "added", infinite: true };
const listeners = new Set<() => void>();

function read(): ShelfPrefs {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
		return {
			sort: SORTS.some((s) => s.value === saved.sort) ? saved.sort : "added",
			infinite: typeof saved.infinite === "boolean" ? saved.infinite : true,
		};
	} catch {
		return DEFAULTS;
	}
}

let prefs = read();

export function setShelfPrefs(patch: Partial<ShelfPrefs>) {
	prefs = { ...prefs, ...patch };
	localStorage.setItem(KEY, JSON.stringify(prefs));
	for (const l of listeners) l();
}

export function useShelfPrefs() {
	return useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => prefs,
	);
}

/* ── ordenação ── */

const collator = new Intl.Collator("pt-BR", {
	sensitivity: "base",
	numeric: true,
});

/** "The Police" → "Police": artigos não contam na ordem alfabética. */
const bare = (s: string) => s.replace(/^(the|a|an|o|os|as)\s+/i, "");

const added = (i: CollectionItem) => Date.parse(i.date_added) || 0;
const title = (i: CollectionItem) => i.basic_information.title;
const year = (i: CollectionItem) => i.basic_information.year || 0;

/** Desempate estável: artista, depois título. */
const byArtist = (a: CollectionItem, b: CollectionItem) =>
	collator.compare(bare(artistOf(a)), bare(artistOf(b))) ||
	collator.compare(bare(title(a)), bare(title(b)));

export function sortItems(items: CollectionItem[], sort: ShelfSort) {
	const list = [...items];
	switch (sort) {
		case "added":
			return list.sort((a, b) => added(b) - added(a));
		case "artist":
			// mesmo artista: do disco mais antigo ao mais novo (discografia)
			return list.sort(
				(a, b) =>
					collator.compare(bare(artistOf(a)), bare(artistOf(b))) ||
					year(a) - year(b) ||
					collator.compare(title(a), title(b)),
			);
		case "title":
			return list.sort(
				(a, b) =>
					collator.compare(bare(title(a)), bare(title(b))) || byArtist(a, b),
			);
		// sem ano (0) vai para o fim nas duas direções
		case "year-asc":
			return list.sort(
				(a, b) => (year(a) || 9999) - (year(b) || 9999) || byArtist(a, b),
			);
		case "year-desc":
			return list.sort((a, b) => year(b) - year(a) || byArtist(a, b));
	}
}
