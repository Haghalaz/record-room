import type { PlayerTrack } from "#/player/types";

/*
 * Só links para o Spotify. A API Web dele (com login) não fica aberta para
 * apps públicos de pessoas físicas; os IDs vêm do MusicBrainz/ListenBrainz e
 * o áudio, do player oficial embutido (Widget Terms).
 */

const clean = (artist: string) => artist.replace(/\s\(\d+\)/g, "");

/** Busca no Spotify (quando não achamos a faixa/álbum). */
export const spotifySearchUrl = (artist: string, query: string) =>
	`https://open.spotify.com/search/${encodeURIComponent(`${clean(artist)} ${query}`)}`;

/** Link da faixa no Spotify, ou a busca por ela. */
export const spotifyTrackUrl = (artist: string, track: PlayerTrack) =>
	track.spotify?.url ?? spotifySearchUrl(artist, track.title);
