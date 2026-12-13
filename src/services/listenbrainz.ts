/*
 * ListenBrainz Labs (aberto, sem chave e com CORS): o ID de cada faixa no
 * Spotify a partir de artista + álbum + título — o que a API do Spotify só
 * entrega com login. Com o ID, o link leva direto à faixa no Spotify.
 * https://labs.api.listenbrainz.org/spotify-id-from-metadata
 */

const API = "https://labs.api.listenbrainz.org/spotify-id-from-metadata/json";
const CACHE_KEY = "recordroom.spotifyTracks.v1";
const MISS_TTL = 7 * 24 * 3600 * 1000; // "não achei nenhuma" vale por 7 dias
const BATCH = 50;

type Cache = Record<string, { ids: Array<string | null>; at: number }>;

function readCache(): Cache {
	try {
		return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}");
	} catch {
		return {};
	}
}

/**
 * ID no Spotify de cada faixa (na mesma ordem de `titles`; null = não achou).
 * O resultado fica guardado no navegador por lançamento do Discogs.
 */
export async function findSpotifyTrackIds(
	artist: string,
	album: string,
	titles: string[],
	discogsId: number,
): Promise<Array<string | null>> {
	if (!titles.length) return [];
	const hit = readCache()[discogsId];
	if (
		hit &&
		hit.ids.length === titles.length &&
		(hit.ids.some(Boolean) || Date.now() - hit.at < MISS_TTL)
	)
		return hit.ids;

	const ids: Array<string | null> = [];
	for (let i = 0; i < titles.length; i += BATCH) {
		const res = await fetch(API, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(
				titles.slice(i, i + BATCH).map((track) => ({
					artist_name: artist,
					release_name: album,
					track_name: track,
				})),
			),
		});
		if (!res.ok) throw new Error(`ListenBrainz ${res.status}`);
		const rows = (await res.json()) as Array<{ spotify_track_ids?: string[] }>;
		for (let k = 0; k < Math.min(BATCH, titles.length - i); k++)
			ids.push(rows[k]?.spotify_track_ids?.[0] ?? null);
	}

	localStorage.setItem(
		CACHE_KEY,
		JSON.stringify({ ...readCache(), [discogsId]: { ids, at: Date.now() } }),
	);
	return ids;
}
