import { API_URL, authHeaders, sessionExpired } from "./auth";
import { createHttpClient } from "./http";

// A API do Discogs passa pelo servidor (Edge Function), que assina cada
// chamada com o token do usuário — guardado lá, nunca no navegador.
const http = createHttpClient(
	`${API_URL}/discogs`,
	authHeaders,
	sessionExpired,
);

export interface DiscogsImage {
	type: "primary" | "secondary";
	uri: string;
	uri150?: string;
	width?: number;
	height?: number;
}

export interface DiscogsRelease {
	id: number;
	title: string;
	year: number;
	country?: string;
	released?: string;
	uri?: string;
	notes?: string;
	identifiers?: { type: string; value: string; description?: string }[];
	artists: { name: string }[];
	labels?: { name: string; catno: string }[];
	formats?: {
		name: string;
		qty: string;
		descriptions?: string[];
		/** Texto livre do formato — muitas vezes a cor: "Red Translucent", "Clear"… */
		text?: string;
	}[];
	genres: string[];
	styles?: string[];
	tracklist?: {
		position: string;
		title: string;
		duration: string;
		type_?: string;
	}[];
	thumb?: string;
	images?: DiscogsImage[];
}

export interface Identity {
	id: number;
	username: string;
	resource_url: string;
	consumer_name: string;
}

export interface InstanceNote {
	field_id: number;
	value: string;
}

export interface CollectionItem {
	id: number;
	instance_id: number;
	folder_id?: number;
	rating?: number;
	notes?: InstanceNote[];
	date_added: string;
	basic_information: {
		id: number;
		title: string;
		year: number;
		artists: { name: string }[];
		labels?: { name: string; catno: string }[];
		formats?: {
			name: string;
			qty: string;
			descriptions?: string[];
			/** Texto livre do formato — muitas vezes a cor: "Red Translucent", "Clear"… */
			text?: string;
		}[];
		genres?: string[];
		styles?: string[];
		thumb: string;
		cover_image: string;
	};
}

export interface CollectionResponse {
	pagination: { page: number; pages: number; per_page: number; items: number };
	releases: CollectionItem[];
}

export interface CollectionParams {
	page?: number;
	perPage?: number;
	sort?: "added" | "artist" | "title" | "year" | "rating";
	sortOrder?: "asc" | "desc";
}

let identityPromise: Promise<string> | null = null;

export const discogsService = {
	getRelease: (id: number) => http.get<DiscogsRelease>(`/releases/${id}`),

	// GET /oauth/identity
	getIdentity: () => http.get<Identity>("/oauth/identity"),

	// GET /users/{username}/collection/folders/0/releases
	getCollection: (
		username: string,
		{
			page = 1,
			perPage = 100,
			sort = "added",
			sortOrder = "desc",
		}: CollectionParams = {},
	) =>
		http.get<CollectionResponse>(
			`/users/${encodeURIComponent(username)}/collection/folders/0/releases`,
			{
				query: {
					page,
					per_page: perPage,
					sort,
					sort_order: sortOrder,
				},
			},
		),

	// Percorre todas as páginas (em sequência, por causa do rate limit).
	getAllCollection: async (
		username: string,
		params: Omit<CollectionParams, "page"> = {},
	) => {
		const first = await discogsService.getCollection(username, {
			...params,
			page: 1,
		});
		const releases = [...first.releases];
		for (let page = 2; page <= first.pagination.pages; page++) {
			const next = await discogsService.getCollection(username, {
				...params,
				page,
			});
			releases.push(...next.releases);
		}
		return releases;
	},

	// Identity -> coleção do usuário autenticado.
	getMyCollection: async (params?: CollectionParams) => {
		const { username } = await discogsService.getIdentity();
		return discogsService.getCollection(username, params);
	},

	// Identity -> coleção inteira do usuário autenticado.
	getAllMyCollection: async (params?: Omit<CollectionParams, "page">) => {
		const { username } = await discogsService.getIdentity();
		return discogsService.getAllCollection(username, params);
	},

	// Usuário autenticado (memoizado: evita repetir /oauth/identity).
	getUsername: () => {
		identityPromise ??= discogsService
			.getIdentity()
			.then((i) => i.username)
			.catch((e) => {
				identityPromise = null;
				throw e;
			});
		return identityPromise;
	},
};
