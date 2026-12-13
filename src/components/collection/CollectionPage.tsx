import { useEffect } from "react";
import { loadCollection, useCollection } from "#/store/collection";
import { EmptyState, ErrorState, LoadingState } from "../shared/States";
import { VinylCarousel } from "./VinylCarousel";

export function CollectionPage() {
	const { status, items, error } = useCollection();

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

	return <VinylCarousel items={items} />;
}
