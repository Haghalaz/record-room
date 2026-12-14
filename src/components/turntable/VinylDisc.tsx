import type { CSSProperties } from "react";
import { hash } from "#/lib/color";
import { R_DISC, R_INNER_GROOVE, R_LABEL } from "#/player/geometry";
import type { VinylStyle } from "#/store/artwork";

interface Props {
	labelUrl?: string;
	/** Aproxima a foto do selo (foto do disco inteiro → ~3). */
	labelZoom?: number;
	/** Cor do vinil (sem: preto). */
	vinyl?: VinylStyle;
	/** Semente dos respingos (mesmo disco, mesmos respingos). */
	seed?: number;
	spinning: boolean;
	rpm: 33 | 45;
	/** Miniatura (amostras do editor): sem sulcos finos, que viram ruído. */
	mini?: boolean;
}

/*
 * Todas as camadas usam `circle closest-side`: 100% é a borda do disco.
 * Selo ≈ 33% do raio, sulcos de ~41% (fim do lado) até ~96% (entrada).
 */
const LABEL_PCT = (R_LABEL / R_DISC) * 100;
const GROOVES_IN = (R_INNER_GROOVE / R_DISC) * 100 - 1;
const GROOVES_OUT = 96;
const C = "circle closest-side at 50% 50%";

const BLACK = `radial-gradient(${C}, #060606 0 ${LABEL_PCT}%, #0e0e0e ${LABEL_PCT + 1}% 60%, #0a0a0a 61% 96%, #1d1d1d 97.6%, #050505 99.4%)`;

/** Borda do disco: o aro que pega luz e o fio escuro da beirada. */
const rim = (c: string) =>
	`radial-gradient(${C}, transparent 0 96.6%, color-mix(in srgb, ${c} 62%, white) 97.8%, color-mix(in srgb, ${c} 55%, black) 99.4%)`;

/** Só a faixa dos sulcos: o miolo liso (run-out) e a borda ficam de fora. */
const GROOVE_MASK = `radial-gradient(${C}, transparent 0 ${GROOVES_IN - 0.6}%, #000 ${GROOVES_IN}% ${GROOVES_OUT}%, transparent ${GROOVES_OUT + 0.6}%)`;

const svg = (body: string, size: number) =>
	`url("data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${body}</svg>`,
	)}")`;

/** Cinza médio com ruído: em soft-light vira textura sem mudar o tom. */
const gray =
	"<feColorMatrix values='.33 .33 .33 0 0 .33 .33 .33 0 0 .33 .33 .33 0 0 0 0 0 0 1'/>";
/** Grão fino do PVC prensado (repete em ladrilho). */
const GRAIN = svg(
	`<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/>${gray}</filter><rect width='100%' height='100%' filter='url(#g)'/>`,
	160,
);
/** Nuvens grandes: o pigmento nunca se espalha 100% por igual. */
const CLOUDS = svg(
	`<filter id='c'><feTurbulence type='fractalNoise' baseFrequency='.011' numOctaves='3' seed='7'/>${gray}</filter><rect width='100%' height='100%' filter='url(#c)'/>`,
	400,
);

/** Respingos da segunda cor, espalhados pela área dos sulcos. */
function splatter(color: string, seed: number) {
	let h = hash(String(seed)) || 1;
	const next = () => {
		h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
		h ^= h >>> 13;
		return (h >>> 0) / 4294967296;
	};
	return Array.from({ length: 34 }, () => {
		const a = next() * Math.PI * 2;
		const r = 17 + next() * 30; // fora do selo, dentro da borda (em %)
		const x = 50 + Math.cos(a) * r;
		const y = 50 + Math.sin(a) * r;
		const size = 0.5 + next() ** 2 * 3.2;
		return `radial-gradient(ellipse ${size}% ${size}% at ${x.toFixed(1)}% ${y.toFixed(1)}%, ${color} 0 70%, transparent 100%)`;
	}).join(",");
}

/** #rrggbb escurecido (t de 0 a 1, rumo ao preto). */
const darker = (hex: string, t: number) =>
	`#${[1, 3, 5]
		.map((k) =>
			Math.round(Number.parseInt(hex.slice(k, k + 2), 16) * (1 - t))
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;

/*
 * Camuflado: manchas orgânicas da segunda cor sobre a primeira, como as
 * prensagens "camo"/"blob". Um ruído (feTurbulence) cortado num limiar vira
 * as manchas; um limiar mais alto, no mesmo ruído, faz o miolo delas num tom
 * mais fundo. A semente vem do disco: cada um tem o seu desenho.
 */
const camoCache = new Map<string, string>();
function camo(a: string, b: string, seed: number) {
	const key = `${a}|${b}|${seed}`;
	const hit = camoCache.get(key);
	if (hit) return hit;
	const n = (hash(String(seed)) % 997) + 1;
	const patch = (id: string, fill: string, table: string) =>
		`<filter id='${id}' x='0' y='0' width='100%' height='100%'>` +
		`<feTurbulence type='fractalNoise' baseFrequency='.021' numOctaves='3' seed='${n}' result='t'/>` +
		// alfa = canal vermelho do ruído; depois, só acima do limiar (0/1)
		`<feColorMatrix in='t' values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0' result='m'/>` +
		`<feComponentTransfer in='m' result='k'><feFuncA type='discrete' tableValues='${table}'/></feComponentTransfer>` +
		`<feGaussianBlur in='k' stdDeviation='.7' result='s'/>` +
		`<feComposite in='SourceGraphic' in2='s' operator='in'/></filter>` +
		`<rect width='200' height='200' fill='${fill}' filter='url(#${id})'/>`;
	const url = svg(
		`<rect width='200' height='200' fill='${a}'/>` +
			patch("p", b, "0 1") +
			patch("q", darker(b, 0.32), "0 0 0 1"),
		200,
	);
	camoCache.set(key, url);
	return url;
}

/** Mistura de dois #rrggbb (t = 0 → a, t = 1 → b). */
const mix = (a: string, b: string, t: number) =>
	`#${[1, 3, 5]
		.map((k) => {
			const x = Number.parseInt(a.slice(k, k + 2), 16);
			const y = Number.parseInt(b.slice(k, k + 2), 16);
			return Math.round(x + (y - x) * t)
				.toString(16)
				.padStart(2, "0");
		})
		.join("")}`;

/*
 * Splash: a segunda cor explode do centro para fora, sobre a primeira, como
 * as prensagens "splash"/"starburst". Uma estrela de raios irregulares (cada
 * um com comprimento e largura próprios, pontas arredondadas), uma borda
 * difusa na cor do meio-termo e gotas soltas além das pontas, esticadas na
 * direção do raio. A semente vem do disco: cada um tem a sua explosão.
 */
const splashCache = new Map<string, string>();
function splash(a: string, b: string, seed: number) {
	const key = `${a}|${b}|${seed}`;
	const hit = splashCache.get(key);
	if (hit) return hit;
	let h = hash(`splash${seed}`) || 1;
	const rnd = () => {
		h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
		h ^= h >>> 13;
		return (h >>> 0) / 4294967296;
	};
	const at = (t: number, r: number): [number, number] => [
		100 + Math.cos(t) * r,
		100 + Math.sin(t) * r,
	];

	// o contorno: vale → ombro → ponta (estreita) → ombro → próximo vale
	const N = 34;
	const step = (Math.PI * 2) / N;
	const pts: Array<[number, number]> = [];
	const tips: Array<{ t: number; r: number }> = [];
	for (let i = 0; i < N; i++) {
		const t = (i + (rnd() - 0.5) * 0.5) * step;
		const r = 52 + rnd() ** 1.6 * 38; // 52–90 (borda do disco = 100)
		const valley = 40 + rnd() * 8;
		const w = step * (0.1 + rnd() * 0.12);
		pts.push(at(t - step / 2, valley));
		pts.push(at(t - w, valley + (r - valley) * 0.6));
		pts.push(at(t - 0.012, r));
		pts.push(at(t + 0.012, r));
		pts.push(at(t + w, valley + (r - valley) * 0.6));
		tips.push({ t, r });
	}
	// curva suave pelos pontos médios (Q com o ponto como controle)
	const f = (p: [number, number]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
	const mid = (p: [number, number], q: [number, number]): [number, number] => [
		(p[0] + q[0]) / 2,
		(p[1] + q[1]) / 2,
	];
	let d = `M${f(mid(pts[pts.length - 1], pts[0]))}`;
	for (let i = 0; i < pts.length; i++)
		d += `Q${f(pts[i])} ${f(mid(pts[i], pts[(i + 1) % pts.length]))}`;
	d += "Z";

	// gotas: além de algumas pontas, alongadas no sentido do raio
	const drops = tips
		.filter(() => rnd() < 0.55)
		.map(({ t, r }) => {
			const [x, y] = at(t + (rnd() - 0.5) * 0.06, r + 4 + rnd() * 9);
			const s = 0.9 + rnd() * 1.8;
			const deg = ((t * 180) / Math.PI).toFixed(1);
			return `<ellipse cx='${x.toFixed(1)}' cy='${y.toFixed(1)}' rx='${(s * 1.7).toFixed(1)}' ry='${s.toFixed(1)}' transform='rotate(${deg} ${x.toFixed(1)} ${y.toFixed(1)})'/>`;
		})
		.join("");

	const url = svg(
		`<filter id='s'><feGaussianBlur stdDeviation='2.2'/></filter>` +
			`<filter id='e'><feGaussianBlur stdDeviation='.5'/></filter>` +
			`<rect width='200' height='200' fill='${a}'/>` +
			// borda difusa: onde as duas cores se encontram
			`<path d='${d}' fill='none' stroke='${mix(a, b, 0.5)}' stroke-width='4' filter='url(#s)'/>` +
			`<g fill='${b}' filter='url(#e)'><path d='${d}'/>${drops}</g>` +
			// o miolo da explosão, um pouco mais denso
			`<circle cx='100' cy='100' r='44' fill='${darker(b, 0.12)}' opacity='.5' filter='url(#s)'/>`,
		200,
	);
	splashCache.set(key, url);
	return url;
}

/** O corpo do vinil, por estilo. */
export function vinylBody(v: VinylStyle | undefined, seed: number) {
	if (!v || v.kind === "black") return BLACK;
	const { color: a, color2: b } = v;
	switch (v.kind) {
		case "solid":
			return `${rim(a)}, ${a}`;
		case "gradient":
			return `${rim(a)}, linear-gradient(135deg, ${a}, ${b})`;
		case "split":
			return `${rim(a)}, linear-gradient(90deg, ${a} 50%, ${b} 50%)`;
		case "splatter":
			return `${rim(a)}, ${splatter(b, seed)}, ${a}`;
		case "camo":
			return `${rim(a)}, ${camo(a, b, seed)} center / cover, ${a}`;
		case "splash":
			return `${rim(a)}, ${splash(a, b, seed)} center / cover, ${a}`;
		case "swirl":
			return `${rim(a)}, conic-gradient(from 20deg, ${a}, ${b} 22%, ${a} 41%, ${b} 63%, ${a} 80%, ${b} 92%, ${a})`;
	}
}

// 33⅓ RPM = 1,8 s por volta · 45 RPM = 1,333 s por volta
const revolution = (rpm: 33 | 45) => (rpm === 45 ? 60 / 45 : 60 / (100 / 3));

const fill = "absolute inset-0 rounded-full";

/**
 * Camada que gira: corpo + textura + sulcos + selo. O brilho fica numa
 * camada fixa por cima.
 *
 * No vinil colorido os sulcos não são pretos: são o próprio material, que
 * aparece mais claro ou mais escuro conforme a luz. Por isso eles são
 * desenhados em cinza com `soft-light` — clareiam e escurecem a cor que
 * estiver embaixo (inclusive nos respingos e no meio a meio). No vinil
 * transparente, o sulco espalha a luz: anéis leitosos, mais visíveis
 * quanto mais claro o disco.
 */
export function VinylDisc({
	labelUrl,
	labelZoom,
	vinyl,
	seed = 0,
	spinning,
	rpm,
	mini = false,
}: Props) {
	const labelSize = `${LABEL_PCT}%`;
	const black = !vinyl || vinyl.kind === "black";
	const clear = Math.min(0.85, Math.max(0, vinyl?.clear ?? 0));
	// vinil transparente faz menos sombra
	const shadow = (a: number) => (a * (1 - clear * 0.6)).toFixed(2);
	const grooves: CSSProperties = {
		maskImage: GROOVE_MASK,
		WebkitMaskImage: GROOVE_MASK,
	};

	return (
		<div
			className="relative h-full w-full rounded-full"
			style={{
				boxShadow: mini
					? `0 3px 8px -2px rgba(0,0,0,${shadow(0.6)})`
					: `0 14px 28px -6px rgba(0,0,0,${shadow(0.6)}), 0 3px 6px rgba(0,0,0,${shadow(0.55)})`,
			}}
		>
			<div
				className="vinyl-spin absolute inset-0 rounded-full"
				data-spinning={spinning}
				style={
					{
						"--rev": `${revolution(rpm)}s`,
						isolation: "isolate", // os blends ficam só dentro do disco
						boxShadow: "inset 0 0 0 1px rgba(255,255,255,.07)",
					} as CSSProperties
				}
			>
				{/* o material: corpo + textura + sulcos. No transparente o grupo todo
				    fica translúcido (os blends agem sobre o corpo opaco, então o
				    sulco continua da cor do disco — vidro tingido, não leite). */}
				<div
					className={fill}
					style={{ opacity: 1 - clear, isolation: "isolate" }}
				>
					<div
						className={fill}
						style={{ background: vinylBody(vinyl, seed) }}
					/>

					{!black && (
						<>
							{/* textura do material: nuvens de pigmento + grão */}
							<div
								className={fill}
								style={{
									background: `${CLOUDS} center / cover`,
									mixBlendMode: "soft-light",
									opacity: 0.5,
								}}
							/>
							<div
								className={fill}
								style={{
									background: `${GRAIN} 0 0 / ${mini ? 80 : 160}px`,
									mixBlendMode: "soft-light",
									opacity: 0.45,
								}}
							/>
						</>
					)}

					{/* sulcos: perfil suave e pouco contraste (linhas duras a ~2 px
					    viram moiré). Na miniatura, só a textura. */}
					{!mini &&
						(black ? (
							<div
								className={fill}
								style={{
									...grooves,
									background: [
										`repeating-radial-gradient(${C}, rgba(255,255,255,.03) 0 .6px, transparent .6px 2.4px)`,
										// faixas entre músicas (mais lisas, refletem menos)
										`repeating-radial-gradient(${C}, transparent 0 16px, rgba(0,0,0,.28) 16px 17.5px)`,
									].join(","),
								}}
							/>
						) : (
							<div
								className={fill}
								style={{
									...grooves,
									mixBlendMode: "soft-light",
									background: [
										`repeating-radial-gradient(${C}, rgba(0,0,0,.2) 0, rgba(255,255,255,.16) 1.5px, rgba(0,0,0,.2) 3px)`,
										// faixas entre músicas: lisas, pegam mais luz
										`repeating-radial-gradient(${C}, transparent 0 15.5px, rgba(255,255,255,.4) 16.5px, transparent 17.5px 18px)`,
									].join(","),
								}}
							/>
						))}
				</div>

				{/* transparente: o sulco espalha um pouco de luz (anéis tênues) */}
				{clear > 0 && !mini && (
					<div
						className={fill}
						style={{
							...grooves,
							opacity: clear,
							background: [
								`repeating-radial-gradient(${C}, transparent 0, rgba(255,255,255,.035) 1.5px, transparent 3px)`,
								`repeating-radial-gradient(${C}, transparent 0 15.5px, rgba(255,255,255,.12) 16.5px, transparent 17.5px 18px)`,
							].join(","),
						}}
					/>
				)}

				{/* transparente: a espessura aparece como uma borda clara */}
				{clear > 0 && (
					<div
						className={fill}
						style={{
							opacity: clear,
							background: `radial-gradient(${C}, transparent 0 ${LABEL_PCT + 1}%, rgba(255,255,255,.14) ${LABEL_PCT + 2}%, transparent ${LABEL_PCT + 5}% 84%, rgba(255,255,255,.08) 93%, rgba(255,255,255,.4) 98%, rgba(255,255,255,.12) 100%)`,
						}}
					/>
				)}

				{/* marca fina que gira: deixa a rotação visível sem poluir */}
				{!mini && (
					<div
						className={fill}
						style={{
							background:
								"conic-gradient(from 0deg, rgba(255,255,255,.07) 0deg, transparent 1.4deg 360deg)",
						}}
					/>
				)}
				<CenterLabel size={labelSize} url={labelUrl} zoom={labelZoom} />
			</div>

			{/* reflexo de estúdio, fixo (não gira com o disco): mais forte no
			    vinil colorido / transparente, que é mais brilhante */}
			<div
				aria-hidden
				className="pointer-events-none absolute inset-0 rounded-full"
				style={{
					background: [
						`conic-gradient(from 35deg, transparent 0deg, rgba(255,255,255,${black ? 0.09 : 0.16 + clear * 0.1}) 38deg, transparent 80deg, transparent 180deg, rgba(255,255,255,${black ? 0.06 : 0.11 + clear * 0.08}) 218deg, transparent 262deg)`,
						`radial-gradient(circle at 32% 26%, rgba(255,255,255,${black ? 0.07 : 0.12}), transparent 45%)`,
					].join(","),
				}}
			/>
		</div>
	);
}

function CenterLabel({
	size,
	url,
	zoom = 1,
}: {
	size: string;
	url?: string;
	zoom?: number;
}) {
	return (
		<div
			className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
			style={{
				width: size,
				aspectRatio: "1",
				background: url
					? `url("${url.replaceAll('"', "%22")}") center / ${zoom > 1 ? `${zoom * 100}%` : "cover"}, #7a2d1d`
					: "radial-gradient(circle, #8a3a24, #5b2014)",
				boxShadow: "0 0 0 2px rgba(0,0,0,.55), inset 0 0 14px rgba(0,0,0,.45)",
			}}
		>
			{/* anel interno do selo + furo do eixo */}
			<div
				className="absolute inset-[12%] rounded-full"
				style={{ boxShadow: "inset 0 0 0 1px rgba(255,255,255,.18)" }}
			/>
			<div
				className="absolute left-1/2 top-1/2 h-[9%] w-[9%] -translate-x-1/2 -translate-y-1/2 rounded-full"
				style={{
					background: "#1b1b1b",
					boxShadow: "inset 0 1px 2px #000, 0 0 0 1.5px rgba(255,255,255,.35)",
				}}
			/>
		</div>
	);
}
