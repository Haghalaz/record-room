import { API_URL } from "#/services/auth";

export type RGB = [number, number, number];

/** Hash determinístico → mesma cor em toda renderização. */
export function hash(text: string) {
	let h = 2166136261;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

export function hslToRgb(h: number, s: number, l: number): RGB {
	const a = s * Math.min(l, 1 - l);
	const f = (n: number) => {
		const k = (n + h / 30) % 12;
		return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
	};
	return [
		Math.round(f(0) * 255),
		Math.round(f(8) * 255),
		Math.round(f(4) * 255),
	];
}

/** Cor de reserva para discos sem arte (ou arte sem CORS). Tons contidos. */
export function fallbackColor(seed: string): RGB {
	const h = hash(seed);
	return hslToRgb(
		h % 360,
		0.28 + ((h >> 9) % 22) / 100,
		0.22 + ((h >> 17) % 18) / 100,
	);
}

export const luminance = ([r, g, b]: RGB) =>
	(0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

export const rgb = ([r, g, b]: RGB, a = 1) => `rgb(${r} ${g} ${b} / ${a})`;

export function shade([r, g, b]: RGB, amount: number): RGB {
	const t = amount < 0 ? 0 : 255;
	const p = Math.abs(amount);
	return [r, g, b].map((c) => Math.round((t - c) * p + c)) as RGB;
}

// ── Extração da cor dominante da arte (best-effort) ──
const cache = new Map<string, RGB | null>();
const waiting: Array<() => void> = [];
let running = 0;

function slot() {
	return new Promise<void>((resolve) => {
		const go = () => {
			running++;
			resolve();
		};
		if (running < 3) go();
		else waiting.push(go);
	});
}

/** Cor já extraída (síncrono): evita piscar o fallback ao remontar um elemento. */
export const cachedColor = (url: string) => cache.get(url) ?? undefined;

/** Média dos pixels com cor (24×24). null se o canvas não puder ser lido. */
function readPixels(src: string, cors: boolean): Promise<RGB | null> {
	return new Promise((resolve) => {
		const img = new Image();
		if (cors) img.crossOrigin = "anonymous";
		img.referrerPolicy = "no-referrer";
		img.onerror = () => resolve(null);
		img.onload = () => {
			try {
				const c = document.createElement("canvas");
				c.width = c.height = 24;
				const ctx = c.getContext("2d", { willReadFrequently: true });
				if (!ctx) return resolve(null);
				ctx.drawImage(img, 0, 0, 24, 24);
				const d = ctx.getImageData(0, 0, 24, 24).data;
				let r = 0;
				let g = 0;
				let b = 0;
				let w = 0;
				for (let i = 0; i < d.length; i += 4) {
					const max = Math.max(d[i], d[i + 1], d[i + 2]);
					const min = Math.min(d[i], d[i + 1], d[i + 2]);
					const weight = 0.15 + (max - min) / 255; // favorece pixels com cor
					r += d[i] * weight;
					g += d[i + 1] * weight;
					b += d[i + 2] * weight;
					w += weight;
				}
				resolve([Math.round(r / w), Math.round(g / w), Math.round(b / w)]);
			} catch {
				resolve(null); // canvas "tainted"
			}
		};
		img.src = src;
	});
}

/**
 * Imagens do Discogs passam pela API (`/img`), que devolve com CORS: assim o
 * canvas pode ler os pixels (o servidor de imagens do Discogs não manda CORS).
 */
const viaApi = (url: string) =>
	API_URL && url.startsWith("https://i.discogs.com/")
		? `${API_URL}/img?u=${encodeURIComponent(url)}`
		: url;

/**
 * Cor dominante da arte (para a lombada). Tenta pelo proxy e depois direto
 * (CORS); se nada der, devolve null (usa-se o fallback).
 * Resultado em cache, com no máximo 3 imagens por vez.
 */
export async function dominantColor(url: string): Promise<RGB | null> {
	if (cache.has(url)) return cache.get(url) ?? null;
	await slot();
	try {
		const proxied = viaApi(url);
		const color =
			(proxied !== url ? await readPixels(proxied, true) : null) ??
			(await readPixels(url, true));
		cache.set(url, color);
		return color;
	} finally {
		running--;
		waiting.shift()?.();
	}
}
