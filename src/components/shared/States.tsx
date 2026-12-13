import { Disc3, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

export function LoadingState({ label = "Carregando…" }: { label?: string }) {
	return (
		<output className="flex flex-col items-center gap-3 py-24 text-fg-2 block">
			<LoaderCircle className="h-5 w-5 animate-spin" />
			<span className="t-meta">{label}</span>
		</output>
	);
}

export function EmptyState({
	title,
	children,
	action,
}: {
	title: string;
	children?: ReactNode;
	action?: ReactNode;
}) {
	return (
		<div className="flex flex-col items-center gap-3 py-24 text-center">
			<Disc3 className="h-8 w-8 text-fg-3" />
			<h2 className="t-heading">{title}</h2>
			{children && <p className="t-meta max-w-sm">{children}</p>}
			{action}
		</div>
	);
}

export function ErrorState({
	message,
	onRetry,
}: {
	message: string;
	onRetry?: () => void;
}) {
	return (
		<div
			role="alert"
			className="flex flex-col items-center gap-3 py-24 text-center"
		>
			<h2 className="t-heading">Algo deu errado</h2>
			<p className="t-meta max-w-md break-words">{message}</p>
			{onRetry && (
				<button
					type="button"
					onClick={onRetry}
					className="rounded-full border border-line px-4 py-1.5 text-[0.8125rem] hover:bg-hover"
				>
					Tentar de novo
				</button>
			)}
		</div>
	);
}
