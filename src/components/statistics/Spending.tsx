import { ArrowUpRight, ReceiptText } from "lucide-react";
import { useState } from "react";
import type { CollectionItem } from "#/services/discogs";
import { getArtwork } from "#/store/artwork";
import { artistOf } from "#/store/collectionView";
import { AlbumArtwork } from "../shared/AlbumArtwork";
import { Thumbs, Tip } from "./charts";
import { pct } from "./stats";

/*
 * Quanto você investiu: o preço pago que você anotou em cada disco (Sua
 * cópia, no modal). Total, média, extremos, o gasto por ano de compra (pela
 * data em que o disco entrou na coleção) e os mais caros. Só conta quem tem
 * preço — e diz quantos são.
 */

export const money = new Intl.NumberFormat("pt-BR", {
	style: "currency",
	currency: "BRL",
});

/** Sem centavos: para o número grande e os rótulos das colunas. */
const reais = new Intl.NumberFormat("pt-BR", {
	style: "currency",
	currency: "BRL",
	maximumFractionDigits: 0,
});

export interface PricedItem {
	i: CollectionItem;
	price: number;
}

export interface YearSpend {
	year: number;
	total: number;
	items: PricedItem[];
}

export interface Spending {
	priced: PricedItem[];
	total: number;
	mean: number;
	median: number;
	/** Do ano da primeira à última compra com preço, sem buracos. */
	years: YearSpend[];
}

/** Os números do gasto (lê a personalização: preço por disco). */
export function spendingOf(items: CollectionItem[]): Spending {
	const priced = items
		.map((i) => ({ i, price: getArtwork(i.basic_information.id).price ?? 0 }))
		.filter((p) => p.price > 0)
		.sort((a, b) => b.price - a.price);
	const total = priced.reduce((s, p) => s + p.price, 0);
	const mid = priced.length >> 1;
	const median = !priced.length
		? 0
		: priced.length % 2
			? priced[mid].price
			: (priced[mid - 1].price + priced[mid].price) / 2;

	const byYear = new Map<number, PricedItem[]>();
	for (const p of priced) {
		const y = new Date(p.i.date_added).getFullYear();
		byYear.set(y, [...(byYear.get(y) ?? []), p]);
	}
	const ys = [...byYear.keys()];
	const years = ys.length
		? Array.from(
				{ length: Math.max(...ys) - Math.min(...ys) + 1 },
				(_, k) => Math.min(...ys) + k,
			).map((year) => {
				const list = byYear.get(year) ?? [];
				return {
					year,
					items: list,
					total: list.reduce((s, p) => s + p.price, 0),
				};
			})
		: [];

	return {
		priced,
		total,
		mean: priced.length ? total / priced.length : 0,
		median,
		years,
	};
}

export function SpendingSection({
	data,
	whole,
	records,
	filtered,
}: {
	data: Spending;
	/** A coleção inteira, para o "fantasma" do gráfico com filtro. */
	whole: Spending;
	records: number;
	filtered: boolean;
}) {
	const n = data.priced.length;

	if (!n)
		return (
			<div className="flex flex-col items-center gap-2 py-8 text-center">
				<ReceiptText className="h-6 w-6 text-fg-3" />
				<p className="text-[0.875rem]">
					{filtered
						? "Nenhum disco com preço neste recorte."
						: "Nenhum preço anotado ainda."}
				</p>
				<p className="t-meta max-w-md text-[0.75rem] leading-relaxed">
					Abra um disco e preencha "Preço pago" em Sua cópia. O Discogs não
					guarda quanto você pagou, então ele fica no app.
				</p>
			</div>
		);

	const cheapest = data.priced[n - 1];
	return (
		<div className="grid gap-6 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-8">
			{/* números */}
			<div>
				<p
					className="break-words text-[clamp(2rem,4.5vw,2.75rem)] font-bold leading-none tracking-[-0.03em]"
					title={money.format(data.total)}
				>
					{reais.format(data.total)}
				</p>
				<p className="t-meta mt-1.5 text-[0.75rem]">
					em {n} {n === 1 ? "disco" : "discos"} com preço · {pct(n, records)}{" "}
					{filtered ? "do recorte" : "da coleção"}
				</p>
				<dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-[0.8125rem]">
					<Figure label="Média por disco" value={money.format(data.mean)} />
					<Figure label="Mediana" value={money.format(data.median)} />
					<Figure
						label="Mais caro"
						value={money.format(data.priced[0].price)}
					/>
					<Figure label="Mais barato" value={money.format(cheapest.price)} />
				</dl>
			</div>

			<div className="min-w-0 space-y-6">
				<div>
					<h3 className="t-caption mb-3">Gasto por ano de compra</h3>
					<YearBars data={data} whole={whole} filtered={filtered} />
				</div>
				<div>
					<h3 className="t-caption mb-2">Os mais caros</h3>
					<ol className="divide-y divide-line/60">
						{data.priced.slice(0, 5).map((p, k) => (
							<li key={p.i.instance_id}>
								<a
									href={`https://www.discogs.com/release/${p.i.basic_information.id}`}
									target="_blank"
									rel="noreferrer"
									className="group flex items-center gap-3 py-2"
								>
									<span className="w-4 text-right text-[0.75rem] tabular-nums text-fg-3">
										{k + 1}
									</span>
									<AlbumArtwork
										src={p.i.basic_information.thumb}
										alt=""
										className="h-9 w-9 shrink-0 rounded-[4px] shadow-e1"
									/>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-[0.8125rem]">
											{p.i.basic_information.title}
										</span>
										<span className="block truncate text-[0.6875rem] text-fg-3">
											{artistOf(p.i)}
										</span>
									</span>
									<span className="text-[0.8125rem] tabular-nums">
										{money.format(p.price)}
									</span>
									<ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-fg-3 opacity-0 transition-opacity group-hover:opacity-100" />
								</a>
							</li>
						))}
					</ol>
				</div>
			</div>
		</div>
	);
}

function Figure({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<dt className="text-[0.6875rem] text-fg-3">{label}</dt>
			<dd className="mt-0.5 tabular-nums">{value}</dd>
		</div>
	);
}

const BARS_H = 128;

/** Uma coluna por ano; com filtro, a coleção inteira em cinza atrás. */
function YearBars({
	data,
	whole,
	filtered,
}: {
	data: Spending;
	whole: Spending;
	filtered: boolean;
}) {
	const [hover, setHover] = useState<number | null>(null);
	// eixo da coleção inteira: o recorte não muda a escala nem os anos
	const years = whole.years;
	const top = Math.max(...years.map((y) => y.total));
	const mine = new Map(data.years.map((y) => [y.year, y]));
	const h = hover === null ? null : years[hover];
	const hm = h ? mine.get(h.year) : undefined;
	// rótulo de ano: todos se couberem, senão um a cada 2 ou 5
	const every = years.length <= 12 ? 1 : years.length <= 24 ? 2 : 5;
	// poucas colunas: o valor em cima de cada uma (e espaço para ele)
	const labeled = years.length <= 8;
	const fit = labeled ? 82 : 100;

	return (
		<div
			className="relative"
			onMouseLeave={() => setHover(null)}
			onMouseMove={(e) => {
				const r = e.currentTarget.getBoundingClientRect();
				const k = Math.floor(((e.clientX - r.left) / r.width) * years.length);
				setHover(k >= 0 && k < years.length ? k : null);
			}}
			role="img"
			aria-label={`Gasto por ano: ${data.years
				.filter((y) => y.total)
				.map((y) => `${y.year}, ${money.format(y.total)}`)
				.join("; ")}`}
		>
			<div
				className="flex items-end gap-[2px] border-b border-line"
				style={{ height: BARS_H }}
			>
				{years.map((y, k) => {
					const part = mine.get(y.year)?.total ?? 0;
					return (
						<div
							key={y.year}
							className="relative flex h-full min-w-0 flex-1 items-end justify-center"
							style={{ opacity: hover !== null && hover !== k ? 0.55 : 1 }}
						>
							<div className="relative h-full w-full max-w-12">
								{filtered && y.total > 0 && (
									<span
										className="absolute inset-x-0 bottom-0 rounded-t-[4px] bg-hover"
										style={{ height: `${(y.total / top) * fit}%` }}
									/>
								)}
								{part > 0 && (
									<span
										className="absolute inset-x-0 bottom-0 rounded-t-[4px] bg-accent"
										style={{
											height: `max(2px, ${(part / top) * fit}%)`,
										}}
									/>
								)}
								{labeled && part > 0 && (
									<span
										className="absolute inset-x-0 text-center text-[10px] tabular-nums text-fg-2"
										style={{ bottom: `calc(${(part / top) * fit}% + 4px)` }}
									>
										{reais.format(part)}
									</span>
								)}
							</div>
						</div>
					);
				})}
			</div>
			<div className="mt-1.5 flex gap-[2px]">
				{years.map((y, k) => (
					<span
						key={y.year}
						className="min-w-0 flex-1 text-center text-[10px] text-fg-3"
					>
						{k % every === 0 || k === years.length - 1 ? y.year : ""}
					</span>
				))}
			</div>
			{h && (
				<div className="pointer-events-none absolute inset-x-0 top-0">
					<HoverTip
						index={hover ?? 0}
						count={years.length}
						year={h.year}
						total={hm?.total ?? 0}
						n={hm?.items.length ?? 0}
						of={filtered ? h.total : undefined}
						items={(hm?.items ?? []).map((p) => p.i)}
					/>
				</div>
			)}
		</div>
	);
}

/** O tooltip mede a largura do gráfico pelo próprio contêiner. */
function HoverTip({
	index,
	count,
	year,
	total,
	n,
	of,
	items,
}: {
	index: number;
	count: number;
	year: number;
	total: number;
	n: number;
	of?: number;
	items: CollectionItem[];
}) {
	const [w, setW] = useState(0);
	return (
		<div
			ref={(el) => {
				if (el && el.clientWidth !== w) setW(el.clientWidth);
			}}
			className="relative"
		>
			{w > 0 && (
				<Tip x={((index + 0.5) / count) * w} width={w}>
					<p className="font-bold">{year}</p>
					<p className="text-fg-2">
						{money.format(total)} · {n} {n === 1 ? "disco" : "discos"}
					</p>
					{of !== undefined && (
						<p className="text-fg-3">de {money.format(of)} na coleção</p>
					)}
					<Thumbs items={items} />
				</Tip>
			)}
		</div>
	);
}
