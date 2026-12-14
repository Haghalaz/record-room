import { useSyncExternalStore } from "react";
import { API_URL, authHeaders, isLoggedIn } from "#/services/auth";

/*
 * Fotos escolhidas por disco, entre as que o Discogs tem: capa, contracapa e
 * miolo (o selo no centro do vinil), e a cor do vinil. Sem escolha, vale o
 * padrão (capa do Discogs, foto "secondary" no verso, capa no selo, preto).
 *
 * Ficam no servidor (tabela `artwork`, pela API) e numa cópia no navegador,
 * que abre na hora; cada mudança sobe logo depois (os sliders não disparam
 * uma gravação por movimento).
 */

export type ArtSlot = "front" | "back" | "label";

/** Como o vinil é pintado (cores em #rrggbb). */
export type VinylKind =
	| "black"
	| "solid"
	| "gradient"
	| "split"
	| "splatter"
	| "swirl"
	| "camo"
	| "splash";

export interface VinylStyle {
	kind: VinylKind;
	color: string;
	/** Segunda cor (gradiente, meio a meio, respingos, redemoinho). */
	color2: string;
	/** Transparência do vinil: 0 = opaco, até 0.85. */
	clear: number;
}

export const BLACK_VINYL: VinylStyle = {
	kind: "black",
	color: "#111111",
	color2: "#f2f2f2",
	clear: 0,
};

export interface Artwork {
	front?: string;
	back?: string;
	label?: string;
	/** Zoom da foto no selo (foto do disco inteiro → ~3). */
	labelZoom?: number;
	/** Cor do vinil (sem escolha: preto). */
	vinyl?: VinylStyle;
	/** Quanto você pagou (em reais). */
	price?: number;
	/** Ano de lançamento, para quando o Discogs não tem. */
	year?: number;
}

/** Os campos de aparência (o resto são dados da sua cópia). */
export const APPEARANCE = [
	"front",
	"back",
	"label",
	"labelZoom",
	"vinyl",
] as const;

/** Algum campo de aparência mudado? */
export const hasAppearance = (a: Artwork) =>
	APPEARANCE.some((k) => a[k] !== undefined);

/** Ano aceito: de 1877 (o fonógrafo) até o ano que vem. */
export const validYear = (y: number) =>
	Number.isInteger(y) && y >= 1877 && y <= new Date().getFullYear() + 1;

const KEY = "recordroom.artwork.v1";
const EMPTY: Artwork = {};
const listeners = new Set<() => void>();

function read(): Record<string, Artwork> {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "{}");
	} catch {
		return {};
	}
}

let all = read();

function commit(next: Record<string, Artwork>) {
	all = next;
	localStorage.setItem(KEY, JSON.stringify(all));
	for (const l of listeners) l();
}

function save(id: number, next: Artwork) {
	const copy = { ...all };
	if (Object.values(next).some((v) => v !== undefined)) copy[id] = next;
	else delete copy[id];
	commit(copy);
	push(id);
}

/* ── servidor ── */

const PUSH_DELAY = 700;
const timers = new Map<number, number>();

const api = (path: string, init: RequestInit = {}) =>
	fetch(`${API_URL}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
			...init.headers,
		},
	});

/** Sobe a personalização de um disco (com espera: junta mudanças seguidas). */
function push(id: number) {
	if (!API_URL || !isLoggedIn()) return;
	clearTimeout(timers.get(id));
	timers.set(
		id,
		window.setTimeout(() => {
			timers.delete(id);
			api(`/artwork/${id}`, {
				method: "PUT",
				body: JSON.stringify(all[id] ?? {}),
			}).catch((e) => console.warn("Não salvou no servidor:", e));
		}, PUSH_DELAY),
	);
}

/**
 * Traz as personalizações do servidor (ele manda). Na primeira vez, se lá
 * estiver vazio e aqui não, sobe o que este navegador já tinha.
 */
export async function syncArtwork() {
	if (!API_URL || !isLoggedIn()) return;
	const res = await api("/artwork");
	if (!res.ok) return;
	const remote = (await res.json()) as Record<string, Artwork>;
	if (Object.keys(remote).length) commit(remote);
	else if (Object.keys(all).length)
		await api("/artwork/import", {
			method: "POST",
			body: JSON.stringify(all),
		});
}

/** Ao sair: a cópia local é do usuário que saiu. */
export function clearArtwork() {
	for (const t of timers.values()) clearTimeout(t);
	timers.clear();
	commit({});
}

/** Escolhe a foto de um lugar (undefined volta ao padrão). */
export function setArtwork(id: number, slot: ArtSlot, uri?: string) {
	const next = { ...all[id], [slot]: uri };
	if (slot === "label" && !uri) next.labelZoom = undefined;
	save(id, next);
}

export function setLabelZoom(id: number, zoom: number) {
	save(id, { ...all[id], labelZoom: zoom > 1.01 ? zoom : undefined });
}

/** Pinta o vinil (undefined volta ao preto). */
export function setVinyl(id: number, vinyl?: VinylStyle) {
	const plain =
		!vinyl || (vinyl.kind === "black" && vinyl.clear === 0) ? undefined : vinyl;
	save(id, { ...all[id], vinyl: plain });
}

/** Volta a aparência ao padrão (preço e ano ficam). */
export function resetArtwork(id: number) {
	const { price, year } = all[id] ?? EMPTY;
	save(id, { price, year });
}

/** Preço pago (undefined apaga). */
export function setPrice(id: number, price?: number) {
	const ok = price !== undefined && price > 0 && price <= 1_000_000;
	save(id, {
		...all[id],
		price: ok ? Math.round(price * 100) / 100 : undefined,
	});
}

/** Ano de lançamento próprio (undefined apaga). */
export function setYear(id: number, year?: number) {
	save(id, {
		...all[id],
		year: year !== undefined && validYear(year) ? year : undefined,
	});
}

/** Personalização atual de um disco (fora do React: contas e filtros). */
export const getArtwork = (id: number): Artwork => all[id] ?? EMPTY;

/** Para outros stores acompanharem as mudanças (ex.: o ano na coleção). */
export function subscribeArtwork(l: () => void) {
	listeners.add(l);
	return () => {
		listeners.delete(l);
	};
}
export const getAllArtwork = () => all;

/** Todas as personalizações; re-renderiza quando qualquer uma muda. */
export function useAllArtwork(): Readonly<Record<string, Artwork>> {
	return useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => all,
	);
}

export function useArtwork(id: number): Artwork {
	return useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => all[id] ?? EMPTY,
	);
}
