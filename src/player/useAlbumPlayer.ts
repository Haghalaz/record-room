import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DiscogsRelease } from "#/services/discogs";
import { findSpotifyTrackIds } from "#/services/listenbrainz";
import { findSpotifyAlbumId } from "#/services/musicbrainz";

import { albumTracks } from "./albumTracks";
import type { PlaybackStatus, PlayerTrack, SpotifyTrackRef } from "./types";

/*
 * O disco toca no player oficial embutido do Spotify (um <iframe> simples,
 * permitido pelos Widget Terms). Clicar numa faixa troca o que ele mostra e
 * pede o play — o mesmo { command: "play" } que o controller.play() da
 * iFrame API oficial manda, assim que o player avisa que está pronto. Sem
 * login no Spotify ele toca a prévia de 30 s; logado, a faixa inteira — quem
 * decide é o Spotify (e o navegador, se bloquear o autoplay: aí o play é no
 * próprio player).
 * O player avisa por postMessage o que está tocando; escutamos para o disco
 * girar junto e a faixa da lista acender.
 * https://developer.spotify.com/documentation/embeds
 */

export type SpotifyLookup = "searching" | "ready" | "not-found";

export interface AlbumPlayer {
	lookup: SpotifyLookup;
	tracks: PlayerTrack[];
	/** Faixa no player (índice em `tracks`). */
	current: number | null;
	/** Já tocou algo: o disco fica fora da capa. */
	active: boolean;
	status: PlaybackStatus;
	/** Álbum no Spotify, quando achado. */
	albumUrl?: string;
	/** Endereço do player embutido (null: nada para tocar). */
	embedSrc: string | null;
	embedHeight: number;
	/** true: o player mostra o álbum inteiro (não achamos as faixas uma a uma). */
	albumMode: boolean;
	/** Leva a faixa para o player e manda tocar. */
	select: (index: number) => void;
	stop: () => void;
	frame: (el: HTMLIFrameElement | null) => void;
}

export interface AlbumRef {
	artist: string;
	artists: string;
	title: string;
	year?: number;
	discogsId: number;
}

const EMBED = "https://open.spotify.com/embed";
const TRACK_HEIGHT = 80;
const ALBUM_HEIGHT = 352;
/** Trocou de faixa e o som não veio em tanto tempo: considera parado. */
const SWITCH_MS = 8000;

const trackRef = (id: string): SpotifyTrackRef => ({
	id,
	uri: `spotify:track:${id}`,
	url: `https://open.spotify.com/track/${id}`,
});

/** Diagnóstico (só em dev): o que o player do Spotify faz, com horário. */
const debug = (...args: unknown[]) => {
	if (import.meta.env.DEV)
		console.info(`[player ${new Date().toISOString().slice(11, 23)}]`, ...args);
};

/** O que o player manda para a página (só leitura). */
type EmbedMessage =
	| { type: "ready" }
	| { type: "playback_started"; payload?: { playingURI?: string } }
	| {
			type: "playback_update";
			payload?: {
				isPaused?: boolean;
				isBuffering?: boolean;
				position?: number;
				duration?: number;
			};
	  };

export function useAlbumPlayer(
	album: AlbumRef,
	release: DiscogsRelease | null,
): AlbumPlayer {
	const base = useMemo(() => albumTracks(release), [release]);

	const [lookup, setLookup] = useState<SpotifyLookup>("searching");
	const [ids, setIds] = useState<Array<string | null>>([]);
	const [albumId, setAlbumId] = useState<string | null>(null);
	const [current, setCurrent] = useState<number | null>(null);
	const [embedSrc, setEmbedSrc] = useState<string | null>(null);
	const [active, setActive] = useState(false);
	const [status, setStatus] = useState<PlaybackStatus>("idle");

	const tracks = useMemo(
		() =>
			base.map((t, i) => {
				const id = ids[i];
				return id ? { ...t, spotify: trackRef(id) } : t;
			}),
		[base, ids],
	);

	const { artist, title, discogsId } = album;

	// Acha o disco no Spotify por dados abertos: faixa a faixa (ListenBrainz)
	// e o álbum (MusicBrainz), que é o link e o plano B do player.
	useEffect(() => {
		if (!release) return;
		let off = false;
		setIds([]);
		setAlbumId(null);
		setCurrent(null);
		setEmbedSrc(null);
		setLookup("searching");

		const albumP = findSpotifyAlbumId(artist, title, discogsId).catch(
			() => null,
		);
		albumP.then((id) => !off && setAlbumId(id));

		(async () => {
			const found = await findSpotifyTrackIds(
				artist,
				title,
				base.map((t) => t.title),
				discogsId,
			).catch(() => [] as Array<string | null>);
			if (off) return;
			setIds(found);

			// o player aparece com a primeira faixa achada (parado)
			const first = found.find(Boolean);
			if (first) {
				setEmbedSrc(`${EMBED}/track/${first}`);
				setLookup("ready");
				return;
			}
			const id = await albumP;
			if (off) return;
			if (id) {
				setEmbedSrc(`${EMBED}/album/${id}`);
				setLookup("ready");
			} else setLookup("not-found");
		})();

		return () => {
			off = true;
		};
	}, [release, base, artist, title, discogsId]);

	const iframe = useRef<HTMLIFrameElement | null>(null);
	/** A faixa foi escolhida por clique: tocar assim que o player carregar. */
	const autoplay = useRef(false);
	/**
	 * Trocando de faixa: fica "loading" (o disco segue fora e girando) até o
	 * player começar a tocar. Pausas que chegam nesse meio-tempo são do
	 * carregamento, não do usuário. Se o som não vier (autoplay bloqueado),
	 * desiste depois de SWITCH_MS.
	 */
	const switching = useRef<number | null>(null);
	const endSwitch = useCallback(() => {
		if (switching.current !== null) window.clearTimeout(switching.current);
		switching.current = null;
	}, []);
	const startSwitch = useCallback(() => {
		endSwitch();
		setStatus("loading");
		switching.current = window.setTimeout(() => {
			switching.current = null;
			setStatus((s) => (s === "loading" ? "paused" : s));
		}, SWITCH_MS);
	}, [endSwitch]);
	const live = useRef({ tracks, status, embedSrc });
	live.current = { tracks, status, embedSrc };

	// Escuta o player (só o nosso iframe, só do Spotify).
	useEffect(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.origin !== "https://open.spotify.com") return;
			if (!iframe.current || e.source !== iframe.current.contentWindow) return;
			let msg: EmbedMessage;
			try {
				msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
			} catch {
				return;
			}
			debug(msg?.type, msg && "payload" in msg ? msg.payload : "");
			if (msg?.type === "ready") {
				if (!autoplay.current) return;
				autoplay.current = false;
				const send = (command: string) =>
					e.source?.postMessage({ command }, { targetOrigin: e.origin });
				send("load_complete_ack"); // o que a iFrame API responde ao "ready"
				send("play");
			} else if (msg?.type === "playback_started") {
				const uri = msg.payload?.playingURI;
				const i = live.current.tracks.findIndex((t) => t.spotify?.uri === uri);
				if (i >= 0) setCurrent(i);
			} else if (msg?.type === "playback_update") {
				const p = msg.payload ?? {};
				const pos = p.position ?? 0;
				if (pos !== watch.pos) watch = { pos, at: Date.now(), warned: false };
				if (p.isPaused) {
					if (switching.current !== null) return; // ainda carregando a faixa
					setStatus((s) => (s === "idle" ? s : "paused"));
					return;
				}
				// no fim o Spotify não pausa: segue isPaused=false na última posição
				if (p.duration && pos >= p.duration) {
					setStatus("ended");
					return;
				}
				endSwitch();
				setActive(true);
				setStatus(p.isBuffering ? "loading" : "playing");
			}
		};

		// diagnóstico: tocando sem a posição andar (ou sem notícias do player)
		let watch = { pos: -1, at: Date.now(), warned: false };
		const stall = import.meta.env.DEV
			? window.setInterval(() => {
					if (live.current.status !== "playing" || watch.warned) return;
					const idle = Date.now() - watch.at;
					if (idle < 5000) return;
					watch.warned = true;
					debug(
						`⚠ TRAVOU: tocando, mas parado em ${watch.pos} ms há ${Math.round(idle / 1000)} s`,
					);
				}, 1000)
			: 0;

		window.addEventListener("message", onMessage);
		return () => {
			window.removeEventListener("message", onMessage);
			clearInterval(stall);
			endSwitch();
		};
	}, [endSwitch]);

	const select = useCallback(
		(index: number) => {
			const id = live.current.tracks[index]?.spotify?.id;
			if (!id) return;
			const src = `${EMBED}/track/${id}`;
			startSwitch();
			if (live.current.embedSrc === src) {
				// a faixa já está no player: não recarrega, só manda tocar
				iframe.current?.contentWindow?.postMessage(
					{ command: "play" },
					{ targetOrigin: "https://open.spotify.com" },
				);
				return;
			}
			setCurrent(index);
			autoplay.current = true;
			setEmbedSrc(src);
		},
		[startSwitch],
	);

	/** Sem comandar o player: tirar o iframe é o que para o som. */
	const stop = useCallback(() => {
		autoplay.current = false;
		endSwitch();
		setEmbedSrc(null);
		setActive(false);
		setStatus("idle");
	}, [endSwitch]);

	const frame = useCallback((el: HTMLIFrameElement | null) => {
		debug(el ? `iframe montado: ${el.src}` : "iframe desmontado");
		iframe.current = el;
	}, []);

	useEffect(() => {
		debug("embedSrc =", embedSrc);
	}, [embedSrc]);

	const albumMode = !!embedSrc?.includes("/album/");

	return {
		lookup,
		tracks,
		current,
		active,
		status,
		albumUrl: albumId ? `https://open.spotify.com/album/${albumId}` : undefined,
		embedSrc,
		embedHeight: albumMode ? ALBUM_HEIGHT : TRACK_HEIGHT,
		albumMode,
		select,
		stop,
		frame,
	};
}
