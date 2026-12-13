import type { CollectionItem, DiscogsRelease } from "#/services/discogs";

type Basic = CollectionItem["basic_information"];

function Row({
	label,
	children,
}: {
	label: string;
	children?: React.ReactNode;
}) {
	if (children === undefined || children === null || children === "")
		return null;
	return (
		<>
			<dt className="t-caption pt-0.5">{label}</dt>
			<dd className="text-[0.8125rem] text-fg">{children}</dd>
		</>
	);
}

export function formatText(formats?: Basic["formats"]) {
	return (formats ?? [])
		.map((f) =>
			[f.qty !== "1" ? `${f.qty}×` : "", f.name, ...(f.descriptions ?? [])]
				.filter(Boolean)
				.join(" "),
		)
		.join(" · ");
}

/** Metadados do release (Discogs). Campos ausentes simplesmente não aparecem. */
export function ReleaseFacts({
	basic,
	release,
}: {
	basic: Pick<
		Basic,
		"id" | "year" | "labels" | "formats" | "genres" | "styles"
	>;
	release: DiscogsRelease | null;
}) {
	const labels = release?.labels ?? basic.labels;
	const catnos = [
		...new Set(labels?.map((l) => l.catno).filter((c) => c && c !== "none")),
	];
	const tags = [...new Set([...(basic.genres ?? []), ...(basic.styles ?? [])])];

	return (
		<dl className="grid grid-cols-[6.5rem_1fr] gap-x-4 gap-y-2">
			<Row label="Discogs ID">{basic.id}</Row>
			<Row label="Selo">
				{[...new Set(labels?.map((l) => l.name))].join(", ")}
			</Row>
			<Row label="Cat. nº">{catnos.join(", ")}</Row>
			<Row label="País">{release?.country}</Row>
			<Row label="Lançamento">
				{release?.released || (basic.year ? String(basic.year) : "")}
			</Row>
			<Row label="Formato">{formatText(release?.formats ?? basic.formats)}</Row>
			<Row label="Gênero">{tags.join(" · ")}</Row>
		</dl>
	);
}
