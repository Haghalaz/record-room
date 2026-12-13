/*
 * Login com o Discogs, feito pelo servidor (Supabase Edge Function `api`).
 * O navegador não vê nenhum segredo: nem o do app, nem o token do Discogs.
 * Ele guarda só a sessão do app — um token assinado pelo servidor que diz
 * quem é o usuário — e manda em `Authorization: Bearer …`.
 */

/** Endereço da API (público). Ex.: https://<projeto>.supabase.co/functions/v1/api */
export const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

const SESSION_KEY = "recordroom.session";

export const getSession = () => localStorage.getItem(SESSION_KEY);
export const isLoggedIn = () => getSession() !== null;

export const authHeaders = (): Record<string, string> => {
	const s = getSession();
	return s ? { Authorization: `Bearer ${s}` } : {};
};

export function login() {
	if (!API_URL) throw new Error("Defina VITE_API_URL no .env");
	const back = `${window.location.origin}/auth/callback`;
	window.location.assign(
		`${API_URL}/auth/login?return=${encodeURIComponent(back)}`,
	);
}

/**
 * Chamado em /auth/callback: o servidor volta com `#session=…` (ou
 * `#error=…`). O hash não vai para servidor nenhum nem fica no histórico.
 */
export function finishLogin() {
	const hash = new URLSearchParams(window.location.hash.slice(1));
	history.replaceState(null, "", window.location.pathname);
	const session = hash.get("session");
	if (session) {
		localStorage.setItem(SESSION_KEY, session);
		return;
	}
	throw new Error(
		hash.get("error") === "denied"
			? "Você não autorizou o acesso no Discogs."
			: "O login não terminou; tente de novo.",
	);
}

export function logout() {
	localStorage.removeItem(SESSION_KEY);
	// limpa o que sobrou da versão antiga (tokens do Discogs no navegador)
	localStorage.removeItem("discogs.access_token");
	localStorage.removeItem("discogs.request_token");
}

/** Sessão vencida/revogada: sai e volta para a tela de login. */
export function sessionExpired() {
	logout();
	window.location.assign("/");
}
