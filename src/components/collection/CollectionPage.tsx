import {
	ArrowDownUp,
	ChevronDown,
	Infinity as InfinityIcon,
} from "lucide-react";
import { useEffect, useMemo } from "react";
import { loadCollection, useCollection } from "#/store/collection";
import {
	type ShelfSort,
	SORTS,
	setShelfPrefs,
	sortItems,
	useShelfPrefs,
} from "#/store/shelfPrefs";
import { EmptyState, ErrorState, LoadingState } from "../shared/States";
import { VinylCarousel } from "./VinylCarousel";

export function CollectionPage() {
	const { status, items, error } = useCollection();
	const { sort, infinite } = useShelfPrefs();
	const sorted = useMemo(() => sortItems(items, sort), [items, sort]);

	useEffect(() => {
		loadCollection();
	}, []);

	if (status === "idle" || (status === "loading" && items.length === 0))
		return <LoadingState label="Carregando…" />;
	if (status === "error" && items.length === 0)
		return (
			<ErrorState
				message={error ?? "Falha ao carregar."}
				onRetry={() => loadCollection(true)}
			/>
		);
	if (items.length === 0) return <EmptyState title="Coleção vazia" />;

	return (
		<>
			<ShelfControls count={items.length} sort={sort} infinite={infinite} />
			<VinylCarousel items={sorted} infinite={infinite} />
		</>
	);
}

/** Ordem da fileira e se ela dá a volta. Fica fora do palco (não arrasta). */
function ShelfControls({
	count,
	sort,
	infinite,
}: {
	count: number;
	sort: ShelfSort;
	infinite: boolean;
}) {
	return (
		<div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-1 md:px-6">
			<p className="t-caption">
				{count} {count === 1 ? "disco" : "discos"}
			</p>
			<div className="flex items-center gap-2">
				<label className="relative inline-flex items-center">
					<span className="sr-only">Ordenar por</span>
					<ArrowDownUp className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-fg-3" />
					<select
						value={sort}
						onChange={(e) =>
							setShelfPrefs({ sort: e.target.value as ShelfSort })
						}
						className="cursor-pointer appearance-none rounded-full border border-line bg-surface py-1.5 pl-8 pr-8 text-[0.8125rem] text-fg transition-colors hover:bg-hover"
					>
						{SORTS.map((s) => (
							<option key={s.value} value={s.value}>
								{s.label}
							</option>
						))}
					</select>
					<ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-fg-3" />
				</label>

				<button
					type="button"
					role="switch"
					aria-checked={infinite}
					onClick={() => setShelfPrefs({ infinite: !infinite })}
					title={
						infinite
							? "Fileira infinita: depois do último vem o primeiro"
							: "Fileira com começo e fim"
					}
					className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-3 pr-2 text-[0.8125rem] text-fg-2 transition-colors hover:bg-hover hover:text-fg"
				>
					<InfinityIcon className="h-4 w-4" />
					<span className="hidden sm:inline">Infinito</span>
					<span
						aria-hidden
						className={`relative h-4 w-7 rounded-full transition-colors ${
							infinite ? "bg-gold" : "bg-elevated"
						}`}
					>
						<span
							className={`absolute top-0.5 h-3 w-3 rounded-full bg-fg shadow-e1 transition-transform ${
								infinite ? "translate-x-3.5" : "translate-x-0.5"
							}`}
						/>
					</span>
				</button>
			</div>
		</div>
	);
}
