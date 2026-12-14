import {
	ArrowUpRight,
	Check,
	ListFilter,
	RefreshCw,
	Star,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { CollectionItem } from "#/services/discogs";
import { useAllArtwork } from "#/store/artwork";
import { loadCollection, useCollection } from "#/store/collection";
import { artistOf } from "#/store/collectionView";
import { AlbumArtwork } from "../shared/AlbumArtwork";
import { EmptyState, ErrorState, LoadingState } from "../shared/States";
import { ColoredVinyls } from "./ColoredVinyls";
import {
	CAT,
	CoverStack,
	DataTable,
	GenreBar,
	GrowthChart,
	RankedList,
	TableToggle,
	YearHistogram,
} from "./charts";
import { money, SpendingSection, spendingOf } from "./Spending";
import {
	dateLabel,
	FILTER_NAMES,
	type Filter,
	firstAdded,
	groupBy,
	growth,
	matches,
	monthLabel,
	pct,
	summarize,
	tally,
} from "./stats";

/*
 * Estatísticas da coleção. Tudo é clicável: anos, décadas, gêneros, estilos,
 * artistas, selos e formatos viram filtros (um por tipo), e a página inteira
 * passa a contar só aquele recorte — com a coleção inteira como referência
 * em cinza nos gráficos.
 */

export function StatisticsPage() {
	const { status, items, error } = useCollection();
	const [filters, setFilters] = useState<Filter[]>([]);
	useEffect(() => {
		loadCollection();
	}, []);

	/** Um filtro por tipo: clicar de novo tira; outro valor do mesmo tipo troca. */
	const toggle = (f: Filter) =>
		setFilters((cur) => {
			const same = cur.find((c) => c.kind === f.kind);
			const rest = cur.filter((c) => c.kind !== f.kind);
			return same?.value === f.value ? rest : [...rest, f];
		});
	const picked = (kind: Filter["kind"]) =>
		filters.find((f) => f.kind === kind)?.value;

	// a cor do vinil pode vir da personalização: mudou lá, recalcula aqui
	const artwork = useAllArtwork();
	// biome-ignore lint/correctness/useExhaustiveDependencies: artwork muda o filtro de cor
	const slice = useMemo(
		() => (filters.length ? items.filter((i) => matches(i, filters)) : items),
		[items, filters, artwork],
	);
	const filtered = filters.length > 0;

	// preço pago: vem da personalização (Sua cópia, no modal)
	// biome-ignore lint/correctness/useExhaustiveDependencies: spendingOf lê a personalização
	const spending = useMemo(
		() => ({ whole: spendingOf(items), slice: spendingOf(slice) }),
		[items, slice, artwork],
	);

	const data = useMemo(() => {
		const start = firstAdded(items);
		// cor de cada gênero pela posição na coleção inteira (estável)
		const genreColor = new Map(
			tally(items, "genre")
				.slice(0, CAT.length)
				.map(([g], k) => [g, CAT[k]]),
		);
		const byArtist = groupBy(slice, "artist");
		const byLabel = groupBy(slice, "label");
		const byMonth = new Map<string, CollectionItem[]>();
		for (const i of slice) {
			const d = new Date(i.date_added);
			const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
			byMonth.set(k, [...(byMonth.get(k) ?? []), i]);
		}
		return {
			whole: summarize(items),
			sum: summarize(slice),
			growthAll: growth(items, start),
			growthSlice: growth(slice, start),
			genreColor,
			genres: tally(slice, "genre"),
			styles: tally(slice, "style"),
			artists: tally(slice, "artist"),
			labels: tally(slice, "label"),
			formats: tally(slice, "format"),
			decades: tally(slice, "decade").sort((a, b) => a[0].localeCompare(b[0])),
			years: tally(slice, "year").sort((a, b) => a[0].localeCompare(b[0])),
			byArtist,
			byLabel,
			// largura das pilhas de capas: o maior grupo da lista (até 3)
			artistSlots: Math.max(1, ...[...byArtist.values()].map((l) => l.length)),
			labelSlots: Math.max(1, ...[...byLabel.values()].map((l) => l.length)),
			byMonth,
		};
	}, [items, slice]);

	if (status === "error" && items.length === 0)
		return (
			<ErrorState message={error ?? ""} onRetry={() => loadCollection(true)} />
		);
	if (status !== "ready" && items.length === 0)
		return <LoadingState label="Contando seus discos…" />;
	if (items.length === 0)
		return (
			<EmptyState title="Sem dados">
				Adicione discos à sua coleção no Discogs para ver estatísticas.
			</EmptyState>
		);

	const { whole, sum } = data;
	const span =
		whole.minYear && whole.maxYear ? whole.maxYear - whole.minYear + 1 : 0;

	return (
		<div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-4 md:px-6">
			{/* ── cabeçalho ── */}
			<header className="fade-up flex flex-wrap items-end justify-between gap-6 pb-6">
				<div className="min-w-0">
					<p className="t-caption">Sua coleção em números</p>
					<h1 className="mt-2 text-[clamp(2.75rem,7vw,5rem)] font-bold leading-[0.95] tracking-[-0.04em]">
						{filtered ? sum.records : whole.records}
						<span className="text-fg-3">
							{" "}
							{(filtered ? sum.records : whole.records) === 1
								? "disco"
								: "discos"}
						</span>
					</h1>
					<p className="t-meta mt-3 max-w-xl leading-relaxed">
						{filtered ? (
							<>
								{pct(sum.records, whole.records)} da coleção · {sum.artists}{" "}
								artistas · {sum.labels} selos
								{sum.minYear && ` · de ${sum.minYear} a ${sum.maxYear}`}
							</>
						) : (
							<>
								{whole.artists} artistas, {whole.labels} selos e {span} anos de
								música — de {whole.minYear} a {whole.maxYear}.
							</>
						)}
					</p>
				</div>
				<button
					type="button"
					onClick={() => loadCollection(true)}
					disabled={status === "loading"}
					className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-1.5 text-[0.8125rem] text-fg-2 transition-colors hover:bg-hover hover:text-fg disabled:opacity-60"
				>
					<RefreshCw
						className={`h-3.5 w-3.5 ${status === "loading" ? "animate-spin" : ""}`}
					/>
					{status === "loading" ? "Atualizando…" : "Atualizar do Discogs"}
				</button>
			</header>

			{/* ── filtros: uma fileira, acima de tudo que eles recortam ── */}
			<div className="sticky top-14 z-20 -mx-4 mb-6 border-y border-line/70 bg-bg/85 px-4 py-2.5 backdrop-blur-md md:-mx-6 md:px-6">
				<div className="flex min-h-8 flex-wrap items-center gap-2">
					<ListFilter className="h-4 w-4 shrink-0 text-fg-3" />
					{filtered ? (
						<>
							{filters.map((f) => (
								<button
									key={f.kind}
									type="button"
									onClick={() => toggle(f)}
									className="fade-up inline-flex items-center gap-1.5 rounded-full bg-elevated py-1 pl-3 pr-2 text-[0.8125rem] hover:bg-hover"
									title="Tirar filtro"
								>
									<span className="text-fg-3">{FILTER_NAMES[f.kind]}</span>
									<span className="font-bold">{f.value}</span>
									<X className="h-3.5 w-3.5 text-fg-3" />
								</button>
							))}
							<button
								type="button"
								onClick={() => setFilters([])}
								className="t-meta ml-1 text-[0.75rem] underline-offset-2 hover:text-fg hover:underline"
							>
								Limpar
							</button>
							<span className="t-meta ml-auto text-[0.75rem] tabular-nums">
								{sum.records} de {whole.records}
							</span>
						</>
					) : (
						<span className="t-meta min-w-0 flex-1 text-[0.75rem]">
							Clique num ano, gênero, artista, selo ou formato para filtrar a
							página inteira.
						</span>
					)}
				</div>
			</div>

			{/* ── números ── */}
			<dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
				<Tile
					label="Discos"
					value={sum.records}
					note={filtered ? `de ${whole.records}` : "na coleção"}
				/>
				<Tile label="Mídias físicas" value={sum.discs} note="um 2×LP conta 2" />
				<Tile label="Artistas" value={sum.artists} note="diferentes" />
				<Tile label="Selos" value={sum.labels} note="diferentes" />
				<Tile
					label="Idade média"
					value={sum.meanAge ?? "—"}
					note="anos desde o lançamento"
				/>
			</dl>

			<div className="mt-6 grid gap-4 lg:grid-cols-12">
				{/* ── linha do tempo ── */}
				<Card
					className="lg:col-span-12"
					title="Linha do tempo"
					subtitle="Discos por ano de lançamento"
					table={
						<DataTable
							head={["Ano", "Discos"]}
							rows={data.years.map(([y, n]) => [y, n])}
						/>
					}
				>
					<YearHistogram
						all={items}
						slice={slice}
						filtered={filtered}
						pickedYear={picked("year")}
						onPick={(value) => toggle({ kind: "year", value })}
					/>
					<div className="mt-4 flex flex-wrap gap-1.5">
						{data.decades.map(([d, n]) => {
							const on = picked("decade") === d;
							return (
								<button
									key={d}
									type="button"
									aria-pressed={on}
									onClick={() => toggle({ kind: "decade", value: d })}
									className={`inline-flex items-baseline gap-2 rounded-full border px-3 py-1 text-[0.8125rem] transition-colors ${
										on
											? "border-gold bg-gold/10 text-fg"
											: "border-line text-fg-2 hover:bg-hover hover:text-fg"
									}`}
								>
									{d}
									<span className="text-[0.75rem] tabular-nums text-fg-3">
										{n}
									</span>
								</button>
							);
						})}
					</div>
				</Card>

				{/* ── crescimento + gêneros (alturas parecidas, lado a lado) ── */}
				<Card
					className="lg:col-span-8"
					title="Como a coleção cresceu"
					subtitle={
						whole.firstIn
							? `Desde ${dateLabel(whole.firstIn.date_added)}`
							: undefined
					}
					table={
						<DataTable
							head={["Período", "Novos", "Total"]}
							rows={data.growthSlice
								.filter((p) => p.added)
								.reverse()
								.map((p) => [p.label, p.added, p.total])}
						/>
					}
				>
					{filtered && (
						<div className="mb-3 flex gap-4 text-[0.75rem] text-fg-2">
							<span className="inline-flex items-center gap-1.5">
								<span className="h-0.5 w-4 rounded-full bg-accent" /> Recorte
							</span>
							<span className="inline-flex items-center gap-1.5">
								<span className="h-0.5 w-4 rounded-full bg-fg-3" /> Coleção
								inteira
							</span>
						</div>
					)}
					<GrowthChart
						all={data.growthAll}
						slice={data.growthSlice}
						filtered={filtered}
					/>
				</Card>

				<Card
					className="lg:col-span-4"
					title="Gêneros"
					subtitle={`${data.genres.length} no recorte`}
				>
					<GenreBar
						rows={data.genres}
						colorOf={(g) => data.genreColor.get(g)}
						total={sum.records}
						picked={picked("genre")}
						onPick={(value) => toggle({ kind: "genre", value })}
					/>
				</Card>

				{/* ── chegadas: uma faixa inteira, sem rolagem lateral ── */}
				<Card
					className="lg:col-span-12"
					title="Chegaram por último"
					subtitle="Os discos adicionados mais recentemente"
				>
					<div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-3">
						{sum.recent.map((i) => (
							<a
								key={i.instance_id}
								href={`https://www.discogs.com/release/${i.basic_information.id}`}
								target="_blank"
								rel="noreferrer"
								className="group min-w-0"
								title={`${artistOf(i)} — ${i.basic_information.title}`}
							>
								<AlbumArtwork
									src={i.basic_information.thumb}
									alt=""
									className="aspect-square w-full rounded-md shadow-e1 transition-transform group-hover:-translate-y-0.5"
								/>
								<span className="mt-1.5 block truncate text-[0.6875rem] text-fg-2">
									{i.basic_information.title}
								</span>
								<span className="block truncate text-[0.625rem] text-fg-3">
									{new Date(i.date_added).toLocaleDateString("pt-BR", {
										day: "numeric",
										month: "short",
									})}
								</span>
							</a>
						))}
					</div>
				</Card>

				{/* ── rankings: três colunas iguais ── */}
				<Card
					className="lg:col-span-4"
					title="Estilos"
					subtitle={`${data.styles.length} estilos`}
				>
					<RankedList
						rows={data.styles}
						kind="style"
						filters={filters}
						onPick={toggle}
					/>
				</Card>
				<Card
					className="lg:col-span-4"
					title="Artistas"
					subtitle={`${data.artists.length} artistas`}
				>
					<RankedList
						rows={data.artists}
						kind="artist"
						filters={filters}
						onPick={toggle}
						lead={(name) => (
							<CoverStack
								items={data.byArtist.get(name) ?? []}
								slots={data.artistSlots}
							/>
						)}
					/>
				</Card>
				<Card
					className="lg:col-span-4"
					title="Selos"
					subtitle={`${data.labels.length} selos`}
				>
					<RankedList
						rows={data.labels}
						kind="label"
						filters={filters}
						onPick={toggle}
						lead={(name) => (
							<CoverStack
								items={data.byLabel.get(name) ?? []}
								slots={data.labelSlots}
							/>
						)}
					/>
				</Card>

				{/* ── formatos ── */}
				<Card
					className="lg:col-span-12"
					title="Formatos e edições"
					subtitle="Como o Discogs descreve cada prensagem"
				>
					<div className="flex flex-wrap gap-2">
						{data.formats.slice(0, 24).map(([f, n]) => {
							const on = picked("format") === f;
							return (
								<button
									key={f}
									type="button"
									aria-pressed={on}
									onClick={() => toggle({ kind: "format", value: f })}
									className={`group inline-flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
										on ? "border-gold bg-gold/10" : "border-line hover:bg-hover"
									}`}
								>
									<span className="text-[0.8125rem]">{f}</span>
									<span className="text-[0.75rem] tabular-nums text-fg-3">
										{n} · {pct(n, sum.records)}
									</span>
									{on && <Check className="h-3.5 w-3.5 text-gold" />}
								</button>
							);
						})}
					</div>
				</Card>

				{/* ── discos coloridos ── */}
				<Card
					className="lg:col-span-12"
					title="Discos coloridos"
					subtitle="Pela descrição do Discogs ou pela cor que você deu no app"
				>
					<ColoredVinyls
						items={slice}
						picked={picked("color")}
						onPick={(value) => toggle({ kind: "color", value })}
					/>
				</Card>

				{/* ── quanto custou ── */}
				<Card
					className="lg:col-span-12"
					title="Quanto você investiu"
					subtitle="Pelo preço pago que você anota em cada disco"
					table={
						spending.slice.priced.length ? (
							<DataTable
								head={["Ano de compra", "Discos", "Gasto"]}
								rows={spending.slice.years
									.filter((y) => y.items.length)
									.reverse()
									.map((y) => [y.year, y.items.length, money.format(y.total)])}
							/>
						) : undefined
					}
				>
					<SpendingSection
						data={spending.slice}
						whole={spending.whole}
						records={sum.records}
						filtered={filtered}
					/>
				</Card>

				{/* ── destaques ── */}
				<section className="min-w-0 lg:col-span-12">
					<h2 className="t-caption mb-3 mt-4">Destaques</h2>
					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{sum.oldest && (
							<Fact
								kicker="O mais antigo"
								item={sum.oldest}
								meta={`Lançado em ${sum.oldest.basic_information.year}`}
							/>
						)}
						{sum.newest && sum.newest !== sum.oldest && (
							<Fact
								kicker="O mais novo"
								item={sum.newest}
								meta={`Lançado em ${sum.newest.basic_information.year}`}
							/>
						)}
						{sum.firstIn && (
							<Fact
								kicker="O primeiro a chegar"
								item={sum.firstIn}
								meta={`Adicionado em ${dateLabel(sum.firstIn.date_added)}`}
							/>
						)}
						{sum.lastIn && sum.lastIn !== sum.firstIn && (
							<Fact
								kicker="O último a chegar"
								item={sum.lastIn}
								meta={`Adicionado em ${dateLabel(sum.lastIn.date_added)}`}
							/>
						)}
						{sum.busiest && (
							<div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4">
								<div className="min-w-0 flex-1">
									<p className="t-caption">Mês mais animado</p>
									<p className="mt-1 text-[1.75rem] font-bold leading-none">
										{sum.busiest.count}
										<span className="text-[0.875rem] font-normal text-fg-2">
											{" "}
											discos
										</span>
									</p>
									<p className="t-meta mt-1">{monthLabel(sum.busiest.key)}</p>
								</div>
								<CoverStack items={data.byMonth.get(sum.busiest.key) ?? []} />
							</div>
						)}
						{data.artists[0] && (
							<button
								type="button"
								onClick={() =>
									toggle({ kind: "artist", value: data.artists[0][0] })
								}
								className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:bg-hover/40"
							>
								<div className="min-w-0 flex-1">
									<p className="t-caption">Artista favorito</p>
									<p className="mt-1 truncate text-[1.125rem] font-bold">
										{data.artists[0][0]}
									</p>
									<p className="t-meta mt-0.5">
										{data.artists[0][1]} discos ·{" "}
										{pct(data.artists[0][1], sum.records)}{" "}
										{filtered ? "do recorte" : "da coleção"}
									</p>
								</div>
								<CoverStack
									items={data.byArtist.get(data.artists[0][0]) ?? []}
								/>
							</button>
						)}
					</div>
				</section>

				{/* ── avaliações (só se houver) ── */}
				{sum.rated.length > 0 && (
					<Card
						className="lg:col-span-12"
						title="Suas avaliações"
						subtitle={`${sum.rated.length} de ${sum.records} discos avaliados`}
					>
						<Ratings items={sum.rated} />
					</Card>
				)}

				{/* ── parede de capas ── */}
				<Card
					className="lg:col-span-12"
					title="Parede de capas"
					subtitle="Do lançamento mais antigo ao mais novo"
				>
					<Wall items={slice} />
				</Card>
			</div>
		</div>
	);
}

/* ───────────────────────── peças ───────────────────────── */

function Card({
	title,
	subtitle,
	className = "",
	table,
	children,
}: {
	title: string;
	subtitle?: string;
	className?: string;
	/** Versão em tabela dos valores do gráfico. */
	table?: ReactNode;
	children: ReactNode;
}) {
	const [asTable, setAsTable] = useState(false);
	return (
		<section
			className={`fade-up min-w-0 rounded-2xl border border-line bg-surface p-5 md:p-6 ${className}`}
		>
			<div className="mb-5 flex items-start justify-between gap-3">
				<div className="min-w-0">
					<h2 className="text-[0.9375rem] font-bold">{title}</h2>
					{subtitle && (
						<p className="t-meta mt-0.5 text-[0.75rem]">{subtitle}</p>
					)}
				</div>
				{table && (
					<TableToggle on={asTable} onToggle={() => setAsTable((v) => !v)} />
				)}
			</div>
			{asTable ? table : children}
		</section>
	);
}

/** Número de destaque: figuras proporcionais (sem tabular-nums), legenda curta. */
function Tile({
	label,
	value,
	note,
}: {
	label: string;
	value: ReactNode;
	note?: string;
}) {
	return (
		<div className="fade-up rounded-2xl border border-line bg-surface px-4 py-4">
			<dt className="t-caption">{label}</dt>
			<dd className="mt-2 text-[2rem] font-bold leading-none tracking-[-0.03em]">
				{value}
			</dd>
			{note && <p className="mt-1.5 text-[0.6875rem] text-fg-3">{note}</p>}
		</div>
	);
}

function Fact({
	kicker,
	item,
	meta,
}: {
	kicker: string;
	item: CollectionItem;
	meta: string;
}) {
	const b = item.basic_information;
	return (
		<a
			href={`https://www.discogs.com/release/${b.id}`}
			target="_blank"
			rel="noreferrer"
			className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 pr-4 transition-colors hover:bg-hover/40"
		>
			<AlbumArtwork
				src={b.cover_image || b.thumb}
				alt=""
				className="h-[72px] w-[72px] shrink-0 rounded-lg shadow-e2"
			/>
			<div className="min-w-0 flex-1">
				<p className="t-caption">{kicker}</p>
				<p className="mt-1 truncate text-[0.875rem] font-bold">{b.title}</p>
				<p className="truncate text-[0.75rem] text-fg-2">{artistOf(item)}</p>
				<p className="mt-0.5 text-[0.6875rem] text-fg-3">{meta}</p>
			</div>
			<ArrowUpRight className="h-4 w-4 shrink-0 text-fg-3 opacity-0 transition-opacity group-hover:opacity-100" />
		</a>
	);
}

function Ratings({ items }: { items: CollectionItem[] }) {
	const counts = [5, 4, 3, 2, 1].map(
		(s) => [s, items.filter((i) => i.rating === s).length] as const,
	);
	const max = Math.max(1, ...counts.map(([, n]) => n));
	const mean =
		items.reduce((a, i) => a + (i.rating ?? 0), 0) / Math.max(1, items.length);
	return (
		<div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
			<div>
				<p className="text-[2.5rem] font-bold leading-none">
					{mean.toFixed(1).replace(".", ",")}
				</p>
				<p className="t-meta mt-1 text-[0.75rem]">média de 5</p>
			</div>
			<ul className="space-y-1.5">
				{counts.map(([s, n]) => (
					<li
						key={s}
						className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 text-[0.8125rem]"
					>
						<span
							className="flex text-gold"
							role="img"
							aria-label={`${s} estrelas`}
						>
							{Array.from({ length: s }, (_, k) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: estrelas fixas
								<Star key={k} className="h-3.5 w-3.5 fill-current" />
							))}
						</span>
						<span className="h-1.5 rounded-full bg-elevated">
							<span
								className="block h-full rounded-full bg-accent"
								style={{ width: `${(n / max) * 100}%` }}
							/>
						</span>
						<span className="text-right tabular-nums text-fg-2">{n}</span>
					</li>
				))}
			</ul>
		</div>
	);
}

const WALL_STEP = 60;

/** Mosaico das capas, por ano de lançamento, com a década marcada. */
function Wall({ items }: { items: CollectionItem[] }) {
	const [shown, setShown] = useState(WALL_STEP);
	const sorted = useMemo(
		() =>
			[...items].sort(
				(a, b) =>
					(a.basic_information.year || 9999) -
						(b.basic_information.year || 9999) ||
					a.basic_information.title.localeCompare(b.basic_information.title),
			),
		[items],
	);
	const list = sorted.slice(0, shown);
	let lastDecade = "";
	return (
		<div>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2">
				{list.map((i) => {
					const b = i.basic_information;
					const decade = b.year ? `${Math.floor(b.year / 10) * 10}s` : "s/ ano";
					const mark = decade !== lastDecade;
					lastDecade = decade;
					return (
						<a
							key={i.instance_id}
							href={`https://www.discogs.com/release/${b.id}`}
							target="_blank"
							rel="noreferrer"
							title={`${artistOf(i)} — ${b.title}${b.year ? ` (${b.year})` : ""}`}
							className="group relative block aspect-square overflow-hidden rounded-md bg-elevated"
						>
							<AlbumArtwork
								src={b.thumb}
								alt={`${artistOf(i)} — ${b.title}`}
								className="h-full w-full transition-transform duration-300 group-hover:scale-105"
							/>
							{mark && (
								<span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[0.625rem] font-bold text-white">
									{decade}
								</span>
							)}
							<span className="absolute inset-x-0 bottom-0 translate-y-full bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1 pt-4 text-[0.625rem] leading-tight text-white transition-transform group-hover:translate-y-0">
								<span className="line-clamp-2">{b.title}</span>
							</span>
						</a>
					);
				})}
			</div>
			{sorted.length > shown && (
				<button
					type="button"
					onClick={() => setShown((n) => n + WALL_STEP * 2)}
					className="mx-auto mt-5 block rounded-full border border-line px-4 py-1.5 text-[0.8125rem] text-fg-2 hover:bg-hover hover:text-fg"
				>
					Mostrar mais ({sorted.length - shown} restantes)
				</button>
			)}
		</div>
	);
}
