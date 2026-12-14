import { Check, Table2 } from "lucide-react";
import {
	type ReactNode,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { CollectionItem } from "#/services/discogs";
import {
	type Filter,
	type FilterKind,
	type GrowthPoint,
	groupBy,
	pct,
	type Row,
} from "./stats";

/*
 * Gráficos da página de estatísticas, em SVG/HTML puro.
 * Regras: uma cor por série (a terracota do app), a coleção inteira como
 * "fantasma" cinza atrás do recorte filtrado, grade em fio fino, rótulos
 * seletivos e tooltip ao passar o mouse. Todo valor também aparece numa
 * tabela (botão "Tabela") — o tooltip nunca é o único jeito de ler.
 */

const SERIES = "var(--accent-primary)";
const PICKED = "var(--accent-tertiary)";
const GHOST = "var(--surface-hover)";
const GRID = "var(--border)";

/** Largura do elemento, acompanhando o redimensionamento. */
function useWidth<T extends HTMLElement>() {
	const ref = useRef<T>(null);
	const [w, setW] = useState(0);
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
		ro.observe(el);
		setW(el.clientWidth);
		return () => ro.disconnect();
	}, []);
	return [ref, w] as const;
}

/** Retângulo com só o topo arredondado (a base fica presa na linha zero). */
function roundTop(x: number, y: number, w: number, h: number, r: number) {
	const k = Math.min(r, w / 2, h);
	return `M${x},${y + h}V${y + k}Q${x},${y} ${x + k},${y}H${x + w - k}Q${x + w},${y} ${x + w},${y + k}V${y + h}Z`;
}

/** Marcas "redondas" da grade: 3 linhas em valores inteiros bonitos. */
function ticks(max: number) {
	if (max <= 3) return Array.from({ length: max }, (_, i) => i + 1);
	const raw = max / 3;
	const mag = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
	const s = Math.max(1, Math.round(step ?? raw));
	const out: number[] = [];
	for (let v = s; v <= max; v += s) out.push(v);
	return out;
}

export function Tip({
	x,
	width,
	children,
}: {
	x: number;
	width: number;
	children: ReactNode;
}) {
	const half = 92;
	const left = Math.min(Math.max(x, half), Math.max(half, width - half));
	return (
		<div
			aria-hidden // os valores estão também na tabela
			className="pointer-events-none absolute top-0 z-10 w-max max-w-[184px] -translate-x-1/2 rounded-lg border border-line bg-elevated px-3 py-2 text-[0.75rem] shadow-e3"
			style={{ left }}
		>
			{children}
		</div>
	);
}

export const Thumbs = ({
	items,
	max = 5,
}: {
	items: CollectionItem[];
	max?: number;
}) =>
	items.length ? (
		<div className="mt-2 flex gap-1">
			{items.slice(0, max).map((i) => (
				<img
					key={i.instance_id}
					src={i.basic_information.thumb}
					alt=""
					className="h-7 w-7 rounded-[3px] bg-bg object-cover"
				/>
			))}
			{items.length > max && (
				<span className="grid h-7 place-items-center px-1 text-fg-3">
					+{items.length - max}
				</span>
			)}
		</div>
	) : null;

/** Alterna gráfico ↔ tabela (a tabela é a versão acessível dos valores). */
export function TableToggle({
	on,
	onToggle,
}: {
	on: boolean;
	onToggle: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={on}
			onClick={onToggle}
			className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.75rem] transition-colors ${
				on ? "bg-elevated text-fg" : "text-fg-3 hover:text-fg"
			}`}
		>
			<Table2 className="h-3.5 w-3.5" /> Tabela
		</button>
	);
}

export function DataTable({
	head,
	rows,
}: {
	head: [string, string, ...string[]];
	rows: Array<Array<string | number>>;
}) {
	return (
		<div className="thin-scroll max-h-72 overflow-y-auto">
			<table className="w-full text-[0.8125rem]">
				<thead className="sticky top-0 bg-surface">
					<tr className="t-caption text-left">
						{head.map((h, i) => (
							<th
								key={h}
								className={`pb-2 font-normal ${i ? "text-right" : ""}`}
							>
								{h}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.map((r) => (
						<tr key={String(r[0])} className="border-t border-line/60">
							{r.map((c, i) => (
								<td
									// biome-ignore lint/suspicious/noArrayIndexKey: colunas fixas
									key={i}
									className={`py-1.5 ${i ? "text-right tabular-nums text-fg-2" : ""}`}
								>
									{c}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

/* ───────────────────────── Linha do tempo (anos) ───────────────────────── */

const PLOT_H = 168;
const AXIS_H = 24;

/**
 * Discos por ano de lançamento. Eixo fixo (do disco mais antigo ao mais
 * novo da coleção inteira); a coleção inteira aparece em cinza e o recorte
 * por cima, na cor. Clicar numa coluna filtra aquele ano.
 */
export function YearHistogram({
	all,
	slice,
	filtered,
	pickedYear,
	onPick,
}: {
	all: CollectionItem[];
	slice: CollectionItem[];
	filtered: boolean;
	pickedYear?: string;
	onPick: (year: string) => void;
}) {
	const [ref, W] = useWidth<HTMLDivElement>();
	const [hover, setHover] = useState<number | null>(null);

	const { years, total, part, byYear } = useMemo(() => {
		const total = new Map<number, number>();
		for (const i of all) {
			const y = i.basic_information.year;
			if (y) total.set(y, (total.get(y) ?? 0) + 1);
		}
		const ys = [...total.keys()];
		const min = Math.min(...ys);
		const max = Math.max(...ys);
		const years = ys.length
			? Array.from({ length: max - min + 1 }, (_, k) => min + k)
			: [];
		const byYear = groupBy(slice, "year");
		const part = new Map(
			[...byYear.entries()].map(([y, list]) => [Number(y), list.length]),
		);
		return { years, total, part, byYear };
	}, [all, slice]);

	if (!years.length)
		return <p className="t-meta">Nenhum disco com ano de lançamento.</p>;

	const top = Math.max(...total.values());
	const band = W / years.length;
	const gap = band >= 5 ? 2 : band >= 3 ? 1 : 0;
	const barW = Math.max(1, band - gap);
	const y = (v: number) => PLOT_H - (v / top) * (PLOT_H - 8);
	const every = band * 10 >= 38 ? 10 : 20;
	const h = hover === null ? null : years[hover];

	return (
		<div
			ref={ref}
			className="relative cursor-pointer rounded-sm"
			// percorrer os anos com as setas, como um slider; Enter filtra
			role="slider"
			aria-label="Discos por ano de lançamento"
			aria-valuemin={years[0]}
			aria-valuemax={years[years.length - 1]}
			aria-valuenow={h ?? years[years.length - 1]}
			aria-valuetext={
				h === null ? undefined : `${h}: ${part.get(h) ?? 0} discos`
			}
			tabIndex={0}
			onFocus={() => setHover((k) => k ?? years.length - 1)}
			onBlur={() => setHover(null)}
			onKeyDown={(e) => {
				const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
				if (step) {
					e.preventDefault();
					setHover((k) => {
						let n = (k ?? years.length - 1) + step;
						// pula anos vazios do recorte
						while (n > 0 && n < years.length - 1 && !part.get(years[n]))
							n += step;
						return Math.max(0, Math.min(years.length - 1, n));
					});
				} else if ((e.key === "Enter" || e.key === " ") && h !== null) {
					e.preventDefault();
					if ((part.get(h) ?? 0) > 0) onPick(String(h));
				}
			}}
			onMouseMove={(e) => {
				const r = e.currentTarget.getBoundingClientRect();
				const k = Math.floor((e.clientX - r.left) / band);
				setHover(k >= 0 && k < years.length ? k : null);
			}}
			onMouseLeave={() => setHover(null)}
			onClick={() => {
				if (h !== null && (part.get(h) ?? 0) > 0) onPick(String(h));
			}}
		>
			{W > 0 && (
				<svg
					width={W}
					height={PLOT_H + AXIS_H}
					aria-hidden="true"
					className="block"
				>
					{ticks(top).map((v) => (
						<g key={v}>
							<line
								x1={0}
								x2={W}
								y1={y(v)}
								y2={y(v)}
								stroke={GRID}
								strokeWidth={1}
							/>
							<text
								x={0}
								y={y(v) - 4}
								className="fill-[var(--text-muted)] text-[10px]"
							>
								{v}
							</text>
						</g>
					))}
					{years.map((yr, k) => {
						const x = k * band + gap / 2;
						const t = total.get(yr) ?? 0;
						const p = part.get(yr) ?? 0;
						const picked = pickedYear === String(yr);
						const dim = hover !== null && hover !== k;
						return (
							<g key={yr} opacity={dim ? 0.55 : 1}>
								{filtered && t > 0 && (
									<path
										d={roundTop(x, y(t), barW, PLOT_H - y(t), 4)}
										fill={GHOST}
									/>
								)}
								{p > 0 && (
									<path
										d={roundTop(x, y(p), barW, PLOT_H - y(p), 4)}
										fill={picked ? PICKED : SERIES}
									/>
								)}
							</g>
						);
					})}
					<line
						x1={0}
						x2={W}
						y1={PLOT_H + 0.5}
						y2={PLOT_H + 0.5}
						stroke={GRID}
					/>
					{years.map((yr, k) =>
						yr % every === 0 ? (
							<text
								key={yr}
								x={k * band + band / 2}
								y={PLOT_H + 16}
								textAnchor="middle"
								className="fill-[var(--text-muted)] text-[10px]"
							>
								{yr}
							</text>
						) : null,
					)}
				</svg>
			)}
			{h !== null && (
				<Tip x={(hover ?? 0) * band + band / 2} width={W}>
					<p className="font-bold">{h}</p>
					<p className="text-fg-2">
						{part.get(h) ?? 0} {(part.get(h) ?? 0) === 1 ? "disco" : "discos"}
						{filtered && ` de ${total.get(h) ?? 0}`}
					</p>
					<Thumbs items={byYear.get(String(h)) ?? []} />
				</Tip>
			)}
		</div>
	);
}

/* ───────────────────────── Crescimento (meses) ───────────────────────── */

/**
 * A coleção ao longo do tempo: total acumulado, mês a mês, desde o primeiro
 * disco adicionado. Com filtro, o recorte na cor e a coleção inteira em
 * cinza (as duas com rótulo na legenda).
 */
export function GrowthChart({
	all,
	slice,
	filtered,
}: {
	all: GrowthPoint[];
	slice: GrowthPoint[];
	filtered: boolean;
}) {
	const [ref, W] = useWidth<HTMLDivElement>();
	const [hover, setHover] = useState<number | null>(null);
	if (all.length < 2)
		return <p className="t-meta">Nenhum disco com data de entrada.</p>;

	const top = Math.max(1, all[all.length - 1].total);
	const n = all.length;
	const x = (k: number) => (k / (n - 1)) * (W - 2) + 1;
	const y = (v: number) => PLOT_H - (v / top) * (PLOT_H - 10);
	const line = (pts: GrowthPoint[]) =>
		pts.map((p, k) => `${k ? "L" : "M"}${x(k)},${y(p.total)}`).join("");
	const main = filtered ? slice : all;
	const area = `${line(main)}L${x(n - 1)},${PLOT_H}L${x(0)},${PLOT_H}Z`;
	const unit = all[0].key.length > 7 ? "dia" : "mês";
	// rótulos do eixo: passo fixo (intervalos iguais), contado a partir do
	// período mais recente, quantos couberem (~1 a cada 80 px)
	const fit = Math.max(2, Math.floor(W / 80));
	const step = Math.max(1, Math.ceil((n - 1) / (fit - 1)));
	const marks: number[] = [];
	for (let k = n - 1; k >= 0; k -= step) marks.push(k);
	const p = hover === null ? null : main[hover];
	const whole = hover === null ? null : all[hover];

	return (
		<div ref={ref} className="relative">
			{W > 0 && (
				<svg
					width={W}
					height={PLOT_H + AXIS_H}
					role="img"
					aria-label="Total de discos na coleção ao longo do tempo"
					className="block"
					onMouseMove={(e) => {
						const r = e.currentTarget.getBoundingClientRect();
						const k = Math.round(((e.clientX - r.left) / W) * (n - 1));
						setHover(Math.max(0, Math.min(n - 1, k)));
					}}
					onMouseLeave={() => setHover(null)}
				>
					<defs>
						<linearGradient id="growth-fill" x1="0" x2="0" y1="0" y2="1">
							<stop offset="0" stopColor={SERIES} stopOpacity={0.28} />
							<stop offset="1" stopColor={SERIES} stopOpacity={0.02} />
						</linearGradient>
					</defs>
					{ticks(top).map((v) => (
						<g key={v}>
							<line x1={0} x2={W} y1={y(v)} y2={y(v)} stroke={GRID} />
							<text
								x={0}
								y={y(v) - 4}
								className="fill-[var(--text-muted)] text-[10px]"
							>
								{v}
							</text>
						</g>
					))}
					<path d={area} fill="url(#growth-fill)" />
					{filtered && (
						<path
							d={line(all)}
							fill="none"
							stroke="var(--text-muted)"
							strokeWidth={1.5}
							strokeLinejoin="round"
						/>
					)}
					<path
						d={line(main)}
						fill="none"
						stroke={SERIES}
						strokeWidth={2}
						strokeLinejoin="round"
					/>
					<line
						x1={0}
						x2={W}
						y1={PLOT_H + 0.5}
						y2={PLOT_H + 0.5}
						stroke={GRID}
					/>
					{marks.map((k) => (
						<text
							key={all[k].key}
							x={x(k)}
							y={PLOT_H + 16}
							textAnchor={k === 0 ? "start" : k === n - 1 ? "end" : "middle"}
							className="fill-[var(--text-muted)] text-[10px]"
						>
							{all[k].short}
						</text>
					))}
					{p && hover !== null && (
						<g>
							<line
								x1={x(hover)}
								x2={x(hover)}
								y1={0}
								y2={PLOT_H}
								stroke="var(--text-muted)"
								strokeWidth={1}
							/>
							<circle
								cx={x(hover)}
								cy={y(p.total)}
								r={4.5}
								fill={SERIES}
								stroke="var(--surface)"
								strokeWidth={2}
							/>
						</g>
					)}
				</svg>
			)}
			{p && whole && hover !== null && (
				<Tip x={x(hover)} width={W}>
					<p className="font-bold">{p.label}</p>
					<p className="text-fg-2">
						{p.total} {p.total === 1 ? "disco" : "discos"}
						{filtered && ` de ${whole.total}`}
					</p>
					<p className="text-fg-3">
						{p.added > 0 ? `+${p.added} no ${unit}` : `nenhum novo no ${unit}`}
					</p>
				</Tip>
			)}
		</div>
	);
}

/* ───────────────────────── Gêneros (barra segmentada) ───────────────────────── */

/** Cores fixas por gênero (ordem validada para daltonismo; ver styles.css). */
export const CAT = [1, 2, 3, 4, 5].map((k) => `var(--cat-${k})`);
const OTHER = "var(--cat-other)";

/**
 * Composição por gênero: até 5 gêneros + "Outros", numa barra única com
 * legenda (nome, quantidade, %). A cor segue o gênero — vem da posição dele
 * na coleção inteira, não no recorte — então filtrar não repinta nada.
 */
export function GenreBar({
	rows,
	colorOf,
	total,
	picked,
	onPick,
}: {
	rows: Row[];
	colorOf: (genre: string) => string | undefined;
	total: number;
	picked?: string;
	onPick: (genre: string) => void;
}) {
	const [hover, setHover] = useState<string | null>(null);
	const named = rows.filter(([g]) => colorOf(g));
	const rest = rows.filter(([g]) => !colorOf(g));
	const restCount = rest.reduce((a, [, n]) => a + n, 0);
	const parts: Array<{
		name: string;
		n: number;
		color: string;
		pick?: string;
	}> = [
		...named.map(([g, n]) => ({
			name: g,
			n,
			color: colorOf(g) ?? OTHER,
			pick: g,
		})),
		...(restCount
			? [{ name: `Outros (${rest.length})`, n: restCount, color: OTHER }]
			: []),
	];
	const sum = parts.reduce((a, p) => a + p.n, 0) || 1;

	return (
		<div>
			<div className="flex h-3.5 gap-[2px] overflow-hidden rounded-full">
				{parts.map((p) => (
					<button
						key={p.name}
						type="button"
						disabled={!p.pick}
						aria-label={`${p.name}: ${p.n}`}
						onClick={() => p.pick && onPick(p.pick)}
						onMouseEnter={() => setHover(p.name)}
						onMouseLeave={() => setHover(null)}
						className="h-full transition-opacity first:rounded-l-full last:rounded-r-full disabled:cursor-default"
						style={{
							width: `${(p.n / sum) * 100}%`,
							background: p.color,
							opacity: hover && hover !== p.name ? 0.45 : 1,
						}}
					/>
				))}
			</div>
			<ul className="mt-4 grid gap-x-5 gap-y-1 sm:grid-cols-2 lg:grid-cols-1">
				{parts.map((p) => (
					<li key={p.name}>
						<button
							type="button"
							disabled={!p.pick}
							onClick={() => p.pick && onPick(p.pick)}
							onMouseEnter={() => setHover(p.name)}
							onMouseLeave={() => setHover(null)}
							className={`flex w-full items-center gap-2.5 rounded-md px-1.5 py-1 text-left text-[0.8125rem] transition-colors enabled:hover:bg-hover/60 ${
								p.pick && picked === p.pick ? "bg-hover/60" : ""
							}`}
						>
							<span
								className="h-2.5 w-2.5 shrink-0 rounded-full"
								style={{ background: p.color }}
							/>
							<span className="min-w-0 flex-1 truncate">{p.name}</span>
							{p.pick && picked === p.pick && (
								<Check className="h-3.5 w-3.5 text-gold" />
							)}
							<span className="tabular-nums text-fg-2">{p.n}</span>
							<span className="w-9 text-right tabular-nums text-fg-3">
								{pct(p.n, total)}
							</span>
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}

/* ───────────────────────── Listas ranqueadas ───────────────────────── */

/**
 * Ranking com barra fina (uma cor só: o tamanho já é a barra). Clicar filtra;
 * "ver todos" abre o resto. `lead` desenha algo antes do nome (capinhas).
 */
export function RankedList({
	rows,
	kind,
	filters,
	onPick,
	limit = 8,
	lead,
}: {
	rows: Row[];
	kind: FilterKind;
	filters: Filter[];
	onPick: (f: Filter) => void;
	limit?: number;
	lead?: (name: string) => ReactNode;
}) {
	const [open, setOpen] = useState(false);
	if (!rows.length) return <p className="t-meta">Nada neste recorte.</p>;
	const shown = open ? rows.slice(0, 40) : rows.slice(0, limit);
	const max = rows[0][1];
	return (
		<div>
			<ul
				className={`space-y-0.5 ${open ? "thin-scroll -mr-2 max-h-[27rem] overflow-y-auto pr-2" : ""}`}
			>
				{shown.map(([name, n], k) => {
					const picked = filters.some(
						(f) => f.kind === kind && f.value === name,
					);
					return (
						<li key={name}>
							<button
								type="button"
								aria-pressed={picked}
								onClick={() => onPick({ kind, value: name })}
								className={`group grid w-full grid-cols-[1.25rem_auto_minmax(0,1fr)_2.5rem] items-center gap-x-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-hover/60 ${
									picked ? "bg-hover/60" : ""
								}`}
							>
								<span className="text-[0.6875rem] tabular-nums text-fg-3">
									{k + 1}
								</span>
								<span className="flex items-center">{lead?.(name)}</span>
								<span className="min-w-0">
									<span className="flex items-center gap-1.5 text-[0.8125rem]">
										<span className="truncate">{name}</span>
										{picked && (
											<Check className="h-3.5 w-3.5 shrink-0 text-gold" />
										)}
									</span>
									<span className="mt-1 block h-1 rounded-full bg-elevated">
										<span
											className="block h-full rounded-full transition-[width] duration-500"
											style={{
												width: `${(n / max) * 100}%`,
												background: picked ? PICKED : SERIES,
											}}
										/>
									</span>
								</span>
								<span className="text-right text-[0.8125rem] tabular-nums text-fg-2">
									{n}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
			{rows.length > limit && (
				<button
					type="button"
					onClick={() => setOpen((v) => !v)}
					className="t-meta mt-2 px-2 text-[0.75rem] hover:text-fg"
				>
					{open
						? "Mostrar menos"
						: `Ver todos (${Math.min(rows.length, 40)}${rows.length > 40 ? "+" : ""})`}
				</button>
			)}
		</div>
	);
}

/**
 * Até 3 capinhas sobrepostas (os discos daquele artista/selo). `slots` fixa
 * a largura — a mesma em toda a lista, para os nomes ficarem alinhados.
 */
export function CoverStack({
	items,
	slots = 3,
}: {
	items: CollectionItem[];
	slots?: number;
}) {
	return (
		<span
			className="flex -space-x-3"
			style={{ width: 32 + (Math.max(1, Math.min(3, slots)) - 1) * 20 }}
		>
			{items.slice(0, 3).map((i, k) => (
				<img
					key={i.instance_id}
					src={i.basic_information.thumb}
					alt=""
					loading="lazy"
					className="h-8 w-8 rounded-[3px] bg-elevated object-cover shadow-e1 ring-2 ring-surface"
					style={{ zIndex: 3 - k }}
				/>
			))}
		</span>
	);
}
