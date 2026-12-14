import { type ReactNode, useEffect, useId, useState } from "react";
import { setPrice, setYear, useArtwork, validYear } from "#/store/artwork";
import type { Basic } from "./parts";

/*
 * Sua cópia: o que o Discogs não sabe. O preço pago (vai para as
 * estatísticas) e, só quando o lançamento veio sem ano, o ano. Cada campo
 * grava ao sair dele ou no Enter; Esc desfaz.
 */

const BRL = new Intl.NumberFormat("pt-BR", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

/** "1.234,56", "129,9", "R$ 80" ou "80.5" → número (vazio → undefined). */
function parsePrice(text: string): number | undefined | null {
	const t = text.replace(/r\$|\s/gi, "");
	if (!t) return undefined;
	const n = Number(
		t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t,
	);
	return Number.isFinite(n) && n > 0 && n <= 1_000_000 ? n : null;
}

export function CopyFields({ b }: { b: Basic }) {
	const art = useArtwork(b.id);
	// o ano só aparece se o Discogs não tem (o seu fica em art.year)
	const askYear = art.year !== undefined || !b.year;

	return (
		<div className="grid gap-3 sm:grid-cols-2">
			<Field
				label="Preço pago"
				prefix="R$"
				placeholder="0,00"
				inputMode="decimal"
				value={art.price === undefined ? "" : BRL.format(art.price)}
				hint="Entra nas estatísticas"
				commit={(text) => {
					const p = parsePrice(text);
					if (p === null) return "Use um valor como 129,90";
					setPrice(b.id, p);
				}}
			/>
			{askYear && (
				<Field
					label="Ano de lançamento"
					placeholder="ex.: 1977"
					inputMode="numeric"
					maxLength={4}
					value={art.year === undefined ? "" : String(art.year)}
					hint="O Discogs não tem o ano deste disco"
					commit={(text) => {
						const t = text.trim();
						if (!t) return void setYear(b.id);
						const y = Number(t);
						if (!validYear(y))
							return `Entre 1877 e ${new Date().getFullYear() + 1}`;
						setYear(b.id, y);
					}}
				/>
			)}
		</div>
	);
}

function Field({
	label,
	prefix,
	value,
	hint,
	commit,
	...input
}: {
	label: string;
	prefix?: ReactNode;
	value: string;
	hint: string;
	/** Grava o texto; devolve uma mensagem se ele não vale. */
	commit: (text: string) => string | undefined;
	placeholder: string;
	inputMode: "decimal" | "numeric";
	maxLength?: number;
}) {
	const id = useId();
	const [draft, setDraft] = useState(value);
	const [error, setError] = useState<string>();
	// mudou fora daqui (outro disco, sincronização): mostra o valor novo
	useEffect(() => {
		setDraft(value);
		setError(undefined);
	}, [value]);

	const save = () => {
		if (draft === value) return setError(undefined);
		const problem = commit(draft);
		setError(problem);
		// válido mas igual (ex.: "80" → "80,00"): reformata
		if (!problem) setDraft(value);
	};

	return (
		<div>
			<label htmlFor={id} className="t-caption">
				{label}
			</label>
			<div
				className={`mt-1.5 flex items-center gap-2 rounded-xl border bg-bg/60 px-3 transition-colors focus-within:border-fg-3 ${
					error ? "border-accent" : "border-line"
				}`}
			>
				{prefix && <span className="text-[0.8125rem] text-fg-3">{prefix}</span>}
				<input
					id={id}
					{...input}
					value={draft}
					autoComplete="off"
					aria-invalid={!!error}
					aria-describedby={`${id}-hint`}
					onChange={(e) => setDraft(e.target.value)}
					onBlur={save}
					onKeyDown={(e) => {
						if (e.key === "Enter") e.currentTarget.blur();
						else if (e.key === "Escape") {
							e.stopPropagation(); // não fecha o modal
							setDraft(value);
							setError(undefined);
						}
					}}
					className="min-w-0 flex-1 bg-transparent py-2 text-[0.875rem] tabular-nums text-fg outline-none placeholder:text-fg-3"
				/>
			</div>
			<p
				id={`${id}-hint`}
				className={`mt-1 text-[0.6875rem] ${error ? "text-accent" : "text-fg-3"}`}
			>
				{error ?? hint}
			</p>
		</div>
	);
}
