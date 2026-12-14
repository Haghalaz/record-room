// Validação da personalização de um disco antes de gravar: só os campos
// conhecidos, com tipos e limites. O que não passa é descartado.

const KINDS = [
	"black",
	"solid",
	"gradient",
	"split",
	"splatter",
	"swirl",
	"camo",
	"splash",
];
const HEX = /^#[0-9a-f]{6}$/i;

/** Foto: uma URL https do Discogs, ou "printed" (verso impresso). */
const photo = (v: unknown) =>
	typeof v === "string" &&
	v.length <= 600 &&
	(v === "printed" || /^https:\/\/([a-z0-9-]+\.)*discogs\.com\//i.test(v))
		? v
		: undefined;

export interface Artwork {
	front?: string;
	back?: string;
	label?: string;
	labelZoom?: number;
	vinyl?: { kind: string; color: string; color2: string; clear: number };
}

export function clean(input: unknown): Artwork {
	if (!input || typeof input !== "object") return {};
	const a = input as Record<string, unknown>;
	const out: Artwork = {};
	const front = photo(a.front);
	const back = photo(a.back);
	const label = photo(a.label);
	if (front) out.front = front;
	if (back) out.back = back;
	if (label) out.label = label;
	if (typeof a.labelZoom === "number" && a.labelZoom >= 1 && a.labelZoom <= 4)
		out.labelZoom = a.labelZoom;
	const v = a.vinyl as Record<string, unknown> | undefined;
	if (
		v &&
		typeof v === "object" &&
		KINDS.includes(String(v.kind)) &&
		HEX.test(String(v.color)) &&
		HEX.test(String(v.color2)) &&
		typeof v.clear === "number"
	)
		out.vinyl = {
			kind: String(v.kind),
			color: String(v.color),
			color2: String(v.color2),
			clear: Math.min(0.85, Math.max(0, v.clear)),
		};
	return out;
}

export const isEmpty = (a: Artwork) => Object.keys(a).length === 0;
