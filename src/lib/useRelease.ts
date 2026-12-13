import { useEffect, useState } from "react";
import { type DiscogsRelease, discogsService } from "#/services/discogs";

const cache = new Map<number, Promise<DiscogsRelease>>();

export function fetchRelease(id: number) {
	let p = cache.get(id);
	if (!p) {
		p = discogsService.getRelease(id);
		p.catch(() => cache.delete(id)); // não guarda falhas
		cache.set(id, p);
	}
	return p;
}

export function useRelease(id: number | undefined) {
	const [state, setState] = useState<{
		release: DiscogsRelease | null;
		error: string | null;
	}>({ release: null, error: null });

	useEffect(() => {
		if (id === undefined) return;
		let cancelled = false;
		setState({ release: null, error: null });
		fetchRelease(id)
			.then((release) => !cancelled && setState({ release, error: null }))
			.catch(
				(e) =>
					!cancelled &&
					setState({ release: null, error: String(e.message ?? e) }),
			);
		return () => {
			cancelled = true;
		};
	}, [id]);

	return state;
}
