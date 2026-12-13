// Sessão do app: um token curto assinado (HMAC-SHA256) com SESSION_SECRET.
// Diz só "quem é" (id do Discogs); o token do Discogs continua no banco.

export interface Session {
	/** id do usuário no Discogs */
	sub: number;
	/** username no Discogs */
	u: string;
	/** versão da sessão (accounts.session_version): trocar invalida tudo */
	v: number;
	/** expira em (segundos unix) */
	exp: number;
}

const DAYS = 30;
const enc = new TextEncoder();

const b64url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");

const fromB64url = (s: string) =>
	Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
		c.charCodeAt(0),
	);

let keyPromise: Promise<CryptoKey> | null = null;
function key() {
	const secret = Deno.env.get("SESSION_SECRET");
	if (!secret || secret.length < 32)
		throw new Error("SESSION_SECRET ausente (use 32+ caracteres aleatórios)");
	keyPromise ??= crypto.subtle.importKey(
		"raw",
		enc.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
	return keyPromise;
}

export async function sign(s: Omit<Session, "exp">) {
	const payload: Session = {
		...s,
		exp: Math.floor(Date.now() / 1000) + DAYS * 86400,
	};
	const body = b64url(enc.encode(JSON.stringify(payload)));
	const mac = new Uint8Array(
		await crypto.subtle.sign("HMAC", await key(), enc.encode(body)),
	);
	return `${body}.${b64url(mac)}`;
}

/** A sessão do header `Authorization: Bearer …`, ou null se inválida/vencida. */
export async function verify(req: Request): Promise<Session | null> {
	const raw = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
	const [body, mac] = raw?.split(".") ?? [];
	if (!body || !mac) return null;
	try {
		const ok = await crypto.subtle.verify(
			"HMAC",
			await key(),
			fromB64url(mac),
			enc.encode(body),
		);
		if (!ok) return null;
		const s = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Session;
		return s.exp > Date.now() / 1000 ? s : null;
	} catch {
		return null;
	}
}
