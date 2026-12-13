import type { DiscogsRelease } from "#/services/discogs";
import type { PlayerTrack } from "./types";

/** "3:23" → 203 (Discogs às vezes não informa). */
function seconds(duration?: string) {
	const m = /^(\d+):(\d{2})$/.exec(duration ?? "");
	return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** Disco a partir da posição: "1-3" → 1; lados A/B → 1, C/D → 2… */
function discOf(position: string) {
	const numbered = /^(\d+)[-.]/.exec(position);
	if (numbered) return Number(numbered[1]);
	const side = /^([A-Z])/i.exec(position)?.[1].toUpperCase();
	return side ? Math.floor((side.charCodeAt(0) - 65) / 2) + 1 : 1;
}

/** Faixas tocáveis do Discogs (sem títulos de lado/seção), na ordem do disco. */
export function albumTracks(release: DiscogsRelease | null): PlayerTrack[] {
	return (release?.tracklist ?? [])
		.filter((t) => (t.type_ ?? "track") === "track")
		.map((t, i) => ({
			id: `${i}-${t.position}`,
			position: t.position,
			title: t.title,
			durationSec: seconds(t.duration),
			disc: discOf(t.position),
			side: /^([A-Z])/i.exec(t.position)?.[1].toUpperCase(),
		}));
}

/** 45 RPM quando o Discogs diz; senão 33⅓. */
export const rpmOf = (release: DiscogsRelease | null): 33 | 45 =>
	release?.formats?.some((f) =>
		f.descriptions?.some((d) => /45\s*rpm/i.test(d)),
	)
		? 45
		: 33;
