// OAuth 1.0a (PLAINTEXT) do Discogs — agora só no servidor: o consumer
// secret e o token do usuário nunca vão para o navegador.

export const DISCOGS_API = "https://api.discogs.com";
const AUTHORIZE_URL = "https://www.discogs.com/oauth/authorize";

/** O Discogs exige um User-Agent que identifique o app. */
export const USER_AGENT = "RecordRoom/1.0";

export interface Token {
	token: string;
	secret: string;
}

function consumer() {
	const key = Deno.env.get("DISCOGS_CONSUMER_KEY");
	const secret = Deno.env.get("DISCOGS_CONSUMER_SECRET");
	if (!key || !secret)
		throw new Error("DISCOGS_CONSUMER_KEY / DISCOGS_CONSUMER_SECRET ausentes");
	return { key, secret };
}

const nonce = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");

function header(extra: Record<string, string>, tokenSecret = "") {
	const c = consumer();
	const params: Record<string, string> = {
		oauth_consumer_key: c.key,
		oauth_nonce: nonce(),
		oauth_signature_method: "PLAINTEXT",
		oauth_timestamp: String(Math.floor(Date.now() / 1000)),
		// PLAINTEXT: "consumer_secret&token_secret" (vai só do servidor ao Discogs, por HTTPS)
		oauth_signature: `${encodeURIComponent(c.secret)}&${encodeURIComponent(tokenSecret)}`,
		...extra,
	};
	return `OAuth ${Object.entries(params)
		.map(([k, v]) => `${k}="${encodeURIComponent(v)}"`)
		.join(", ")}`;
}

async function post(path: string, authorization: string) {
	const res = await fetch(`${DISCOGS_API}${path}`, {
		method: "POST",
		headers: {
			Authorization: authorization,
			"Content-Type": "application/x-www-form-urlencoded",
			"User-Agent": USER_AGENT,
		},
	});
	const text = await res.text();
	if (!res.ok) throw new Error(`Discogs OAuth ${res.status}: ${text}`);
	const body = new URLSearchParams(text);
	return {
		token: body.get("oauth_token") ?? "",
		secret: body.get("oauth_token_secret") ?? "",
	};
}

/** 1) Request token (o `secret` fica guardado até o callback). */
export const requestToken = (callbackUrl: string) =>
	post("/oauth/request_token", header({ oauth_callback: callbackUrl }));

/** 2) Para onde mandar o usuário autorizar. */
export const authorizeUrl = (token: string) =>
	`${AUTHORIZE_URL}?oauth_token=${encodeURIComponent(token)}`;

/** 3) Troca o request token + verifier pelo access token. */
export const accessToken = (request: Token, verifier: string) =>
	post(
		"/oauth/access_token",
		header(
			{ oauth_token: request.token, oauth_verifier: verifier },
			request.secret,
		),
	);

/** GET assinado na API do Discogs, em nome do usuário. */
export function discogsGet(path: string, access: Token) {
	return fetch(`${DISCOGS_API}${path}`, {
		headers: {
			Authorization: header({ oauth_token: access.token }, access.secret),
			Accept: "application/json",
			"User-Agent": USER_AGENT,
		},
	});
}
