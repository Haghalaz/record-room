import type { CollectionItem } from "#/services/discogs";
import { getArtwork, type VinylKind, type VinylStyle } from "#/store/artwork";

/*
 * A cor do vinil de cada disco, para as estatísticas. Duas fontes:
 *  1. a personalização feita no app (Personalizar → Vinil) — manda;
 *  2. o texto do formato no Discogs ("Red Translucent", "Clear",
 *     "Black/White Splatter", "Marbled"…), lido por palavras-chave.
 * Vinil preto comum (ou sem cor informada) não entra: devolve null.
 */

export interface VinylColor {
	/** Como desenhar o disco (o mesmo formato da personalização). */
	style: VinylStyle;
	/** Família para agrupar e filtrar: "Vermelho", "Transparente"… */
	family: string;
	/** Cor da bolinha da família. */
	swatch: string;
	source: "custom" | "discogs";
	/** O que o Discogs diz, quando a cor veio de lá. */
	text?: string;
}

const COLORS: Array<{ words: string; name: string; hex: string }> = [
	{
		words: "red|vermelh\\w*|crimson|scarlet|oxblood|burgundy|maroon|blood",
		name: "Vermelho",
		hex: "#c8102e",
	},
	{ words: "orange|laranja|tangerine|amber", name: "Laranja", hex: "#ff7a18" },
	{ words: "yellow|amarel\\w*|mustard|lemon", name: "Amarelo", hex: "#f5c518" },
	{ words: "gold|golden|dourad\\w*", name: "Dourado", hex: "#d4a93a" },
	{
		words: "green|verde|olive|mint|emerald|jade|lime|seafoam",
		name: "Verde",
		hex: "#2e8b57",
	},
	{
		words: "blue|azul|navy|cyan|teal|turquoise|aqua|sky|cobalt",
		name: "Azul",
		hex: "#1e5bc6",
	},
	{
		words: "purple|violet|roxo|lilac|lavender|magenta|plum|grape",
		name: "Roxo",
		hex: "#7b3fa0",
	},
	{ words: "pink|rosa|rose|fuchsia|bubblegum", name: "Rosa", hex: "#ff69b4" },
	{ words: "white|branc\\w*|milky", name: "Branco", hex: "#f2f0ea" },
	{ words: "cream|bone|beige|ivory|creme", name: "Creme", hex: "#efe6cf" },
	{ words: "silver|prata", name: "Prata", hex: "#b9bcc0" },
	{ words: "grey|gray|cinza", name: "Cinza", hex: "#8a8d91" },
	{ words: "brown|marrom|coffee|cola|tan", name: "Marrom", hex: "#8b5a2b" },
	{ words: "black|pret\\w*", name: "Preto", hex: "#111111" },
];

const BLACK = COLORS.find((c) => c.name === "Preto") as (typeof COLORS)[number];

const CLEAR = /\b(clear|transparent|transparente|crystal)\b/i;
const TRANSLUCENT = /\btranslucent\b/i;
const SMOKE = /\bsmok(e|ey|y)\b/i;
const PICTURE = /\bpicture\s+disc\b/i;
const SPLATTER = /\b(splatter|spatter|respingo\w*)\b/i;
const MARBLE = /\b(marble|marbled|swirl|mármore|galaxy|cloudy)\b/i;
const CAMO = /\b(camo|camouflage|camuflad\w*|blob|blobs|aerial)\b/i;
const SPLASH =
	/\b(splash|starburst|sunburst|burst|explosion|colou?r[\s-]in[\s-]colou?r)\b/i;
const SPLIT = /\b(split|half[\s-]?and[\s-]?half|side\s*a\s*\/\s*side\s*b)\b/i;

/** Famílias especiais (sem uma cor do mapa). */
export const SPECIAL = {
	clear: { name: "Transparente", hex: "#e9eef0" },
	smoke: { name: "Fumê", hex: "#2a2622" },
	picture: { name: "Picture disc", hex: "#9a8f80" },
};

/** As cores citadas no texto, na ordem em que aparecem. */
function colorsIn(text: string) {
	const hits: Array<{ at: number; c: (typeof COLORS)[number] }> = [];
	for (const c of COLORS)
		for (const m of text.matchAll(new RegExp(`\\b(${c.words})\\b`, "gi")))
			hits.push({ at: m.index ?? 0, c });
	hits.sort((a, b) => a.at - b.at);
	return [...new Set(hits.map((h) => h.c))];
}

function fromDiscogs(i: CollectionItem): VinylColor | null {
	const formats = i.basic_information.formats ?? [];
	const vinyl = formats.filter((f) => /vinyl|shellac/i.test(f.name));
	if (!vinyl.length) return null;
	const text = vinyl
		.flatMap((f) => [f.text, ...(f.descriptions ?? [])])
		.filter(Boolean)
		.join(" · ");
	const shown = vinyl
		.map((f) => f.text)
		.filter(Boolean)
		.join(" · ");

	const colors = colorsIn(text);
	const clear = CLEAR.test(text);
	const translucent = TRANSLUCENT.test(text);
	const smoke = SMOKE.test(text);
	const picture = PICTURE.test(text);
	const kind: VinylKind = SPLATTER.test(text)
		? "splatter"
		: SPLASH.test(text)
			? "splash"
			: CAMO.test(text)
				? "camo"
				: MARBLE.test(text)
					? "swirl"
					: SPLIT.test(text)
						? "split"
						: "solid";

	const tinted = colors.filter((c) => c.name !== "Preto");
	// preto comum (ou nada dito): não é colorido
	if (!tinted.length && !clear && !smoke && !picture && kind === "solid")
		return null;

	const main = tinted[0] ?? colors[0];
	const second =
		colors.find((c) => c !== main) ?? (kind === "splatter" ? BLACK : null);

	const family = picture
		? SPECIAL.picture
		: tinted[0]
			? { name: tinted[0].name, hex: tinted[0].hex }
			: clear
				? SPECIAL.clear
				: smoke
					? SPECIAL.smoke
					: { name: BLACK.name, hex: BLACK.hex };

	const base = main?.hex ?? (smoke ? SPECIAL.smoke.hex : SPECIAL.clear.hex);
	return {
		style: {
			kind: picture ? "solid" : kind,
			color: picture ? SPECIAL.picture.hex : base,
			color2: second?.hex ?? "#f2f0ea",
			clear: clear
				? main
					? 0.45
					: 0.72
				: translucent
					? 0.4
					: smoke
						? 0.45
						: 0,
		},
		family: family.name,
		swatch: family.hex,
		source: "discogs",
		text: shown || undefined,
	};
}

const rgb = (hex: string) =>
	[1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16));

/** Família da cor escolhida no app: a cor nomeada mais próxima. */
function familyOf(style: VinylStyle) {
	if (style.clear >= 0.5) return SPECIAL.clear;
	const [r, g, b] = rgb(style.color);
	let best = COLORS[0];
	let dist = Number.POSITIVE_INFINITY;
	for (const c of COLORS) {
		const [cr, cg, cb] = rgb(c.hex);
		const d = (r - cr) ** 2 * 0.3 + (g - cg) ** 2 * 0.59 + (b - cb) ** 2 * 0.11;
		if (d < dist) {
			dist = d;
			best = c;
		}
	}
	return { name: best.name, hex: best.hex };
}

export function vinylColorOf(i: CollectionItem): VinylColor | null {
	const custom = getArtwork(i.basic_information.id).vinyl;
	if (custom && (custom.kind !== "black" || custom.clear > 0)) {
		const f = familyOf(custom);
		return { style: custom, family: f.name, swatch: f.hex, source: "custom" };
	}
	return fromDiscogs(i);
}

/** Respingos, mármore, meio a meio, gradiente: mais de uma cor no disco. */
export const hasEffect = (v: VinylColor) =>
	v.style.kind !== "solid" && v.style.kind !== "black";
