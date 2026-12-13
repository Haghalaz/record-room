import { animated, type Interpolation } from "@react-spring/web";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import {
	cachedColor,
	dominantColor,
	fallbackColor,
	hash,
	type RGB,
	rgb,
	shade,
} from "#/lib/color";
import type { CollectionItem } from "#/services/discogs";
import { useArtwork } from "#/store/artwork";
import { artistOf } from "#/store/collectionView";

/* Peças do carrossel: a capa de disco como objeto 3D (frente, verso, lombada). */

export type Basic = CollectionItem["basic_information"];

export const mod = (n: number, m: number) => ((n % m) + m) % m;
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (v: number) => v * v * (3 - 2 * v);
/** 0→1 suave dentro do trecho [a, b] de v. */
export const span = (v: number, a: number, b: number) =>
	smooth(clamp01((v - a) / (b - a)));
/** Número estável em [-1, 1] por disco (pequenas variações "à mão"). */
export const jitter = (item: CollectionItem) =>
	((hash(String(item.instance_id)) % 2001) - 1000) / 1000;

export const labelOf = (item: CollectionItem) =>
	`${artistOf(item)} · ${item.basic_information.title}`;

/** Cor da capa (fundo enquanto a imagem carrega e verso do disco). */
export function useCoverColor(b: Basic): RGB {
	const [color, setColor] = useState<RGB>(
		() =>
			(b.thumb && cachedColor(b.thumb)) || fallbackColor(`${b.id}${b.title}`),
	);
	useEffect(() => {
		let off = false;
		if (b.thumb)
			dominantColor(b.thumb).then((c) => {
				if (c && !off) setColor(c);
			});
		return () => {
			off = true;
		};
	}, [b.thumb]);
	return color;
}

/** Sombra da face (--shade, animada por disco). */
const Shade = () => (
	<span
		className="absolute inset-0"
		style={{ background: "#000", opacity: "var(--shade, 0)" }}
	/>
);

/** Capas grandes que já carregaram: recriar a capa não pisca a miniatura. */
const loaded = new Set<string>();

/**
 * A arte: miniatura por baixo (já carregada) e a capa grande por cima quando
 * chega. `style` posiciona as duas juntas (a lombada usa só uma faixa delas).
 * Se a capa foi trocada no ajuste de imagens, usa a escolhida.
 */
export function CoverArt({
	b,
	alt,
	style,
}: {
	b: Basic;
	alt: string;
	style?: CSSProperties;
}) {
	const chosen = useArtwork(b.id).front;
	const front = chosen ?? b.cover_image;
	const [big, setBig] = useState<"loading" | "ok" | "dead">(() =>
		front && loaded.has(front) ? "ok" : "loading",
	);
	useEffect(
		() => setBig(front && loaded.has(front) ? "ok" : "loading"),
		[front],
	);
	const pos: CSSProperties = style ?? {
		inset: 0,
		width: "100%",
		height: "100%",
	};
	return (
		<>
			{b.thumb && !chosen && (
				<img
					src={b.thumb}
					alt=""
					draggable={false}
					referrerPolicy="no-referrer"
					className="absolute max-w-none object-cover"
					style={pos}
				/>
			)}
			{front && big !== "dead" && (
				<img
					key={front}
					src={front}
					alt={alt}
					draggable={false}
					decoding="async"
					referrerPolicy="no-referrer"
					onLoad={() => {
						loaded.add(front);
						setBig("ok");
					}}
					onError={() => setBig("dead")}
					className="absolute max-w-none object-cover transition-opacity duration-300"
					style={{ ...pos, opacity: big === "ok" ? 1 : 0 }}
				/>
			)}
		</>
	);
}

/*
 * Serrilhado: a borda de um plano 3D não é suavizada pelo navegador, mas o
 * interior da textura é. Cada face tem 1px transparente em volta e o conteúdo
 * fica dentro — a borda visível passa a ser filtrada (suave).
 */
const face: CSSProperties = {
	position: "absolute",
	backfaceVisibility: "hidden",
	WebkitBackfaceVisibility: "hidden",
	pointerEvents: "auto",
};
const AA = 1;
/*
 * Junta lombada/capa: duas faces 3D que só se encostam deixam um filete de
 * fundo aparecendo (arredondamento de subpixel). A lombada passa um pouco da
 * quina e cobre a beirada da capa; desse lado a capa não leva a borda
 * transparente (a quina fica escondida pela lombada).
 */
const OVERLAP = 1;

export interface SleeveProps {
	item: CollectionItem;
	size: number; // lado da capa
	thick: number; // espessura (lombada)
	font: number;
	transform: Interpolation<never, string> | string;
	/** Estilos animados extras (variável --shade, visibilidade). */
	style?: Record<string, unknown>;
	u?: number;
	shadow?: boolean;
	/** Desenha também borda direita, topo e base (para girar e ver de todo lado). */
	complete?: boolean;
	/** Conteúdo do verso (senão, só a cor da capa escurecida). */
	back?: ReactNode;
	/** Sem a borda direita: a boca da capa, por onde o disco sai. */
	openRight?: boolean;
	/** Dentro da capa, entre frente e verso (o disco). */
	children?: ReactNode;
}

/**
 * Borda direita, topo ou base: a faixa da capa daquele lado, espelhada na
 * quina (como a lombada), um pouco mais larga para cobrir a junta.
 */
function Edge({
	b,
	E,
	T,
	side,
}: {
	b: Basic;
	E: number;
	T: number;
	side: "right" | "top" | "bottom";
}) {
	const t = T + 2 * OVERLAP;
	const box: CSSProperties =
		side === "right"
			? {
					top: 0,
					left: (E - t) / 2,
					width: t,
					height: E,
					transform: `translateX(${E / 2}px) rotateY(90deg)`,
				}
			: {
					left: 0,
					top: (E - t) / 2,
					width: E,
					height: t,
					transform:
						side === "top"
							? `translateY(${-E / 2}px) rotateX(90deg)`
							: `translateY(${E / 2}px) rotateX(-90deg)`,
				};
	// a coluna/linha da beirada da capa encosta na quina da frente
	const art: CSSProperties =
		side === "right"
			? { top: 0, left: 0, width: E, height: E, transform: "scaleX(-1)" }
			: side === "top"
				? {
						left: 0,
						top: "100%",
						width: E,
						height: E,
						transform: "scaleY(-1)",
						transformOrigin: "0 0",
					}
				: { left: 0, top: 0, width: E, height: E, transform: "scaleY(-1)" };
	const light =
		side === "top"
			? "linear-gradient(rgb(255 255 255 / .1), rgb(0 0 0 / .12))"
			: side === "bottom"
				? "linear-gradient(rgb(0 0 0 / .5), rgb(0 0 0 / .4))"
				: "linear-gradient(90deg, rgb(0 0 0 / .3), rgb(0 0 0 / .45))";
	return (
		<div style={{ ...face, ...box }}>
			<div className="relative h-full w-full overflow-hidden">
				<CoverArt b={b} alt="" style={art} />
				<span className="absolute inset-0" style={{ background: light }} />
				<Shade />
			</div>
		</div>
	);
}

/**
 * A boca da capa (borda direita aberta): vista de lado, é o vão escuro
 * entre frente e verso, com o fio do disco lá dentro — não um buraco
 * transparente.
 */
function Mouth({ E, T }: { E: number; T: number }) {
	const t = T + 2 * OVERLAP;
	return (
		<div
			style={{
				...face,
				top: 0,
				left: (E - t) / 2,
				width: t,
				height: E,
				transform: `translateX(${E / 2}px) rotateY(90deg)`,
				pointerEvents: "none",
				background:
					"linear-gradient(90deg, #2a2825, #0b0a09 22%, #000 50%, #0b0a09 78%, #2a2825)",
			}}
		>
			<span
				className="absolute inset-0"
				style={{
					// o papel da capa nas pontas pega um pouco de luz
					background:
						"linear-gradient(rgb(255 255 255 / .06), transparent 12% 88%, rgb(255 255 255 / .04))",
				}}
			/>
			<Shade />
		</div>
	);
}

/**
 * Uma capa de disco como objeto: frente, verso e lombada (borda esquerda) —
 * e, se `complete`, as outras bordas.
 * A lombada usa as primeiras colunas da própria capa, espelhadas na quina,
 * como se a arte dobrasse para o lado. Origem no centro do palco; a pose vem
 * inteira do `transform`.
 */
export function Sleeve({
	item,
	size: E,
	thick: T,
	font,
	transform,
	style,
	u,
	shadow,
	complete,
	back,
	openRight,
	children,
}: SleeveProps) {
	const b = item.basic_information;
	const color = useCoverColor(b);
	const alt = `${artistOf(item)} — ${b.title}`;
	return (
		<animated.div
			data-u={u}
			data-sleeve
			className="absolute left-1/2 top-1/2"
			style={{
				width: E,
				height: E,
				marginLeft: -E / 2,
				marginTop: -E / 2,
				transformStyle: "preserve-3d",
				pointerEvents: "none", // só as faces recebem clique
				transform,
				...style,
			}}
		>
			{/* frente */}
			<div
				style={{
					...face,
					inset: -AA,
					left: 0,
					padding: AA,
					paddingLeft: 0,
					transform: `translateZ(${T / 2}px)`,
				}}
			>
				{/* sombra num elemento à parte: some aos poucos com --lift */}
				{shadow && (
					<span
						className="absolute"
						style={{
							inset: AA,
							left: 0,
							boxShadow: "var(--shadow-4)",
							opacity: "var(--lift, 1)",
						}}
					/>
				)}
				<div
					className="relative h-full w-full overflow-hidden"
					style={{ background: rgb(color) }}
				>
					<CoverArt b={b} alt={alt} />
					{/* luz: a capa é papel, não tela */}
					<span
						className="absolute inset-0"
						style={{
							background:
								"linear-gradient(105deg, rgb(255 255 255 / .10), transparent 35%, rgb(0 0 0 / .12))",
						}}
					/>
					<Shade />
				</div>
			</div>

			{/* verso */}
			<div
				style={{
					...face,
					inset: -AA,
					padding: AA,
					transform: `rotateY(180deg) translateZ(${T / 2}px)`,
				}}
			>
				<div
					className="relative h-full w-full overflow-hidden"
					style={{
						background: `linear-gradient(160deg, ${rgb(shade(color, -0.35))}, ${rgb(shade(color, -0.6))})`,
					}}
				>
					{back}
					<Shade />
				</div>
			</div>

			{/* lombada */}
			<div
				style={{
					...face,
					top: -AA,
					left: (E - T) / 2 - OVERLAP,
					width: T + 2 * OVERLAP,
					height: E + 2 * AA,
					paddingBlock: AA,
					transform: `translateX(${-E / 2}px) rotateY(-90deg)`,
				}}
			>
				<div
					className="relative h-full w-full overflow-hidden"
					style={{ background: rgb(shade(color, -0.3)) }}
				>
					{/* primeiras colunas da capa, espelhadas: a coluna 0 encosta na quina */}
					<CoverArt
						b={b}
						alt=""
						style={{
							top: 0,
							left: "100%", // a coluna 0 da capa fica na quina da frente
							width: E,
							height: E,
							transform: "scaleX(-1)",
							transformOrigin: "0 0",
						}}
					/>
					{/* a lateral recebe menos luz que a frente, com um leve volume */}
					<span
						className="absolute inset-0"
						style={{
							background:
								"linear-gradient(90deg, rgb(0 0 0 / .42), rgb(0 0 0 / .18) 55%, rgb(0 0 0 / .3))",
						}}
					/>
					{font >= 4 && (
						<span
							className="absolute inset-0 block overflow-hidden text-ellipsis whitespace-nowrap font-normal uppercase"
							style={{
								writingMode: "vertical-rl",
								transform: "rotate(180deg)", // lê de baixo para cima
								fontSize: font,
								lineHeight: `${T}px`,
								letterSpacing: "0.12em",
								padding: `${font * 1.5}px 0`,
								color: "rgb(255 255 255 / .82)",
								textShadow: "0 0 2px rgb(0 0 0 / .6)",
							}}
						>
							{labelOf(item)}
						</span>
					)}
					<Shade />
				</div>
			</div>

			{complete && (
				<>
					{openRight ? (
						<Mouth E={E} T={T} />
					) : (
						<Edge b={b} E={E} T={T} side="right" />
					)}
					<Edge b={b} E={E} T={T} side="top" />
					<Edge b={b} E={E} T={T} side="bottom" />
				</>
			)}
			{children}
		</animated.div>
	);
}
