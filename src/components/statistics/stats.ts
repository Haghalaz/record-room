import type { CollectionItem } from "#/services/discogs";
import { decadeOf } from "#/store/collectionView";
import { vinylColorOf } from "./vinylColor";

/*
 * Contas da página de estatísticas. Tudo sai dos dados da coleção do
 * Discogs (basic_information + data em que o disco entrou na coleção).
 * Os filtros são cruzados: clicar num gênero, ano, artista… recorta a
 * coleção, e todos os gráficos passam a contar só aquele recorte.
 */

export type FilterKind =
	| "genre"
	| "style"
	| "decade"
	| "year"
	| "artist"
	| "label"
	| "format"
	| "color";

export interface Filter {
	kind: FilterKind;
	value: string;
}

export const FILTER_NAMES: Record<FilterKind, string> = {
	genre: "Gênero",
	style: "Estilo",
	decade: "Década",
	year: "Ano",
	artist: "Artista",
	label: "Selo",
	format: "Formato",
	color: "Cor do vinil",
};

const cleanArtist = (name: string) => name.replace(/\s\(\d+\)$/, "");

/** Os valores de um disco para cada tipo de filtro (um disco pode ter vários). */
export function valuesOf(i: CollectionItem, kind: FilterKind): string[] {
	const b = i.basic_information;
	switch (kind) {
		case "genre":
			return b.genres ?? [];
		case "style":
			return b.styles ?? [];
		case "decade": {
			const d = decadeOf(i);
			return d ? [d] : [];
		}
		case "year":
			return b.year ? [String(b.year)] : [];
		case "artist":
			return b.artists
				.map((a) => cleanArtist(a.name))
				.filter((n) => n && n !== "Various");
		case "label":
			return [...new Set((b.labels ?? []).map((l) => l.name))].slice(0, 1);
		case "color": {
			const v = vinylColorOf(i);
			return v ? [v.family] : [];
		}
		case "format":
			return [
				...new Set(
					(b.formats ?? []).flatMap((f) => [
						...(f.name === "Vinyl" ? [] : [f.name]),
						...(f.descriptions ?? []),
					]),
				),
			];
	}
}

export const matches = (i: CollectionItem, filters: Filter[]) =>
	filters.every((f) => valuesOf(i, f.kind).includes(f.value));

export type Row = [name: string, count: number];

/** Contagem por valor, do maior para o menor (empate: alfabética). */
export function tally(items: CollectionItem[], kind: FilterKind): Row[] {
	const m = new Map<string, number>();
	for (const i of items)
		for (const v of new Set(valuesOf(i, kind))) m.set(v, (m.get(v) ?? 0) + 1);
	return [...m.entries()].sort(
		(a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
	);
}

/** Discos de cada valor (para as capinhas ao lado dos artistas, anos…). */
export function groupBy(items: CollectionItem[], kind: FilterKind) {
	const m = new Map<string, CollectionItem[]>();
	for (const i of items)
		for (const v of new Set(valuesOf(i, kind))) {
			const list = m.get(v);
			if (list) list.push(i);
			else m.set(v, [i]);
		}
	return m;
}

const yearOf = (i: CollectionItem) => i.basic_information.year || 0;
const addedAt = (i: CollectionItem) => Date.parse(i.date_added);

/** Mês "AAAA-MM" de uma data. */
const monthKey = (t: number) => {
	const d = new Date(t);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export interface GrowthPoint {
	key: string;
	/** Início do período (ms). */
	t: number;
	added: number;
	total: number;
	/** "13 dez. 2026" ou "dez. 2026" (tooltip e tabela). */
	label: string;
	/** Rótulo curto do eixo: "13 dez" ou "dez 26". */
	short: string;
}

const MONTHS_SHORT = [
	"jan",
	"fev",
	"mar",
	"abr",
	"mai",
	"jun",
	"jul",
	"ago",
	"set",
	"out",
	"nov",
	"dez",
];

/** Por dia, o gráfico cobre pelo menos tantos dias. */
const MIN_DAYS = 7;

/** Coleção com menos de ~2 meses de história: conta por dia. */
const DAILY_UNDER_MS = 62 * 864e5;

/**
 * Crescimento: o total acumulado por período, do primeiro disco adicionado
 * até hoje (`from` fixa o início, para o recorte e a coleção inteira
 * dividirem o eixo). Por mês; por dia se a coleção é nova. Sempre começa
 * num ponto zero, um período antes — então até uma coleção montada num dia
 * só desenha a curva subindo.
 */
export function growth(items: CollectionItem[], from?: number): GrowthPoint[] {
	const times = items.map(addedAt).filter((t) => !Number.isNaN(t));
	if (!times.length) return [];
	const first = from ?? Math.min(...times);
	const now = new Date();
	const daily = now.getTime() - first < DAILY_UNDER_MS;
	const s = new Date(first);
	const startOf = (d: Date) =>
		daily
			? new Date(d.getFullYear(), d.getMonth(), d.getDate())
			: new Date(d.getFullYear(), d.getMonth(), 1);
	const next = (d: Date) =>
		daily
			? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
			: new Date(d.getFullYear(), d.getMonth() + 1, 1);
	const keyOf = (d: Date) =>
		daily
			? `${monthKey(d.getTime())}-${String(d.getDate()).padStart(2, "0")}`
			: monthKey(d.getTime());
	const describe = (d: Date) => {
		const m = MONTHS_SHORT[d.getMonth()];
		const y = d.getFullYear();
		return daily
			? { label: `${d.getDate()} ${m} ${y}`, short: `${d.getDate()} ${m}` }
			: { label: `${m} ${y}`, short: `${m} ${String(y).slice(2)}` };
	};

	const per = new Map<string, number>();
	for (const t of times) {
		const k = keyOf(new Date(t));
		per.set(k, (per.get(k) ?? 0) + 1);
	}

	const begin = startOf(s);
	// por dia, mostra pelo menos uma semana: a subida aparece no dia certo
	const days = Math.round((startOf(now).getTime() - begin.getTime()) / 864e5);
	const lead = Math.max(1, MIN_DAYS - 1 - days);
	const zero = daily
		? new Date(begin.getFullYear(), begin.getMonth(), begin.getDate() - lead)
		: new Date(begin.getFullYear(), begin.getMonth() - 1, 1);
	const out: GrowthPoint[] = [];
	let total = 0;
	for (let d = zero; d <= now; d = next(d)) {
		const key = keyOf(d);
		const added = per.get(key) ?? 0;
		total += added;
		out.push({ key, t: d.getTime(), added, total, ...describe(d) });
	}
	return out;
}

export const firstAdded = (items: CollectionItem[]) => {
	let min = Number.POSITIVE_INFINITY;
	for (const i of items) {
		const t = addedAt(i);
		if (t < min) min = t;
	}
	return Number.isFinite(min) ? min : undefined;
};

/** Os números de cabeçalho e os destaques de um recorte. */
export function summarize(items: CollectionItem[]) {
	const dated = items.filter(yearOf);
	const years = dated.map(yearOf);
	const byYear = [...dated].sort((a, b) => yearOf(a) - yearOf(b));
	const byAdded = [...items].sort((a, b) => addedAt(a) - addedAt(b));
	const now = new Date().getFullYear();

	// discos físicos: um "2×LP" conta 2
	let discs = 0;
	for (const i of items)
		for (const f of i.basic_information.formats ?? [])
			if (/vinyl|cd|cassette|shellac|acetate/i.test(f.name))
				discs += Number.parseInt(f.qty, 10) || 1;

	const months = new Map<string, number>();
	for (const i of items) {
		const t = addedAt(i);
		if (!Number.isNaN(t)) {
			const k = monthKey(t);
			months.set(k, (months.get(k) ?? 0) + 1);
		}
	}
	const busiest = [...months.entries()].sort((a, b) => b[1] - a[1])[0];

	return {
		records: items.length,
		discs,
		artists: tally(items, "artist").length,
		labels: tally(items, "label").length,
		minYear: years.length ? Math.min(...years) : undefined,
		maxYear: years.length ? Math.max(...years) : undefined,
		meanAge: years.length
			? Math.round(now - years.reduce((a, b) => a + b, 0) / years.length)
			: undefined,
		oldest: byYear[0],
		newest: byYear[byYear.length - 1],
		firstIn: byAdded[0],
		lastIn: byAdded[byAdded.length - 1],
		busiest: busiest && { key: busiest[0], count: busiest[1] },
		recent: byAdded.slice(-10).reverse(),
		rated: items.filter((i) => (i.rating ?? 0) > 0),
	};
}

const MONTHS = [
	"jan",
	"fev",
	"mar",
	"abr",
	"mai",
	"jun",
	"jul",
	"ago",
	"set",
	"out",
	"nov",
	"dez",
];

/** "2024-03" → "mar 2024". */
export const monthLabel = (key: string) => {
	const [y, m] = key.split("-");
	return `${MONTHS[Number(m) - 1]} ${y}`;
};

export const dateLabel = (iso: string) =>
	new Date(iso).toLocaleDateString("pt-BR", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});

export const pct = (n: number, total: number) =>
	total ? `${Math.round((n / total) * 100)}%` : "0%";
