import { Check, FileText, Pipette, RotateCcw, X } from "lucide-react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { RGB } from "#/lib/color";
import type { DiscogsRelease } from "#/services/discogs";
import {
	type ArtSlot,
	type Artwork,
	BLACK_VINYL,
	resetArtwork,
	setArtwork,
	setLabelZoom,
	setVinyl,
	useArtwork,
	type VinylKind,
	type VinylStyle,
} from "#/store/artwork";
import { VinylDisc } from "../../turntable/VinylDisc";
import { type Basic, useCoverColor } from "./parts";

/*
 * Personalizar o disco: um painel que flutua sobre os detalhes (embaixo, no
 * celular) enquanto a capa 3D continua à vista e mostra cada mudança — ela
 * vira para o lado que está sendo ajustado, e o vinil sai da capa quando a
 * aba é o miolo ou o vinil.
 */

/** Valor da contracapa que pede o verso "impresso" em vez de uma foto. */
export const PRINTED = "printed";

/** O que se ajusta: uma das fotos, ou a cor do vinil. */
export type EditSlot = ArtSlot | "vinyl";

const TABS: Array<{ slot: EditSlot; name: string; hint: string }> = [
	{
		slot: "front",
		name: "Capa",
		hint: "A foto da frente, entre as imagens que o Discogs tem deste lançamento.",
	},
	{
		slot: "back",
		name: "Contracapa",
		hint: "Uma foto do verso — ou o verso impresso, com artista e faixas.",
	},
	{
		slot: "label",
		name: "Miolo",
		hint: "O selo no centro do vinil. Foto do disco inteiro? Aumente o zoom.",
	},
	{
		slot: "vinyl",
		name: "Vinil",
		hint: "Cor, estilo e transparência, como uma prensagem especial.",
	},
];

const isSet = (art: Artwork, slot: EditSlot) =>
	slot === "vinyl" ? !!art.vinyl : !!art[slot];

const hex = ([r, g, b]: RGB) =>
	`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/* ───────────────────────── Resumo (nos detalhes) ───────────────────────── */

/** Quatro miniaturas — capa, contracapa, miolo, vinil — que abrem o painel. */
export function AppearanceSummary({
	b,
	release,
	onSlot,
}: {
	b: Basic;
	release: DiscogsRelease | null;
	onSlot: (slot: EditSlot) => void;
}) {
	const art = useArtwork(b.id);
	const changed = Object.values(art).some((v) => v !== undefined);
	const cover = b.cover_image || b.thumb;
	const back =
		art.back === PRINTED
			? undefined
			: (art.back ?? release?.images?.find((i) => i.type === "secondary")?.uri);

	const preview = (slot: EditSlot) => {
		switch (slot) {
			case "front":
				return <Photo src={art.front ?? cover} />;
			case "back":
				return back ? <Photo src={back} /> : <PrintedThumb />;
			case "label":
				return (
					<div className="absolute inset-[12%] overflow-hidden rounded-full shadow-e2">
						<div
							className="h-full w-full"
							style={{
								background: `url("${(art.label ?? cover).replaceAll('"', "%22")}") center / ${art.label && art.labelZoom ? `${art.labelZoom * 100}%` : "cover"}`,
							}}
						/>
					</div>
				);
			case "vinyl":
				return (
					<div className="absolute inset-[8%]">
						<VinylDisc
							mini
							labelUrl={art.label ?? cover}
							labelZoom={art.label ? art.labelZoom : undefined}
							vinyl={art.vinyl}
							seed={b.id}
							spinning={false}
							rpm={33}
						/>
					</div>
				);
		}
	};

	return (
		<div>
			<div className="grid grid-cols-4 gap-2">
				{TABS.map((t) => (
					<button
						key={t.slot}
						type="button"
						onClick={() => onSlot(t.slot)}
						className="group rounded-xl p-1.5 text-left transition-colors hover:bg-hover"
					>
						<div className="relative aspect-square overflow-hidden rounded-lg bg-elevated ring-1 ring-line transition group-hover:ring-fg-3">
							{preview(t.slot)}
						</div>
						<p className="mt-1.5 flex items-center gap-1.5 px-0.5 text-[0.75rem] text-fg-2 group-hover:text-fg">
							{t.name}
							{isSet(art, t.slot) && (
								<span
									className="h-1.5 w-1.5 rounded-full bg-gold"
									title="Personalizado"
								/>
							)}
						</p>
					</button>
				))}
			</div>
			{changed && (
				<button
					type="button"
					onClick={() => resetArtwork(b.id)}
					className="t-meta mt-2 inline-flex items-center gap-1.5 px-1.5 hover:text-fg"
				>
					<RotateCcw className="h-3 w-3" /> Restaurar tudo
				</button>
			)}
		</div>
	);
}

function Photo({ src, round }: { src?: string; round?: boolean }) {
	if (!src) return null;
	return (
		<img
			src={src}
			alt=""
			loading="lazy"
			draggable={false}
			referrerPolicy="no-referrer"
			className={`absolute inset-0 h-full w-full object-cover ${round ? "rounded-full" : ""}`}
		/>
	);
}

/** O verso impresso, em miniatura: título e linhas de faixas. */
function PrintedThumb() {
	return (
		<div className="absolute inset-0 flex flex-col gap-[7%] bg-[#1d1b19] p-[14%]">
			<div className="h-[7%] w-1/2 rounded-full bg-white/50" />
			<div className="h-[10%] w-3/4 rounded-full bg-white/80" />
			<div className="mt-[6%] grid flex-1 grid-cols-2 content-start gap-x-[10%] gap-y-[9%]">
				{Array.from({ length: 8 }, (_, i) => (
					<div
						// biome-ignore lint/suspicious/noArrayIndexKey: linhas decorativas
						key={i}
						className="h-[3px] rounded-full bg-white/30"
						style={{ width: `${60 + ((i * 37) % 40)}%` }}
					/>
				))}
			</div>
		</div>
	);
}

/* ───────────────────────────── O painel ───────────────────────────── */

export function CustomizeSheet({
	b,
	release,
	slot,
	onSlot,
	sheetRef,
}: {
	b: Basic;
	release: DiscogsRelease | null;
	slot: EditSlot;
	onSlot: (slot: EditSlot | null) => void;
	sheetRef: Ref<HTMLDivElement>;
}) {
	const art = useArtwork(b.id);
	const index = TABS.findIndex((t) => t.slot === slot);
	const tab = TABS[index];
	const changed = isSet(art, slot);
	const reset = () =>
		slot === "vinyl" ? setVinyl(b.id) : setArtwork(b.id, slot);

	return (
		<div
			ref={sheetRef}
			role="dialog"
			aria-label={`Personalizar ${b.title}`}
			className="sheet-in absolute inset-x-2 bottom-2 top-[44%] z-10 flex select-text flex-col overflow-hidden rounded-2xl border border-line shadow-e4 md:inset-x-auto md:bottom-5 md:right-5 md:top-5 md:w-[min(440px,calc(50vw-2.5rem))]"
			style={{
				background: "color-mix(in srgb, var(--surface) 88%, transparent)",
				backdropFilter: "blur(24px) saturate(1.3)",
				WebkitBackdropFilter: "blur(24px) saturate(1.3)",
			}}
		>
			<header className="shrink-0 px-5 pt-4">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<p className="t-caption">Personalizar</p>
						<p className="t-heading mt-0.5 truncate">{b.title}</p>
					</div>
					<button
						type="button"
						aria-label="Fechar personalização"
						title="Fechar"
						onClick={() => onSlot(null)}
						className="-mr-2 rounded-full p-2 text-fg-2 hover:bg-hover hover:text-fg"
					>
						<X className="h-4 w-4" />
					</button>
				</div>

				{/* abas: um controle segmentado com o indicador deslizando */}
				<div
					role="tablist"
					aria-label="Parte do disco"
					className="relative mt-4 grid grid-cols-4 rounded-full bg-bg/70 p-1 ring-1 ring-line"
				>
					<span
						aria-hidden
						className="absolute bottom-1 left-1 top-1 rounded-full bg-elevated shadow-e1 transition-transform duration-300 ease-out"
						style={{
							width: "calc((100% - 0.5rem) / 4)",
							transform: `translateX(${index * 100}%)`,
						}}
					/>
					{TABS.map((t) => (
						<button
							key={t.slot}
							type="button"
							role="tab"
							aria-selected={t.slot === slot}
							onClick={() => onSlot(t.slot)}
							className={`relative z-10 flex items-center justify-center gap-1.5 rounded-full py-1.5 text-[0.75rem] transition-colors ${
								t.slot === slot
									? "font-bold text-fg"
									: "text-fg-2 hover:text-fg"
							}`}
						>
							{t.name}
							{isSet(art, t.slot) && (
								<span className="h-1.5 w-1.5 rounded-full bg-gold" />
							)}
						</button>
					))}
				</div>
				<p className="t-meta mt-3 pb-3 text-[0.75rem] leading-relaxed">
					{tab.hint}
				</p>
			</header>

			<div
				className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line px-5 py-5"
				style={{ touchAction: "pan-y" }}
			>
				<div key={slot} className="fade-up">
					{slot === "vinyl" ? (
						<VinylPanel b={b} />
					) : (
						<PhotoPanel b={b} release={release} slot={slot} />
					)}
				</div>
			</div>

			<footer className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-5 py-3">
				<button
					type="button"
					disabled={!changed}
					onClick={reset}
					className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[0.8125rem] text-fg-2 hover:text-fg disabled:pointer-events-none disabled:opacity-35"
				>
					<RotateCcw className="h-3.5 w-3.5" /> Restaurar{" "}
					{tab.name.toLowerCase()}
				</button>
				<button
					type="button"
					onClick={() => onSlot(null)}
					className="rounded-full bg-fg px-5 py-1.5 text-[0.8125rem] font-bold text-bg hover:opacity-90"
				>
					Pronto
				</button>
			</footer>
		</div>
	);
}

/* ───────────────────────────── Peças ───────────────────────────── */

function Group({
	title,
	aside,
	children,
}: {
	title: string;
	aside?: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="[&+&]:mt-7">
			<div className="mb-3 flex items-baseline justify-between gap-3">
				<h4 className="t-caption">{title}</h4>
				{aside}
			</div>
			{children}
		</section>
	);
}

/** Uma opção de grade: anel dourado e um ✓ quando escolhida. */
function Tile({
	selected,
	onClick,
	label,
	className = "",
	children,
}: {
	selected: boolean;
	onClick: () => void;
	label: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			aria-pressed={selected}
			aria-label={label}
			title={label}
			onClick={onClick}
			className={`group relative overflow-hidden rounded-xl transition ${
				selected
					? "ring-2 ring-gold ring-offset-2 ring-offset-surface"
					: "ring-1 ring-line hover:ring-fg-3"
			} ${className}`}
		>
			{children}
			{selected && (
				<span className="absolute right-1.5 top-1.5 z-10 grid h-5 w-5 place-items-center rounded-full bg-gold text-bg shadow-e2">
					<Check className="h-3 w-3" strokeWidth={3} />
				</span>
			)}
		</button>
	);
}

/** Legenda por cima da foto, num degradê. */
const Caption = ({ children }: { children: ReactNode }) => (
	<span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-5 text-left text-[0.6875rem] text-white/90">
		{children}
	</span>
);

/* ─────────── Fotos: capa, contracapa e miolo ─────────── */

function PhotoPanel({
	b,
	release,
	slot,
}: {
	b: Basic;
	release: DiscogsRelease | null;
	slot: ArtSlot;
}) {
	const art = useArtwork(b.id);
	const images = release?.images ?? [];
	const current = art[slot];
	const cover = b.cover_image || b.thumb;
	const round = slot === "label";
	const fallback =
		slot === "back"
			? release?.images?.find((i) => i.type === "secondary")?.uri
			: cover;

	const frame = (children: ReactNode) =>
		round ? (
			<div className="absolute inset-[10%] overflow-hidden rounded-full shadow-e2">
				{children}
			</div>
		) : (
			children
		);

	return (
		<>
			<Group
				title="Imagens do Discogs"
				aside={
					release && (
						<span className="t-meta text-[0.75rem] tabular-nums">
							{images.length} {images.length === 1 ? "foto" : "fotos"}
						</span>
					)
				}
			>
				<div className="grid grid-cols-3 gap-2.5">
					<Tile
						label="Padrão"
						selected={!current}
						onClick={() => setArtwork(b.id, slot)}
						className="aspect-square bg-elevated"
					>
						{fallback ? frame(<Photo src={fallback} />) : <PrintedThumb />}
						<Caption>Padrão</Caption>
					</Tile>
					{slot === "back" && (
						<Tile
							label="Verso impresso"
							selected={current === PRINTED}
							onClick={() => setArtwork(b.id, "back", PRINTED)}
							className="aspect-square"
						>
							<PrintedThumb />
							<Caption>
								<FileText className="mr-1 inline h-3 w-3 align-[-2px]" />
								Impresso
							</Caption>
						</Tile>
					)}
					{!release &&
						Array.from({ length: 5 }, (_, i) => (
							<div
								// biome-ignore lint/suspicious/noArrayIndexKey: esqueleto
								key={i}
								className="aspect-square animate-pulse rounded-xl bg-elevated"
							/>
						))}
					{images.map((img, i) => (
						<Tile
							// biome-ignore lint/suspicious/noArrayIndexKey: o Discogs pode repetir a URL
							key={`${img.uri}-${i}`}
							label={`Imagem ${i + 1} do Discogs`}
							selected={current === img.uri}
							onClick={() => setArtwork(b.id, slot, img.uri)}
							className="aspect-square bg-elevated"
						>
							{frame(<Photo src={img.uri150 || img.uri} />)}
						</Tile>
					))}
				</div>
				{release && !images.length && (
					<p className="t-meta mt-3">O Discogs não tem fotos deste disco.</p>
				)}
			</Group>

			{slot === "label" && art.label && (
				<Group
					title="Zoom no selo"
					aside={
						<span className="t-meta text-[0.75rem] tabular-nums">
							{(art.labelZoom ?? 1).toFixed(1)}×
						</span>
					}
				>
					<Range
						min={1}
						max={4}
						step={0.05}
						value={art.labelZoom ?? 1}
						onChange={(z) => setLabelZoom(b.id, z)}
						label="Zoom no selo"
					/>
					<p className="t-meta mt-2 text-[0.75rem]">
						Use quando a foto é do disco inteiro: aproxima até sobrar só o selo.
					</p>
				</Group>
			)}
		</>
	);
}

/* ───────────────────────────── Vinil ───────────────────────────── */

const VINYL_KINDS: Array<{ kind: VinylKind; name: string; two: boolean }> = [
	{ kind: "black", name: "Preto", two: false },
	{ kind: "solid", name: "Cor única", two: false },
	{ kind: "gradient", name: "Gradiente", two: true },
	{ kind: "split", name: "Meio a meio", two: true },
	{ kind: "splatter", name: "Respingos", two: true },
	{ kind: "swirl", name: "Redemoinho", two: true },
	{ kind: "camo", name: "Camuflado", two: true },
	{ kind: "splash", name: "Splash", two: true },
];

/** Prontos: um clique e o vinil fica assim (dá para ajustar depois). */
const VINYL_PRESETS: Array<{ name: string; style: VinylStyle }> = [
	{ name: "Preto clássico", style: BLACK_VINYL },
	{
		name: "Transparente",
		style: { kind: "solid", color: "#e9eef0", color2: "#ffffff", clear: 0.72 },
	},
	{
		name: "Fumê",
		style: { kind: "solid", color: "#2a2622", color2: "#000000", clear: 0.45 },
	},
	{
		name: "Vermelho translúcido",
		style: { kind: "solid", color: "#c8102e", color2: "#000000", clear: 0.35 },
	},
	{
		name: "Âmbar",
		style: { kind: "solid", color: "#e0942a", color2: "#000000", clear: 0.4 },
	},
	{
		name: "Branco com preto",
		style: { kind: "splatter", color: "#f2f0ea", color2: "#111111", clear: 0 },
	},
	{
		name: "Mármore",
		style: { kind: "swirl", color: "#e9e4d8", color2: "#6f6a60", clear: 0 },
	},
	{
		name: "Pôr do sol",
		style: { kind: "gradient", color: "#ff7a18", color2: "#af002d", clear: 0 },
	},
	{
		name: "Camuflado",
		style: { kind: "camo", color: "#6fbf73", color2: "#4b2160", clear: 0 },
	},
	{
		name: "Explosão",
		style: { kind: "splash", color: "#f2c230", color2: "#d62828", clear: 0 },
	},
	{
		name: "Oceano",
		style: { kind: "swirl", color: "#1e5bc6", color2: "#7fd1e8", clear: 0 },
	},
];

const SWATCHES = [
	"#111111",
	"#f4f1ea",
	"#c8102e",
	"#ff7a18",
	"#f5c518",
	"#2e8b57",
	"#1e5bc6",
	"#7b3fa0",
	"#ff69b4",
	"#8b5a2b",
];

const same = (a: VinylStyle, c: VinylStyle) =>
	a.kind === c.kind &&
	a.color === c.color &&
	a.color2 === c.color2 &&
	a.clear === c.clear;

function VinylPanel({ b }: { b: Basic }) {
	const art = useArtwork(b.id);
	const cover = hex(useCoverColor(b));
	const v = art.vinyl ?? BLACK_VINYL;
	const two = VINYL_KINDS.find((k) => k.kind === v.kind)?.two ?? false;
	const label = art.label ?? (b.cover_image || b.thumb);
	const update = (patch: Partial<VinylStyle>) => {
		const next = { ...v, ...patch };
		// escolheu uma cor estando no preto: vira cor única
		if (next.kind === "black" && (patch.color || patch.color2))
			next.kind = "solid";
		setVinyl(b.id, next);
	};
	/** O estilo `kind` com as cores de agora (saindo do preto: a da capa). */
	const asKind = (kind: VinylKind): VinylStyle =>
		v.kind === "black" && kind !== "black"
			? { ...v, kind, color: cover, color2: "#f2f0ea" }
			: { ...v, kind };

	const mini = (style: VinylStyle, size: number) => (
		<div className="shrink-0" style={{ width: size, height: size }}>
			<VinylDisc
				mini
				labelUrl={label}
				labelZoom={art.label ? art.labelZoom : undefined}
				vinyl={style}
				seed={b.id}
				spinning={false}
				rpm={33}
			/>
		</div>
	);

	return (
		<>
			<Group title="Prontos">
				<div className="grid grid-cols-3 gap-2.5">
					{VINYL_PRESETS.map((p) => (
						<Tile
							key={p.name}
							label={p.name}
							selected={same(v, p.style)}
							onClick={() => setVinyl(b.id, p.style)}
							className="flex flex-col items-center gap-2 bg-bg/40 px-2 pb-2.5 pt-3.5 hover:bg-hover/60"
						>
							{mini(p.style, 54)}
							<span className="line-clamp-2 min-h-[2.5em] text-center text-[0.6875rem] leading-tight text-fg-2 group-hover:text-fg">
								{p.name}
							</span>
						</Tile>
					))}
				</div>
			</Group>

			<Group title="Estilo">
				<div className="grid grid-cols-3 gap-2.5">
					{VINYL_KINDS.map((k) => (
						<Tile
							key={k.kind}
							label={k.name}
							selected={v.kind === k.kind}
							onClick={() => setVinyl(b.id, asKind(k.kind))}
							className="flex flex-col items-center gap-1.5 bg-bg/40 px-2 pb-2 pt-2.5 hover:bg-hover/60"
						>
							{mini(asKind(k.kind), 36)}
							<span className="truncate text-[0.6875rem] text-fg-2 group-hover:text-fg">
								{k.name}
							</span>
						</Tile>
					))}
				</div>
			</Group>

			{v.kind !== "black" && (
				<Group title={two ? "Cores" : "Cor"}>
					<div className="space-y-4">
						<ColorField
							label={two ? "Cor 1" : "Cor"}
							value={v.color}
							cover={cover}
							onChange={(c) => update({ color: c })}
						/>
						{two && (
							<ColorField
								label="Cor 2"
								value={v.color2}
								cover={cover}
								onChange={(c) => update({ color2: c })}
							/>
						)}
					</div>
				</Group>
			)}

			<Group
				title="Transparência"
				aside={
					<span className="t-meta text-[0.75rem] tabular-nums">
						{v.clear === 0 ? "Opaco" : `${Math.round(v.clear * 100)}%`}
					</span>
				}
			>
				<Range
					min={0}
					max={0.85}
					step={0.01}
					value={v.clear}
					onChange={(clear) => update({ clear })}
					label="Transparência"
					track={`linear-gradient(90deg, ${v.kind === "black" ? "#111" : v.color}, color-mix(in srgb, ${v.kind === "black" ? "#111" : v.color} 20%, transparent)), repeating-conic-gradient(#8884 0 25%, transparent 0 50%) 0 0 / 8px 8px`}
				/>
			</Group>
		</>
	);
}

/** Uma cor: amostra grande (abre o seletor), código, "da capa" e a paleta. */
function ColorField({
	label,
	value,
	cover,
	onChange,
}: {
	label: string;
	value: string;
	cover: string;
	onChange: (color: string) => void;
}) {
	return (
		<div>
			<div className="flex items-center gap-3">
				<label
					className="relative h-9 w-9 shrink-0 cursor-pointer rounded-full shadow-e1 ring-1 ring-line ring-offset-2 ring-offset-surface transition hover:ring-fg-3"
					style={{ background: value }}
					title={`${label}: escolher outra cor`}
				>
					<input
						type="color"
						aria-label={label}
						value={value}
						onChange={(e) => onChange(e.target.value)}
						className="absolute inset-0 cursor-pointer opacity-0"
					/>
				</label>
				<div className="min-w-0 flex-1">
					<p className="t-caption">{label}</p>
					<p className="text-[0.8125rem] uppercase tabular-nums">{value}</p>
				</div>
				<button
					type="button"
					aria-label={`${label}: cor da capa`}
					aria-pressed={value === cover}
					onClick={() => onChange(cover)}
					className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.75rem] transition ${
						value === cover
							? "border-gold text-gold"
							: "border-line text-fg-2 hover:bg-hover hover:text-fg"
					}`}
				>
					<Pipette className="h-3 w-3" />
					<span
						className="h-2.5 w-2.5 rounded-full ring-1 ring-white/20"
						style={{ background: cover }}
					/>
					da capa
				</button>
			</div>
			<div className="mt-2.5 flex flex-wrap gap-1.5 pl-12">
				{SWATCHES.map((c) => (
					<button
						key={c}
						type="button"
						aria-label={`${label}: ${c}`}
						aria-pressed={value === c}
						onClick={() => onChange(c)}
						className={`h-5 w-5 rounded-full ring-offset-2 ring-offset-surface transition hover:scale-110 ${
							value === c ? "ring-2 ring-gold" : "ring-1 ring-white/15"
						}`}
						style={{ background: c }}
					/>
				))}
			</div>
		</div>
	);
}

/** Slider com trilho preenchido até o valor (ou com um trilho próprio). */
function Range({
	min,
	max,
	step,
	value,
	onChange,
	label,
	track,
}: {
	min: number;
	max: number;
	step: number;
	value: number;
	onChange: (v: number) => void;
	label: string;
	track?: string;
}) {
	const p = ((value - min) / (max - min)) * 100;
	return (
		<input
			type="range"
			aria-label={label}
			min={min}
			max={max}
			step={step}
			value={value}
			onChange={(e) => onChange(Number(e.target.value))}
			className="range w-full"
			style={
				{
					"--track":
						track ??
						`linear-gradient(90deg, var(--accent-tertiary) ${p}%, var(--border) ${p}%)`,
				} as CSSProperties
			}
		/>
	);
}
