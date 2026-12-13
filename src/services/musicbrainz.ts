/*
 * MusicBrainz (base aberta, sem chave e com CORS): acha o álbum no Spotify
 * sem login. Os grupos de lançamento ligam as edições físicas (com link do
 * Discogs) à edição digital (com link do Spotify).
 * https://musicbrainz.org/doc/MusicBrainz_API — limite: ~1 requisição/s.
 */

const API = "https://musicbrainz.org/ws/2";
const CACHE_KEY = "recordroom.spotifyAlbum.v2";
const MISS_TTL = 7 * 24 * 3600 * 1000; // "não achei" vale por 7 dias

interface Relation {
	type: string;
	url?: { resource: string };
	release?: { id: string };
}
interface Release {
	id: string;
	relations?: Relation[];
	"release-group"?: { id: string };
}
interface ReleaseGroup {
	id: string;
	score: number;
	title: string;
	"primary-type"?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Fila: no máximo uma requisição a cada 1,1 s (regra do MusicBrainz).
let nextSlot = 0;
async function turn() {
	const now = Date.now();
	const at = Math.max(now, nextSlot);
	nextSlot = at + 1100;
	if (at > now) await sleep(at - now);
}

async function mb<T>(path: string, query: Record<string, string>): Promise<T> {
	const url = new URL(API + path);
	for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
	url.searchParams.set("fmt", "json");
	for (let attempt = 0; attempt < 3; attempt++) {
		await turn();
		const res = await fetch(url, { headers: { Accept: "application/json" } });
		if (res.status === 503) continue; // limite estourado: tenta de novo na fila
		if (res.status === 404) return null as T;
		if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
		return (await res.json()) as T;
	}
	throw new Error("MusicBrainz ocupado; tente de novo.");
}

/** Aspas e caracteres especiais da busca (Lucene) fora. */
const term = (s: string) =>
	s
		.replace(/[\\+\-!(){}[\]^"~*?:/]|&&|\|\|/g, " ")
		.replace(/\s+/g, " ")
		.trim();

const spotifyAlbumIn = (releases: Release[]) => {
	for (const r of releases)
		for (const rel of r.relations ?? []) {
			const m = /open\.spotify\.com\/album\/([A-Za-z0-9]+)/.exec(
				rel.url?.resource ?? "",
			);
			if (m) return m[1];
		}
	return null;
};

const hasDiscogs = (releases: Release[], discogsId: number) =>
	releases.some((r) =>
		(r.relations ?? []).some((rel) =>
			(rel.url?.resource ?? "").endsWith(`/release/${discogsId}`),
		),
	);

async function releasesOf(groupId: string) {
	const page = await mb<{ releases: Release[] } | null>("/release", {
		"release-group": groupId,
		inc: "url-rels",
		limit: "100",
	});
	return page?.releases ?? [];
}

type Cache = Record<string, { id: string | null; at: number }>;

function readCache(): Cache {
	try {
		return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}");
	} catch {
		return {};
	}
}

/**
 * ID do álbum no Spotify para um lançamento do Discogs (ou null).
 * 1) busca o grupo por artista + título e confere pelo ID do Discogs;
 * 2) senão, parte do próprio link do Discogs cadastrado no MusicBrainz.
 * O resultado (inclusive "não tem") fica guardado no navegador.
 */
export async function findSpotifyAlbumId(
	artist: string,
	title: string,
	discogsId: number,
): Promise<string | null> {
	const hit = readCache()[discogsId];
	if (hit && (hit.id || Date.now() - hit.at < MISS_TTL)) return hit.id;

	let found: string | null = null;
	const search = await mb<{ "release-groups": ReleaseGroup[] } | null>(
		"/release-group",
		{
			query: `releasegroup:"${term(title)}" AND artist:"${term(artist)}"`,
			limit: "3",
		},
	);
	const groups = (search?.["release-groups"] ?? []).filter(
		(g) => g.score >= 85,
	);
	let fallback: string | null = null;
	for (const g of groups.slice(0, 2)) {
		const releases = await releasesOf(g.id);
		const id = spotifyAlbumIn(releases);
		if (id && hasDiscogs(releases, discogsId)) {
			found = id; // confirmado: o grupo contém este disco do Discogs
			break;
		}
		if (id && !fallback && g.score === 100) fallback = id;
	}

	if (!found) {
		// pelo link do Discogs cadastrado no MusicBrainz
		const url = await mb<{ relations?: Relation[] } | null>("/url", {
			resource: `https://www.discogs.com/release/${discogsId}`,
			inc: "release-rels",
		});
		const releaseId = url?.relations?.find((r) => r.release)?.release?.id;
		if (releaseId) {
			const release = await mb<Release | null>(`/release/${releaseId}`, {
				inc: "release-groups",
			});
			const groupId = release?.["release-group"]?.id;
			if (groupId) found = spotifyAlbumIn(await releasesOf(groupId));
		}
	}

	found ??= fallback;
	localStorage.setItem(
		CACHE_KEY,
		JSON.stringify({
			...readCache(),
			[discogsId]: { id: found, at: Date.now() },
		}),
	);
	return found;
}
