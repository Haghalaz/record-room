// API do RECORD ROOM (Supabase Edge Function).
//
//   GET  /auth/login?return=<url do app>   → começa o login no Discogs
//   GET  /auth/callback                     → volta do Discogs; manda a sessão ao app
//   GET  /me                                → quem está logado
//   GET  /discogs/<caminho>                 → Discogs assinado no servidor (só leitura,
//                                             só os caminhos que o app usa)
//   GET  /artwork                           → personalizações do usuário
//   PUT  /artwork/<release>                 → grava uma (corpo vazio apaga)
//   POST /artwork/import                    → grava várias (migração do navegador)
//   GET  /img?u=<url>                       → imagem do i.discogs.com com CORS
//                                             (para ler a cor da capa no canvas)
//
// Variáveis (supabase secrets set …): DISCOGS_CONSUMER_KEY, DISCOGS_CONSUMER_SECRET,
// SESSION_SECRET, ALLOWED_ORIGINS (ex.: "https://meusite.com,http://localhost:3000")
// e, só em desenvolvimento local, API_PUBLIC_URL.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { type Artwork, clean, isEmpty } from "./artwork.ts";
import {
	accessToken,
	authorizeUrl,
	discogsGet,
	requestToken,
} from "./oauth.ts";
import { type Session, sign, verify } from "./session.ts";

const db = createClient(
	Deno.env.get("SUPABASE_URL") ?? "",
	Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
	{ auth: { persistSession: false } },
);

/** URL pública desta função (o Discogs volta para cá). */
const publicUrl = () =>
	(
		Deno.env.get("API_PUBLIC_URL") ??
		`${Deno.env.get("SUPABASE_URL")}/functions/v1/api`
	).replace(/\/$/, "");

const origins = () =>
	(Deno.env.get("ALLOWED_ORIGINS") ?? "")
		.split(",")
		.map((o) => o.trim().replace(/\/$/, ""))
		.filter(Boolean);

/** Só aceita voltar para uma das origens do app (nada de redirect aberto). */
function allowedReturn(url: string | null) {
	if (!url) return null;
	try {
		const u = new URL(url);
		return origins().includes(u.origin) ? u.toString() : null;
	} catch {
		return null;
	}
}

function cors(req: Request): Record<string, string> {
	const origin = req.headers.get("Origin");
	if (!origin || !origins().includes(origin)) return {};
	return {
		"Access-Control-Allow-Origin": origin,
		"Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
		"Access-Control-Allow-Headers": "authorization, content-type",
		"Access-Control-Max-Age": "86400",
		Vary: "Origin",
	};
}

const json = (req: Request, body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", ...cors(req) },
	});

const redirect = (to: string) =>
	new Response(null, { status: 302, headers: { Location: to } });

/** A conta do usuário da sessão (com o token do Discogs), se ainda vale. */
async function account(s: Session) {
	const { data } = await db
		.from("accounts")
		.select(
			"discogs_id, username, access_token, access_secret, session_version",
		)
		.eq("discogs_id", s.sub)
		.maybeSingle();
	return data && data.session_version === s.v ? data : null;
}

/* ───────────────────────── login ───────────────────────── */

async function login(url: URL) {
	const back = allowedReturn(url.searchParams.get("return"));
	if (!back) return new Response("return inválido", { status: 400 });
	// limpa logins abandonados (mais de 1 hora)
	await db
		.from("oauth_requests")
		.delete()
		.lt("created_at", new Date(Date.now() - 3600_000).toISOString());
	const req = await requestToken(`${publicUrl()}/auth/callback`);
	await db
		.from("oauth_requests")
		.insert({ token: req.token, secret: req.secret, return_to: back });
	return redirect(authorizeUrl(req.token));
}

async function callback(url: URL) {
	const token =
		url.searchParams.get("oauth_token") ?? url.searchParams.get("denied");
	const verifier = url.searchParams.get("oauth_verifier");
	const { data: pending } = await db
		.from("oauth_requests")
		.select("token, secret, return_to")
		.eq("token", token ?? "")
		.maybeSingle();
	if (!pending)
		return new Response("Login expirado; tente de novo.", { status: 400 });
	await db.from("oauth_requests").delete().eq("token", pending.token);
	const back = new URL(pending.return_to);
	if (!verifier) {
		back.hash = "error=denied";
		return redirect(back.toString());
	}

	const access = await accessToken(pending, verifier);
	const me = await discogsGet("/oauth/identity", access);
	if (!me.ok) throw new Error(`Discogs identity ${me.status}`);
	const { id, username } = (await me.json()) as {
		id: number;
		username: string;
	};

	const { data: existing } = await db
		.from("accounts")
		.select("session_version")
		.eq("discogs_id", id)
		.maybeSingle();
	const v = existing?.session_version ?? 1;
	const { error } = await db.from("accounts").upsert({
		discogs_id: id,
		username,
		access_token: access.token,
		access_secret: access.secret,
		session_version: v,
		updated_at: new Date().toISOString(),
	});
	if (error) throw error;

	back.hash = `session=${await sign({ sub: id, u: username, v })}`;
	return redirect(back.toString());
}

/* ───────────────────────── Discogs (proxy) ───────────────────────── */

/** Os únicos caminhos do Discogs que o app usa — e com quais parâmetros. */
function allowedDiscogs(path: string, s: Session) {
	if (path === "/oauth/identity") return [];
	const coll = /^\/users\/([^/]+)\/collection\/folders\/0\/releases$/.exec(
		path,
	);
	// só a coleção de quem está logado
	if (coll && decodeURIComponent(coll[1]).toLowerCase() === s.u.toLowerCase())
		return ["page", "per_page", "sort", "sort_order"];
	if (/^\/releases\/\d+$/.test(path)) return [];
	return null;
}

async function discogs(req: Request, url: URL, path: string, s: Session) {
	const params = allowedDiscogs(path, s);
	if (!params) return json(req, { error: "caminho não permitido" }, 403);
	const acc = await account(s);
	if (!acc) return json(req, { error: "sessão inválida" }, 401);
	const q = new URLSearchParams();
	for (const p of params) {
		const v = url.searchParams.get(p);
		if (v !== null) q.set(p, v);
	}
	const res = await discogsGet(`${path}${q.size ? `?${q}` : ""}`, {
		token: acc.access_token,
		secret: acc.access_secret,
	});
	return new Response(res.body, {
		status: res.status,
		headers: {
			"Content-Type": res.headers.get("Content-Type") ?? "application/json",
			...cors(req),
		},
	});
}

/* ───────────────────────── personalizações ───────────────────────── */

async function listArtwork(req: Request, s: Session) {
	const { data, error } = await db
		.from("artwork")
		.select("release_id, data")
		.eq("discogs_id", s.sub);
	if (error) throw error;
	return json(
		req,
		Object.fromEntries((data ?? []).map((r) => [r.release_id, r.data])),
	);
}

async function saveArtwork(s: Session, release: number, data: Artwork) {
	if (isEmpty(data)) {
		const { error } = await db
			.from("artwork")
			.delete()
			.eq("discogs_id", s.sub)
			.eq("release_id", release);
		if (error) throw error;
		return;
	}
	const { error } = await db.from("artwork").upsert({
		discogs_id: s.sub,
		release_id: release,
		data,
		updated_at: new Date().toISOString(),
	});
	if (error) throw error;
}

/* ───────────────────────── imagens (cor da capa) ───────────────────────── */

async function image(url: URL) {
	const raw = url.searchParams.get("u") ?? "";
	let src: URL;
	try {
		src = new URL(raw);
	} catch {
		return new Response("u inválido", { status: 400 });
	}
	// só imagens do Discogs: não é um proxy aberto
	if (src.protocol !== "https:" || src.hostname !== "i.discogs.com")
		return new Response("só i.discogs.com", { status: 403 });
	const res = await fetch(src, { headers: { "User-Agent": "RecordRoom/1.0" } });
	const type = res.headers.get("Content-Type") ?? "";
	if (!res.ok || !type.startsWith("image/"))
		return new Response("imagem indisponível", { status: 502 });
	return new Response(res.body, {
		headers: {
			"Content-Type": type,
			"Cache-Control": "public, max-age=604800, immutable",
			"Access-Control-Allow-Origin": "*",
		},
	});
}

/* ───────────────────────── roteamento ───────────────────────── */

Deno.serve(async (req) => {
	if (req.method === "OPTIONS")
		return new Response(null, { status: 204, headers: cors(req) });

	const url = new URL(req.url);
	// o caminho chega como "/api/…" (nome da função na frente)
	const path = url.pathname.replace(/^.*?\/api(?=\/|$)/, "") || "/";

	try {
		if (req.method === "GET" && path === "/auth/login") return await login(url);
		if (req.method === "GET" && path === "/auth/callback")
			return await callback(url);
		if (req.method === "GET" && path === "/img") return await image(url);

		const s = await verify(req);
		if (!s) return json(req, { error: "não autenticado" }, 401);

		if (req.method === "GET" && path === "/me") {
			const acc = await account(s);
			return acc
				? json(req, { id: acc.discogs_id, username: acc.username })
				: json(req, { error: "sessão inválida" }, 401);
		}
		if (req.method === "GET" && path.startsWith("/discogs/"))
			return await discogs(req, url, path.slice("/discogs".length), s);

		if (req.method === "GET" && path === "/artwork")
			return await listArtwork(req, s);

		if (req.method === "POST" && path === "/artwork/import") {
			const body = (await req.json()) as Record<string, unknown>;
			const now = new Date().toISOString();
			const rows = Object.entries(body ?? {})
				.slice(0, 5000)
				.filter(([id]) => /^\d+$/.test(id))
				.map(([id, data]) => ({
					discogs_id: s.sub,
					release_id: Number(id),
					data: clean(data),
					updated_at: now,
				}))
				.filter((r) => !isEmpty(r.data));
			if (rows.length) {
				const { error } = await db.from("artwork").upsert(rows);
				if (error) throw error;
			}
			return json(req, { ok: true, count: rows.length });
		}

		const one = /^\/artwork\/(\d+)$/.exec(path);
		if (req.method === "PUT" && one) {
			const text = await req.text();
			if (text.length > 4096) return json(req, { error: "grande demais" }, 413);
			await saveArtwork(s, Number(one[1]), clean(text ? JSON.parse(text) : {}));
			return json(req, { ok: true });
		}

		return json(req, { error: "não encontrado" }, 404);
	} catch (e) {
		console.error(e);
		return json(req, { error: "erro no servidor" }, 500);
	}
});
