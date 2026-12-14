import { animated, easings, to, useSpring } from "@react-spring/web";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "#/player/useReducedMotion";
import type { CollectionItem } from "#/services/discogs";
import { artistOf } from "#/store/collectionView";
import { AlbumModal } from "./carousel/AlbumModal";
import { mod } from "./carousel/parts";
import { RowAlbum, rowGeometry } from "./carousel/row";

/*
 * Carrossel da coleção: uma fileira 3D de capas inclinadas, bem juntas, com
 * espessura e lombada visíveis; o selecionado vira de frente e se destaca.
 * Clicar numa capa a seleciona; clicar no selecionado (ou Enter) abre o modal
 * do disco: a capa voa para lá em 3D (dá para girá-la), com faixas e detalhes.
 *
 * A posição é uma mola contínua: roda do mouse/trackpad e arrasto movem
 * direto, com inércia, e só no fim encaixam num disco.
 */

const SPIN = { tension: 210, friction: 30 };
const COAST = { tension: 110, friction: 24 };
const OPEN = { tension: 150, friction: 22 };

interface Props {
	items: CollectionItem[];
	infinite?: boolean;
}

export function VinylCarousel({ items: source, infinite = true }: Props) {
	const reduced = useReducedMotion();
	/*
	 * Troca de ordem animada: a fileira desce e some com a ordem antiga, a
	 * ordem muda enquanto ela está invisível (o selecionado continua o mesmo)
	 * e ela volta subindo. Coleção recarregada (outro tamanho) troca direto.
	 */
	const [items, setItems] = useState(source);
	const [{ s: swapping }, swap] = useSpring(() => ({ s: 0 }));
	// biome-ignore lint/correctness/useExhaustiveDependencies: só reage a uma lista nova vinda de fora
	useEffect(() => {
		if (source === items) return;
		// mesma ordem (ex.: só um ano mudou): troca sem animar
		const same = source.every(
			(i, k) => i.instance_id === items[k]?.instance_id,
		);
		if (reduced || same || source.length !== items.length) {
			setItems(source);
			return;
		}
		swap.start({
			s: 1,
			config: { duration: 170, easing: easings.easeInCubic },
			onRest: (res) => {
				if (!res.finished) return; // outra troca chegou no meio
				setItems(source);
				swap.start({ s: 0, config: { tension: 190, friction: 24 } });
			},
		});
	}, [source]);
	const stage = useRef<HTMLDivElement>(null);
	const [box, setBox] = useState({ w: 900, h: 640 });
	const len = items.length;
	/** Sem infinito, a posição fica entre o primeiro e o último disco. */
	const limit = (u: number) =>
		infinite ? u : Math.max(0, Math.min(len - 1, u));
	const row = useMemo(() => rowGeometry(box.w, box.h), [box.w, box.h]);

	// Posição contínua e "não normalizada": passa do fim e volta ao começo.
	const [c, setC] = useState(0);
	const target = useRef(0);
	// disco aberto no modal (some da fileira enquanto isso) e de onde ele saiu
	const [opened, setOpened] = useState<{ u: number; stage: DOMRect } | null>(
		null,
	);

	/*
	 * Nitidez das capas: cada disco que entra na fileira nasce na ponta
	 * (pequeno, bem inclinado) e já em movimento. O Chrome escolhe ali a
	 * resolução da camada e, com a escala mudando a cada quadro, não
	 * recalcula — a capa chega ao centro borrada (no celular, bem visível).
	 * As capas que nascem paradas, como as do primeiro render, saem nítidas.
	 * Então: anota quem nasceu em movimento e, quando a fileira para, recria
	 * só esses no mesmo lugar (camada nova, desenhada já parada).
	 */
	const movingNow = useRef(false);
	const settle = useRef(0);
	const bornMoving = useRef(new Set<number>());
	const [generation, setGeneration] = useState<Record<number, number>>({});
	const moving = () => {
		movingNow.current = true;
		clearTimeout(settle.current);
		settle.current = window.setTimeout(() => {
			movingNow.current = false;
			const born = bornMoving.current;
			if (!born.size) return;
			bornMoving.current = new Set();
			setGeneration((g) => {
				const next: Record<number, number> = {};
				for (const u of born) next[u] = (g[u] ?? 0) + 1;
				return next;
			});
		}, 220);
	};

	const [{ pos }, api] = useSpring(() => ({
		pos: 0,
		config: SPIN,
		onChange: (r) => {
			moving();
			setC(Math.round(r.value.pos));
		},
	}));
	useEffect(() => () => clearTimeout(settle.current), []);

	const { f } = useSpring({
		f: opened === null ? 0 : 1,
		config: OPEN,
		immediate: reduced,
	});

	useEffect(() => {
		const el = stage.current;
		if (!el) return;
		const ro = new ResizeObserver(([e]) =>
			setBox({
				w: Math.round(e.contentRect.width),
				h: Math.round(e.contentRect.height),
			}),
		);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	const spin = (raw: number, velocity?: number) => {
		const to = limit(raw);
		target.current = to;
		api.start({
			pos: to,
			immediate: reduced,
			config: velocity === undefined ? SPIN : { ...COAST, velocity },
		});
	};

	/** Saltos longos (Home/End) não percorrem a coleção inteira. */
	const jump = (to: number) => {
		const from = pos.get();
		if (!reduced && Math.abs(to - from) > 12)
			api.set({ pos: to - Math.sign(to - from) * 8 });
		spin(to);
	};

	const open = (u: number) => {
		const r = stage.current?.getBoundingClientRect();
		if (!r) return;
		spin(u); // garante o disco no lugar do selecionado enquanto ele sai
		setOpened({ u, stage: r });
	};

	// Handlers nativos (roda não-passiva) leem sempre o estado mais recente.
	const live = useRef({ spin, reduced, limit });
	live.current = { spin, reduced, limit };

	useEffect(() => {
		const el = stage.current;
		if (!el) return;
		let idle = 0;
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
			const px = raw * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
			if (Math.abs(px) < 1) return;
			target.current = live.current.limit(
				target.current + Math.max(-3, Math.min(3, px / 100)),
			);
			api.start({
				pos: target.current,
				config: SPIN,
				immediate: live.current.reduced,
			});
			clearTimeout(idle);
			idle = window.setTimeout(
				() => live.current.spin(Math.round(target.current)),
				140,
			);
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => {
			el.removeEventListener("wheel", onWheel);
			clearTimeout(idle);
		};
	}, [api]);

	// ── Arrasto horizontal, com inércia ──
	const drag = useRef<{
		x: number;
		y: number;
		moved: boolean;
		samples: Array<[number, number]>;
	} | null>(null);

	const onPointerDown = (e: React.PointerEvent) => {
		if (e.button !== 0) return;
		drag.current = { x: e.clientX, y: e.clientY, moved: false, samples: [] };
	};

	const onPointerMove = (e: React.PointerEvent) => {
		const d = drag.current;
		if (!d) return;
		if (!d.moved) {
			if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
			d.moved = true;
			stage.current?.setPointerCapture(e.pointerId);
			target.current = pos.get();
		}
		target.current -= (e.clientX - d.x) / row.SP;
		// sem infinito: passa um pouco das pontas (elástico) e volta ao soltar
		if (!infinite)
			target.current = Math.max(-0.4, Math.min(len - 0.6, target.current));
		d.x = e.clientX;
		api.start({ pos: target.current, immediate: true });
		const now = performance.now();
		d.samples.push([now, target.current]);
		while (d.samples.length > 2 && now - d.samples[0][0] > 100)
			d.samples.shift();
	};

	const onPointerUp = (e: React.PointerEvent) => {
		const d = drag.current;
		drag.current = null;
		if (!d) return;
		if (!d.moved) return onTap(e.clientX, e.clientY);
		const [t0, p0] = d.samples[0] ?? [0, 0];
		const [t1, p1] = d.samples[d.samples.length - 1] ?? [0, 0];
		const recent = performance.now() - t1 < 80 && t1 - t0 > 8;
		const v = recent ? (p1 - p0) / (t1 - t0) : 0; // discos por ms
		const coast = Math.max(-30, Math.min(30, v * 180));
		spin(Math.round(target.current + coast), v);
	};

	const onPointerCancel = () => {
		const d = drag.current;
		drag.current = null;
		if (d?.moved) spin(Math.round(target.current));
	};

	const onTap = (x: number, y: number) => {
		// o navegador sabe qual face 3D está por cima
		const hit = document
			.elementFromPoint(x, y)
			?.closest<HTMLElement>("[data-u]")?.dataset.u;
		if (hit !== undefined) {
			const u = Number(hit);
			return u === c ? open(u) : spin(u); // 1º clique seleciona, 2º abre
		}
		// clique no título abre o selecionado
		const r = stage.current?.getBoundingClientRect();
		if (!r) return;
		const dx = x - (r.left + r.width / 2);
		const dy = y - (r.top + r.height / 2);
		if (Math.abs(dy - row.labelY) < 32 && Math.abs(dx) < 200) open(c);
	};

	const index = infinite ? mod(c, len) : limit(c);

	const onKeyDown = (e: React.KeyboardEvent) => {
		const base = Math.round(target.current);
		const steps: Record<string, number> = {
			ArrowRight: 1,
			ArrowDown: 1,
			ArrowLeft: -1,
			ArrowUp: -1,
			PageDown: 10,
			PageUp: -10,
		};
		if (e.key in steps) {
			e.preventDefault();
			spin(base + steps[e.key]);
		} else if (e.key === "Home" || e.key === "End") {
			e.preventDefault();
			const end = e.key === "Home" ? 0 : len - 1;
			jump(infinite ? c + (end - index) : end);
		} else if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			open(c);
		}
	};

	const current = items[index];

	/*
	 * Mudou a ordem (ou ligou/desligou o infinito): o disco selecionado
	 * continua selecionado, no lugar novo dele — sem animar a fileira inteira.
	 */
	const selectedId = useRef<number | undefined>(undefined);
	const lastOrder = useRef({ items, infinite });
	useLayoutEffect(() => {
		const prev = lastOrder.current;
		lastOrder.current = { items, infinite };
		if (prev.items === items && prev.infinite === infinite) return;
		const found = items.findIndex((i) => i.instance_id === selectedId.current);
		const at = found >= 0 ? found : 0;
		const now = Math.round(pos.get());
		const u = infinite ? now - mod(now, len) + at : at;
		target.current = u;
		api.set({ pos: u });
		setC(u);
	}, [items, infinite, len, api, pos]);
	// guardado só depois do efeito acima: no render da troca, `current` já
	// aponta para a lista nova (o disco errado)
	useEffect(() => {
		selectedId.current = current?.instance_id;
	});

	// Pré-carrega a capa grande do selecionado (quando a fileira para nele).
	useEffect(() => {
		const src = current?.basic_information.cover_image;
		if (!src) return;
		const t = window.setTimeout(() => {
			const img = new Image();
			img.referrerPolicy = "no-referrer";
			img.src = src;
		}, 200);
		return () => window.clearTimeout(t);
	}, [current]);

	// quem entrou na fileira agora, com ela em movimento, será recriado ao parar
	const rendered = useRef(new Set<number>());
	useLayoutEffect(() => {
		const now = new Set<number>();
		for (let k = -row.side; k <= row.side; k++) now.add(c + k);
		if (movingNow.current)
			for (const u of now)
				if (!rendered.current.has(u)) bornMoving.current.add(u);
		rendered.current = now;
	});

	const albums = [];
	for (let k = -row.side; k <= row.side; k++) {
		const u = c + k;
		if (!infinite && (u < 0 || u >= len)) continue; // nada antes do 1º nem depois do último
		albums.push(
			<RowAlbum
				key={`${u}:${generation[u] ?? 0}`}
				item={items[mod(u, len)]}
				u={u}
				g={row}
				pos={pos}
				hidden={opened?.u === u}
			/>,
		);
	}

	const b = current?.basic_information;

	return (
		<>
			<div
				ref={stage}
				role="slider"
				aria-roledescription="carrossel de discos"
				aria-label="Sua coleção"
				aria-valuemin={1}
				aria-valuemax={len}
				aria-valuenow={index + 1}
				aria-valuetext={b ? `${b.title}, ${index + 1} de ${len}` : undefined}
				tabIndex={0}
				onKeyDown={onKeyDown}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
				onPointerCancel={onPointerCancel}
				className="relative min-h-[320px] flex-1 cursor-grab select-none overflow-hidden outline-none active:cursor-grabbing"
				style={{
					touchAction: "none",
					background:
						"radial-gradient(closest-side at 50% 50%, var(--shelf-glow), transparent)",
				}}
			>
				{/* fileira (decorativa para leitores de tela: o slider já diz o disco) */}
				<animated.div
					aria-hidden
					className="absolute inset-0"
					style={{
						isolation: to([f, swapping], (v, w) =>
							v > 0 || w > 0 ? "isolate" : "auto",
						),
						opacity: to([f, swapping], (v, w) => (1 - 0.72 * v) * (1 - w)),
						transform: to([f, swapping], (v, w) =>
							v > 0 || w > 0
								? `translate3d(0, ${w * 26}px, 0) scale(${1 + 0.04 * v - 0.03 * w})`
								: "none",
						),
					}}
				>
					<div
						className="absolute inset-0"
						style={{ perspective: `${row.P}px` }}
					>
						{/* chão: sombra de contato da fileira */}
						<div
							className="pointer-events-none absolute left-0 right-0 top-1/2"
							style={{
								height: row.A * 0.16,
								marginTop: row.floorY - row.A * 0.06,
								background:
									"radial-gradient(50% 50% at 50% 40%, var(--scrim), transparent)",
								opacity: 0.55,
							}}
						/>
						<div
							className="absolute inset-0"
							style={{ transformStyle: "preserve-3d" }}
						>
							{albums}
						</div>
					</div>
				</animated.div>

				{/* o selecionado, abaixo da fileira */}
				<animated.div
					className="pointer-events-none absolute left-1/2 top-1/2 text-center"
					style={{
						width: Math.min(box.w - 40, 440),
						transform: `translate(-50%, -50%) translateY(${row.labelY}px)`,
						opacity: f.to((v) => 1 - v),
					}}
				>
					{b && current && (
						<div key={current.instance_id} className="fade-up w-full">
							<h2 className="line-clamp-2 font-serif text-xl font-bold leading-tight">
								{b.title}
							</h2>
							<p className="t-meta mt-1 truncate">
								{artistOf(current)}
								{b.year ? ` · ${b.year}` : ""}
							</p>
						</div>
					)}
				</animated.div>
			</div>

			{/* fora do palco na árvore do React: eventos do modal não chegam à fileira */}
			{opened && (
				<AlbumModal
					key={opened.u}
					item={items[mod(opened.u, len)]}
					u={opened.u}
					pos={pos}
					row={row}
					stage={opened.stage}
					reduced={reduced}
					onClosed={() => {
						setOpened(null);
						stage.current?.focus({ preventScroll: true });
					}}
				/>
			)}
		</>
	);
}
