export class HttpError extends Error {
	constructor(
		public status: number,
		public statusText: string,
		public body: unknown,
	) {
		super(`HTTP ${status} ${statusText}`);
		this.name = "HttpError";
	}
}

type Query = Record<string, string | number | boolean | undefined | null>;

export interface RequestOptions extends Omit<RequestInit, "body"> {
	query?: Query;
	body?: unknown;
}

export function createHttpClient(
	baseUrl: string,
	defaultHeaders: HeadersInit | (() => HeadersInit) = {},
	/** Chamado num 401 (sessão vencida). */
	onUnauthorized?: () => void,
) {
	async function request<T>(
		path: string,
		{ query, body, headers, ...init }: RequestOptions = {},
	): Promise<T> {
		const url = new URL(
			baseUrl.replace(/\/$/, "") + path,
			window.location.origin,
		);
		for (const [key, value] of Object.entries(query ?? {})) {
			if (value !== undefined && value !== null) {
				url.searchParams.set(key, String(value));
			}
		}

		const res = await fetch(url, {
			...init,
			headers: {
				Accept: "application/json",
				...(body !== undefined && { "Content-Type": "application/json" }),
				...(typeof defaultHeaders === "function"
					? defaultHeaders()
					: defaultHeaders),
				...headers,
			},
			body: body !== undefined ? JSON.stringify(body) : undefined,
		});

		const text = await res.text();
		const data = text ? safeJson(text) : null;

		if (res.status === 401) onUnauthorized?.();
		if (!res.ok) throw new HttpError(res.status, res.statusText, data);
		return data as T;
	}

	return {
		get: <T>(path: string, opts?: RequestOptions) =>
			request<T>(path, { ...opts, method: "GET" }),
		post: <T>(path: string, body?: unknown, opts?: RequestOptions) =>
			request<T>(path, { ...opts, method: "POST", body }),
		put: <T>(path: string, body?: unknown, opts?: RequestOptions) =>
			request<T>(path, { ...opts, method: "PUT", body }),
		delete: <T>(path: string, opts?: RequestOptions) =>
			request<T>(path, { ...opts, method: "DELETE" }),
	};
}

function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}
