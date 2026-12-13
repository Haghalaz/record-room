import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { finishLogin } from "#/services/auth";

export const Route = createFileRoute("/auth/callback")({
	component: Callback,
});

function Callback() {
	const navigate = useNavigate();
	const [error, setError] = useState<string | null>(null);
	const started = useRef(false);

	useEffect(() => {
		if (started.current) return; // StrictMode roda o effect 2x; o hash só vale 1x
		started.current = true;
		try {
			finishLogin();
			navigate({ to: "/" });
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
	}, [navigate]);

	return (
		<div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
			{error ? (
				<>
					<p className="t-meta">{error}</p>
					<a
						href="/"
						className="rounded-full border border-line px-4 py-1.5 text-[0.8125rem] hover:bg-hover"
					>
						Voltar
					</a>
				</>
			) : (
				<p className="t-meta">Entrando…</p>
			)}
		</div>
	);
}
