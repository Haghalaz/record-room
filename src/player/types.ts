export type PlaybackStatus =
	| "idle"
	| "loading"
	| "playing"
	| "paused"
	| "ended"
	| "error";

/** preview = <audio> com progresso real; embed/external = sem progresso. */
export type PlaybackSource = "preview" | "embed" | "external" | "none";

export interface PlaybackState {
	trackId: string;
	status: PlaybackStatus;
	/** Valores no instante do último evento de status; use getTime() para o tempo ao vivo. */
	currentTime: number;
	duration: number;
	progress: number;
	source: PlaybackSource;
	error?: string;
}

export interface SpotifyTrackRef {
	id: string;
	uri: string;
	url: string;
}

export interface PlayerTrack {
	id: string;
	/** Posição no Discogs: "A1", "B2", "1-3"... */
	position: string;
	title: string;
	durationSec?: number;
	disc: number;
	side?: string;
	/** Faixa no Spotify (player embutido e link). */
	spotify?: SpotifyTrackRef;
}

export interface PlaybackCapabilities {
	/** currentTime/duration reais e confiáveis. */
	progress: boolean;
	volume: boolean;
	/** play/pause/seek controláveis por nós. */
	transport: boolean;
}

export interface PlaybackProvider {
	readonly source: PlaybackSource;
	readonly capabilities: PlaybackCapabilities;
	getState(): PlaybackState;
	/** Leitura imperativa e barata do tempo (para rAF); não dispara re-render. */
	getTime(): { currentTime: number; duration: number };
	subscribe(listener: () => void): () => void;
	load(track: PlayerTrack): void;
	play(): Promise<void>;
	pause(): void;
	seek?(seconds: number): void;
	setVolume?(volume: number): void;
	dispose(): void;
}
