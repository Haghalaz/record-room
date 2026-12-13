import { animated, useSpring } from "@react-spring/web";
import { useEffect, useMemo, useRef, useState } from "react";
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
}

export function VinylCarousel({ items }: Props) {
	const reduced = useReducedMotion();
	const stage = useRef<HTMLDivElement>(null);
	const [box, setBox] = useState({ w: 900, h: 640 });
	const len = items.length;
	const row = useMemo(() => rowGeometry(box.w, box.h), [box.w, box.h]);

	// Posição contínua e "não normalizada": passa do fim e volta ao começo.
	const [c, setC] = useState(0);
	const target = useRef(0);
	// disco aberto no modal (some da fileira enquanto isso) e de onde ele saiu
	const [opened, setOpened] = useState<{ u: number; stage: DOMRect } | null>(
		null,
	);

	const [{ pos }, api] = useSpring(() => ({
		pos: 0,
		config: SPIN,
		onChange: (r) => setC(Math.round(r.value.pos)),
	}));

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

	const spin = (to: number, velocity?: number) => {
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
	const live = useRef({ spin, reduced });
	live.current = { spin, reduced };

	useEffect(() => {
		const el = stage.current;
		if (!el) return;
		let idle = 0;
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
			const px = raw * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
			if (Math.abs(px) < 1) return;
			target.current += Math.max(-3, Math.min(3, px / 100));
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

	const index = mod(c, len);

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
			jump(c + ((e.key === "Home" ? 0 : len - 1) - index));
		} else if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			open(c);
		}
	};

	const current = items[index];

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

	const albums = [];
	for (let k = -row.side; k <= row.side; k++) {
		const u = c + k;
		albums.push(
			<RowAlbum
				key={u}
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
						isolation: f.to((v) => (v > 0 ? "isolate" : "auto")),
						opacity: f.to((v) => 1 - 0.72 * v),
						transform: f.to((v) => (v > 0 ? `scale(${1 + 0.04 * v})` : "none")),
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
