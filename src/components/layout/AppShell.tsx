import { useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { isLoggedIn, login } from "#/services/auth";
import { syncArtwork } from "#/store/artwork";
import { Header } from "./Header";

export function AppShell({ children }: { children: ReactNode }) {
	const path = useRouterState({ select: (s) => s.location.pathname });
	const loggedIn = isLoggedIn();

	// logado: traz as personalizações dos discos do servidor
	useEffect(() => {
		if (loggedIn) syncArtwork().catch((e) => console.warn(e));
	}, [loggedIn]);

	// Callbacks de OAuth renderizam sem casca.
	if (path.startsWith("/auth/")) return <>{children}</>;

	if (!loggedIn) return <SignedOut />;

	return (
		<div className="flex min-h-screen flex-col">
			<Header />
			<main className="flex min-h-0 flex-1 flex-col">{children}</main>
		</div>
	);
}

function SignedOut() {
	return (
		<div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
			<h1 className="font-serif text-3xl font-bold tracking-[0.25em]">
				RECORD ROOM
			</h1>
			<button
				type="button"
				onClick={() => {
					try {
						login();
					} catch (e) {
						alert(e instanceof Error ? e.message : String(e));
					}
				}}
				className="rounded-full bg-fg px-5 py-2 text-sm font-bold text-bg hover:opacity-90"
			>
				Entrar com Discogs
			</button>
		</div>
	);
}
