import {
	animated,
	easings,
	type SpringValue,
	to,
	useSpring,
} from "@react-spring/web";
import {
	AudioLines,
	ExternalLink,
	LoaderCircle,
	Paintbrush,
	Play,
	RotateCcw,
	X,
} from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { rgb } from "#/lib/color";
import { useRelease } from "#/lib/useRelease";
import { rpmOf } from "#/player/albumTracks";
import { type AlbumPlayer, useAlbumPlayer } from "#/player/useAlbumPlayer";
import type { CollectionItem, DiscogsRelease } from "#/services/discogs";
import { spotifySearchUrl, spotifyTrackUrl } from "#/services/spotify";
import { useArtwork } from "#/store/artwork";
import { artistOf } from "#/store/collectionView";
import { VinylDisc } from "../../turntable/VinylDisc";
import { formatText, ReleaseFacts } from "../ReleaseFacts";
import { CopyFields } from "./CopyFields";
import {
	AppearanceSummary,
	CustomizeSheet,
	type EditSlot,
	PRINTED,
} from "./CustomizeSheet";
import { type Basic, jitter, Sleeve, span, useCoverColor } from "./parts";
import { type RowGeo, rowPose } from "./row";

/*
 * Modal do disco: a capa sai da fileira de onde está (mesma pose, mesma
 * perspectiva), voa até a área da esquerda e vira um objeto 3D que se gira
 * arrastando — frente, verso, lombada, bordas. Ao lado, faixas e detalhes.
 * Tocar: o vinil desliza para fora pela boca da capa e gira enquanto a
 * prévia do Spotify toca.
 */

const FLIGHT = { tension: 130, friction: 22 };
/** Volta para a fileira: por tempo, sem passar do ponto (nada de tranco no pouso). */
const LANDING = { duration: 760, easing: easings.easeInOutCubic };
/** Música parada há tanto tempo: o disco volta para a capa (troca de faixa não). */
const DISC_BACK_MS = 1200;
const TURN = { tension: 170, friction: 26 };
const COAST = { tension: 60, friction: 20 };
const DISC = { tension: 70, friction: 18 }; // puxar o disco: devagar, sem quique
const IDLE = { rx: -8, ry: 26 }; // pose de descanso: mostra lombada e topo
const PLAYING = { rx: -6, ry: 8 }; // capa quase de frente, disco à direita
const DISC_OUT = 0.62; // quanto o disco sai (fração da capa)
const DEG_PER_PX = 0.4;

const clampX = (v: number) => Math.max(-85, Math.min(85, v));
/** Mesmo ângulo, dentro de [-180, 180) (para voltar pelo caminho curto). */
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

interface Props {
	item: CollectionItem;
	u: number;
	pos: SpringValue<number>;
	row: RowGeo;
	/** Retângulo do palco da fileira quando o modal abriu (origem do voo). */
	stage: DOMRect;
	reduced: boolean;
	onClosed: () => void;
}

export function AlbumModal({
	item,
	u,
	pos,
	row,
	stage,
	reduced,
	onClosed,
}: Props) {
	const b = item.basic_information;
	const artist = artistOf(item);
	const vary = jitter(item);
	const color = useCoverColor(b);
	const { release, error } = useRelease(b.id);

	const dialog = useRef<HTMLDivElement>(null);
	const viewer = useRef<HTMLDivElement>(null);
	const panel = useRef<HTMLElement>(null);
	const sheet = useRef<HTMLDivElement>(null);
	const [dest, setDest] = useState<{ x: number; y: number; M: number } | null>(
		null,
	);
	const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
	const closing = useRef(false);
	const [turned, setTurned] = useState(false);

	const [{ t }, flight] = useSpring(() => ({ t: 0, config: FLIGHT }));
	const [{ rx, ry }, spin] = useSpring(() => ({ ...IDLE, config: TURN }));

	const player = useAlbumPlayer(
		{
			artist: b.artists[0]?.name.replace(/\s\(\d+\)$/, "") ?? artist,
			artists: artist,
			title: b.title,
			year: b.year || undefined,
			discogsId: b.id,
		},
		release,
	);
	// disco fora enquanto há som; parou (pausa ou fim), volta para a capa
	const sounding = player.status === "playing" || player.status === "loading";
	const [playing, setPlaying] = useState(false);
	useEffect(() => {
		if (sounding) {
			setPlaying(true);
			return;
		}
		const id = window.setTimeout(() => setPlaying(false), DISC_BACK_MS);
		return () => window.clearTimeout(id);
	}, [sounding]);
	const art = useArtwork(b.id);
	/** Qual foto está sendo ajustada (a capa vira para mostrar aquele lado). */
	const [slot, setSlot] = useState<EditSlot | null>(null);
	// disco fora da capa enquanto toca (ou ajustando o miolo / a cor do vinil)
	const { o } = useSpring({
		o: playing || slot === "label" || slot === "vinyl" ? 1 : 0,
		config: DISC,
		immediate: reduced,
	});
	// ao começar a tocar, vira a capa para o disco aparecer saindo dela
	useEffect(() => {
		if (playing && !drag.current)
			spin.start({
				rx: PLAYING.rx,
				ry: ry.get() + wrap(PLAYING.ry - ry.get()),
			});
	}, [playing, spin, ry]);
	// ajustando as fotos: mostra a frente, o verso ou o disco
	useEffect(() => {
		if (!slot || drag.current) return;
		const pose = slot === "back" ? { rx: -6, ry: 180 } : PLAYING;
		spin.start({ rx: pose.rx, ry: ry.get() + wrap(pose.ry - ry.get()) });
	}, [slot, spin, ry]);

	// Onde a capa pousa: centro da área da esquerda (ou de cima, no celular).
	useLayoutEffect(() => {
		const measure = () => {
			const r = viewer.current?.getBoundingClientRect();
			if (!r) return;
			setVp({ w: window.innerWidth, h: window.innerHeight });
			setDest({
				x: r.left + r.width / 2,
				y: r.top + r.height / 2,
				// sobra espaço para girar (a diagonal) e para a dica embaixo
				M: Math.round(Math.max(140, Math.min(r.width, r.height - 40) * 0.66)),
			});
		};
		measure();
		window.addEventListener("resize", measure);
		return () => window.removeEventListener("resize", measure);
	}, []);

	useEffect(() => {
		if (dest && !closing.current) flight.start({ t: 1, immediate: reduced });
	}, [dest, flight, reduced]);

	useEffect(() => {
		dialog.current?.focus({ preventScroll: true });
	}, []);

	// Modal aberto: a página atrás não rola (senão a roda do mouse e o pan do
	// touch disputam com o giro da capa). A barra de rolagem some, então o
	// espaço dela vira padding — nada pula de lugar.
	useLayoutEffect(() => {
		const html = document.documentElement;
		const body = document.body;
		const gap = window.innerWidth - html.clientWidth;
		const before = {
			overflow: html.style.overflow,
			overscroll: html.style.overscrollBehavior,
			padding: body.style.paddingRight,
		};
		html.style.overflow = "hidden";
		html.style.overscrollBehavior = "none";
		if (gap > 0) body.style.paddingRight = `${gap}px`;
		return () => {
			html.style.overflow = before.overflow;
			html.style.overscrollBehavior = before.overscroll;
			body.style.paddingRight = before.padding;
		};
	}, []);

	const close = () => {
		if (closing.current) return;
		closing.current = true;
		player.stop(); // o disco volta para a capa enquanto ela voa de volta
		setPlaying(false);
		setSlot(null);
		spin.set({ ry: wrap(ry.get()) });
		flight.start({
			t: 0,
			immediate: reduced,
			config: LANDING,
			onRest: () => onClosed(),
		});
	};

	const turnBy = (dx: number, dy: number) => {
		setTurned(true);
		spin.start({ ry: ry.get() + dx, rx: clampX(rx.get() + dy) });
	};
	const resetTurn = () =>
		spin.start({
			rx: IDLE.rx,
			ry: ry.get() + wrap(IDLE.ry - ry.get()),
		});

	// Teclado: Esc fecha (primeiro o painel de personalizar); setas giram a
	// capa — menos quando o foco está num campo (o slider usa as setas).
	const live = useRef({ close, turnBy, player, slot });
	live.current = { close, turnBy, player, slot };
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const turns: Record<string, [number, number]> = {
				ArrowLeft: [-45, 0],
				ArrowRight: [45, 0],
				ArrowUp: [0, 25],
				ArrowDown: [0, -25],
			};
			const field = (e.target as HTMLElement | null)?.closest?.(
				"input, textarea, select, [role=tablist]",
			);
			if (e.key === "Escape") {
				e.preventDefault();
				if (live.current.slot) setSlot(null);
				else live.current.close();
			} else if (e.key in turns && !field) {
				e.preventDefault();
				live.current.turnBy(...turns[e.key]);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	// ── Girar arrastando (com inércia); clique no vazio fecha ──
	const drag = useRef<{
		x: number;
		y: number;
		rx: number;
		ry: number;
		moved: boolean;
		onSleeve: boolean;
		samples: Array<[number, number]>;
	} | null>(null);

	const onPointerDown = (e: React.PointerEvent) => {
		const target = e.target as HTMLElement;
		if (
			e.button !== 0 ||
			panel.current?.contains(target) ||
			sheet.current?.contains(target)
		)
			return;
		if (target.closest("button, a")) return;
		drag.current = {
			x: e.clientX,
			y: e.clientY,
			rx: rx.get(),
			ry: ry.get(),
			moved: false,
			onSleeve: !!target.closest("[data-sleeve]"),
			samples: [],
		};
	};

	const onPointerMove = (e: React.PointerEvent) => {
		const d = drag.current;
		if (!d) return;
		const dx = e.clientX - d.x;
		const dy = e.clientY - d.y;
		if (!d.moved) {
			if (Math.hypot(dx, dy) < 5) return;
			d.moved = true;
			dialog.current?.setPointerCapture(e.pointerId);
			setTurned(true);
		}
		const y = d.ry + dx * DEG_PER_PX;
		spin.start({
			ry: y,
			rx: clampX(d.rx - dy * DEG_PER_PX),
			immediate: true,
		});
		const now = performance.now();
		d.samples.push([now, y]);
		while (d.samples.length > 2 && now - d.samples[0][0] > 100)
			d.samples.shift();
	};

	const onPointerUp = () => {
		const d = drag.current;
		drag.current = null;
		if (!d) return;
		if (!d.moved) {
			// clique fora da capa: fecha o painel de personalizar, ou o modal
			if (d.onSleeve) return;
			if (slot) setSlot(null);
			else close();
			return;
		}
		const [t0, a0] = d.samples[0] ?? [0, 0];
		const [t1, a1] = d.samples[d.samples.length - 1] ?? [0, 0];
		const recent = performance.now() - t1 < 80 && t1 - t0 > 8;
		const v = recent ? (a1 - a0) / (t1 - t0) : 0; // graus por ms
		if (Math.abs(v) > 0.05)
			spin.start({
				ry: ry.get() + Math.max(-540, Math.min(540, v * 320)),
				config: { ...COAST, velocity: v },
			});
	};

	// ── Voo: da pose na fileira até o centro da área da capa ──
	const sx = stage.left + stage.width / 2;
	const sy = stage.top + stage.height / 2;
	const M = dest?.M ?? row.A;
	const k0 = row.A / M; // na fileira o disco é menor
	const ox = (e: number) => sx + ((dest?.x ?? sx) - sx) * e;
	const oy = (e: number) => sy + ((dest?.y ?? sy) - sy) * e;

	const transform = to(
		[t, pos, rx, ry, o],
		(e: number, p: number, x: number, y: number, out: number) => {
			const q = rowPose(u - p, row, vary);
			// com o disco para fora, o conjunto (capa + disco) encolhe e se
			// recentraliza: o meio dele fica ~0,23 da capa à direita do centro dela
			const s = (k0 + (1 - k0) * e) * (1 - 0.24 * out);
			const tx = ox(e) - vp.w / 2 + q.x * (1 - e) - M * 0.23 * out * e;
			const ty = oy(e) - vp.h / 2 + q.y * (1 - e);
			const tz = q.z * (1 - e) + Math.sin(Math.PI * e) * 90;
			return `translate3d(${tx}px, ${ty}px, ${tz}px) rotateX(${x * e}deg) rotateY(${q.rot + (y - q.rot) * e}deg) scale3d(${s}, ${s}, ${s})`;
		},
	);
	// mesma perspectiva da fileira no início; centrada na capa no fim
	const perspective = t.to((e) => `${row.P + (M * 4.2 - row.P) * e}px`);
	const perspectiveOrigin = t.to((e) => `${ox(e)}px ${oy(e)}px`);
	const panelIn = t.to((e) => span(e, 0.35, 1));

	return createPortal(
		<div
			ref={dialog}
			role="dialog"
			aria-modal="true"
			aria-label={`${b.title} — ${artist}`}
			tabIndex={-1}
			className="fixed inset-0 z-50 select-none overscroll-none outline-none"
			style={{ touchAction: "none" }}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerCancel={() => {
				drag.current = null;
			}}
			onDoubleClick={(e) => {
				if (!panel.current?.contains(e.target as Node)) resetTurn();
			}}
		>
			{/* fundo: tom da capa sobre o fundo do app, desfocando a fileira */}
			<animated.div
				className="absolute inset-0"
				style={{
					opacity: t,
					background: `radial-gradient(60% 70% at 28% 45%, ${rgb(color, 0.32)}, transparent 70%), color-mix(in srgb, var(--background) 86%, transparent)`,
					backdropFilter: "blur(10px)",
					WebkitBackdropFilter: "blur(10px)",
				}}
			/>

			<div className="absolute inset-0 grid grid-rows-[minmax(0,46%)_minmax(0,1fr)] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:grid-rows-1">
				{/* área da capa 3D */}
				<div
					ref={viewer}
					className="relative min-h-0 cursor-grab active:cursor-grabbing"
					style={{ touchAction: "none" }}
				>
					<animated.p
						className="t-caption pointer-events-none absolute inset-x-0 bottom-4 text-center"
						style={{
							opacity: panelIn.to((v) => (turned ? 0 : v)),
							transition: "opacity .4s",
						}}
					>
						Arraste para girar · clique duplo volta
					</animated.p>
				</div>

				{/* faixas e detalhes */}
				<animated.aside
					ref={panel}
					inert={!!slot}
					className={`thin-scroll min-h-0 select-text overflow-y-auto px-6 pb-12 pt-2 transition-[filter] duration-300 md:py-16 md:pl-4 md:pr-14 ${
						slot ? "blur-[3px] brightness-[.55]" : ""
					}`}
					style={{
						touchAction: "pan-y",
						overscrollBehavior: "contain",
						opacity: panelIn,
						transform: panelIn.to(
							(v) => `translate3d(${(1 - v) * 28}px, 0, 0)`,
						),
					}}
				>
					<Details
						b={b}
						artist={artist}
						release={release}
						error={error}
						player={player}
						onSlot={setSlot}
					/>
				</animated.aside>
			</div>

			{/* a capa voando / girando */}
			<animated.div
				className="pointer-events-none fixed inset-0"
				style={{ perspective, perspectiveOrigin }}
			>
				{dest && (
					<Sleeve
						item={item}
						size={M}
						thick={(row.T * M) / row.A}
						font={(row.font * M) / row.A}
						transform={transform}
						// a sombra de "objeto na mão" some ao pousar na fileira
						style={{ willChange: "transform", "--lift": t }}
						shadow
						complete
						openRight
						back={
							<BackCover
								b={b}
								artist={artist}
								release={release}
								photo={art.back}
								M={M}
							/>
						}
					>
						{/* o vinil mora dentro da capa e sai pela boca (lado direito) */}
						<animated.div
							className="absolute rounded-full"
							style={{
								left: M * 0.025,
								top: M * 0.025,
								width: M * 0.95,
								height: M * 0.95,
								pointerEvents: "auto",
								transform: o.to(
									(v) => `translate3d(${v * M * DISC_OUT}px, 0, 0)`,
								),
							}}
						>
							<VinylDisc
								labelUrl={art.label ?? (b.cover_image || b.thumb)}
								labelZoom={art.label ? art.labelZoom : undefined}
								vinyl={art.vinyl}
								seed={b.id}
								spinning={sounding} // trocando de faixa, já gira
								rpm={rpmOf(release)}
							/>
						</animated.div>
					</Sleeve>
				)}
			</animated.div>

			{slot && (
				<CustomizeSheet
					b={b}
					release={release}
					slot={slot}
					onSlot={setSlot}
					sheetRef={sheet}
				/>
			)}

			<animated.div
				className={`absolute right-3 top-3 flex gap-1 ${slot ? "md:hidden" : ""}`}
				style={{ opacity: t }}
			>
				{turned && (
					<IconButton label="Voltar a capa para a frente" onClick={resetTurn}>
						<RotateCcw className="h-4 w-4" />
					</IconButton>
				)}
				<IconButton label="Fechar" onClick={close}>
					<X className="h-5 w-5" />
				</IconButton>
			</animated.div>
		</div>,
		document.body,
	);
}

function IconButton({
	label,
	onClick,
	children,
}: {
	label: string;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			aria-label={label}
			title={label}
			onClick={onClick}
			className="rounded-full p-2 text-fg-2 hover:bg-hover hover:text-fg"
		>
			{children}
		</button>
	);
}

type Track = NonNullable<DiscogsRelease["tracklist"]>[number];

/** Soma "m:ss" das faixas (Discogs às vezes não informa a duração). */
function totalTime(tracks: Track[]) {
	let s = 0;
	for (const t of tracks) {
		const m = /^(\d+):(\d{2})$/.exec(t.duration ?? "");
		if (m) s += Number(m[1]) * 60 + Number(m[2]);
	}
	if (!s) return "";
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Details({
	b,
	artist,
	release,
	error,
	player,
	onSlot,
}: {
	b: Basic;
	artist: string;
	release: DiscogsRelease | null;
	error: string | null;
	player: AlbumPlayer;
	onSlot: (slot: EditSlot | null) => void;
}) {
	const tracks = release?.tracklist ?? [];
	const playable = tracks.filter((t) => (t.type_ ?? "track") === "track");
	const total = totalTime(playable);
	const label = (release?.labels ?? b.labels)?.[0]?.name;
	const meta = [
		release?.released?.slice(0, 4) || b.year || "",
		label,
		formatText(release?.formats ?? b.formats),
	].filter(Boolean);
	const pill =
		"inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[0.8125rem] hover:bg-hover";
	let k = -1; // índice da faixa tocável (sem os títulos de lado)

	return (
		<div className="max-w-xl space-y-8">
			<header>
				<p className="t-caption">{artist}</p>
				<h2 className="t-display mt-1">{b.title}</h2>
				<p className="t-meta mt-2">{meta.join(" · ")}</p>
				<div className="mt-4 flex flex-wrap items-center gap-2">
					<PlayButton player={player} artist={artist} title={b.title} />
					<a
						href={`https://www.discogs.com/release/${b.id}`}
						target="_blank"
						rel="noreferrer"
						className={pill}
					>
						Discogs <ExternalLink className="h-3.5 w-3.5" />
					</a>
					<a
						href={player.albumUrl ?? spotifySearchUrl(artist, b.title)}
						target="_blank"
						rel="noreferrer"
						className={pill}
						title="Ouvir o álbum inteiro no Spotify"
					>
						Spotify <ExternalLink className="h-3.5 w-3.5" />
					</a>
					<button
						type="button"
						onClick={() => onSlot("vinyl")}
						className={pill}
						title="Capa, contracapa, miolo e cor do vinil"
					>
						<Paintbrush className="h-3.5 w-3.5" /> Personalizar
					</button>
				</div>
				<SpotifyPlayer player={player} artist={artist} />
			</header>

			<section>
				<h3 className="t-caption mb-3 flex justify-between">
					<span>Faixas</span>
					{total && <span className="tabular-nums">{total}</span>}
				</h3>
				{error && <p className="t-meta text-accent">{error}</p>}
				{!release && !error && <p className="t-meta">Carregando faixas…</p>}
				{release && playable.length === 0 && (
					<p className="t-meta">O Discogs não tem a lista de faixas.</p>
				)}
				{playable.length > 0 && (
					<ol>
						{tracks.map((t, i) => {
							const type = t.type_ ?? "track";
							if (type === "heading")
								return (
									<li
										// biome-ignore lint/suspicious/noArrayIndexKey: posições do Discogs podem repetir
										key={`h-${i}`}
										className="t-caption pb-1 pt-4 first:pt-0"
									>
										{t.title}
									</li>
								);
							if (type !== "track") return null;
							k += 1;
							const index = k;
							const found =
								player.lookup === "ready" && !!player.tracks[index]?.spotify;
							const missing = player.lookup === "ready" && !found;
							const isCurrent = player.current === index;
							const isPlaying = isCurrent && player.status === "playing";
							return (
								<li
									// biome-ignore lint/suspicious/noArrayIndexKey: posições do Discogs podem repetir
									key={`${t.position}-${i}`}
									className="fade-up border-b border-line/60"
									style={{ animationDelay: `${Math.min(i, 14) * 30}ms` }}
								>
									<button
										type="button"
										disabled={!found}
										onClick={() => player.select(index)}
										title={
											found
												? "Tocar no player do Spotify"
												: missing
													? player.albumMode
														? "Escolha a faixa no player do Spotify"
														: "Não encontrada no Spotify"
													: undefined
										}
										className={`group flex w-full gap-3 py-2 text-left text-[0.875rem] ${
											found
												? "cursor-pointer hover:bg-hover/60"
												: "cursor-default"
										} ${isCurrent ? "text-gold" : ""}`}
									>
										<span className="flex w-8 shrink-0 items-center tabular-nums text-fg-3">
											{isPlaying ? (
												<AudioLines className="h-3.5 w-3.5 animate-pulse text-gold" />
											) : found ? (
												<>
													<span className="group-hover:hidden">
														{t.position}
													</span>
													<Play className="hidden h-3.5 w-3.5 group-hover:block" />
												</>
											) : (
												t.position
											)}
										</span>
										<span
											className={`flex-1 ${missing && !player.albumMode ? "text-fg-3" : ""}`}
										>
											{t.title}
										</span>
										<span className="tabular-nums text-fg-3">{t.duration}</span>
									</button>
								</li>
							);
						})}
					</ol>
				)}
			</section>

			<section>
				<h3 className="t-caption mb-2">Aparência</h3>
				<AppearanceSummary b={b} release={release} onSlot={onSlot} />
			</section>

			<section>
				<h3 className="t-caption mb-3">Sua cópia</h3>
				<CopyFields b={b} />
			</section>

			<section>
				<h3 className="t-caption mb-3">Detalhes</h3>
				<ReleaseFacts basic={b} release={release} />
			</section>
		</div>
	);
}

/** Enquanto procura, ou quando não achou: o motivo (e a busca no Spotify). */
function PlayButton({
	player,
	artist,
	title,
}: {
	player: AlbumPlayer;
	artist: string;
	title: string;
}) {
	const base =
		"inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[0.8125rem] font-bold";
	if (player.lookup === "searching")
		return (
			<button
				type="button"
				className={`${base} bg-fg text-bg opacity-50`}
				disabled
			>
				<LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Procurando no
				Spotify…
			</button>
		);
	if (player.lookup === "not-found")
		return (
			<a
				href={spotifySearchUrl(artist, title)}
				target="_blank"
				rel="noreferrer"
				className={`${base} border border-line hover:bg-hover`}
			>
				Não achei no Spotify · buscar lá{" "}
				<ExternalLink className="h-3.5 w-3.5" />
			</a>
		);
	// achou: quem toca é o player do Spotify, logo abaixo
	return null;
}

/**
 * O player oficial do Spotify (a faixa, ou o álbum inteiro). O play é nele:
 * sem login no Spotify toca a prévia de 30 s; logado, a música inteira.
 */
function SpotifyPlayer({
	player,
	artist,
}: {
	player: AlbumPlayer;
	artist: string;
}) {
	if (!player.embedSrc) return null;
	const track =
		player.current === null ? undefined : player.tracks[player.current];
	return (
		<div className="mt-4">
			<iframe
				ref={player.frame}
				title="Player do Spotify"
				src={player.embedSrc}
				width="100%"
				height={player.embedHeight}
				allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
				className="block rounded-xl border-0"
			/>
			<p className="t-meta mt-2">
				{player.albumMode
					? "Não achei as faixas uma a uma — escolha a faixa no player. "
					: "Sem login no Spotify, o player toca uma prévia de 30 s. "}
				<a
					href={
						track
							? spotifyTrackUrl(artist, track)
							: (player.albumUrl ?? player.embedSrc.replace("/embed", ""))
					}
					target="_blank"
					rel="noreferrer"
					className="inline-flex items-center gap-1 text-fg underline-offset-2 hover:underline"
				>
					Ouvir inteira no Spotify <ExternalLink className="h-3 w-3" />
				</a>
			</p>
		</div>
	);
}

/**
 * Verso da capa: a foto escolhida no ajuste, ou a do verso que o Discogs
 * tiver; senão um verso "impresso", com artista, título e faixas.
 */
function BackCover({
	b,
	artist,
	release,
	photo: chosen,
	M,
}: {
	b: Basic;
	artist: string;
	release: DiscogsRelease | null;
	photo?: string;
	M: number;
}) {
	const photo =
		chosen === PRINTED
			? undefined
			: (chosen ?? release?.images?.find((i) => i.type === "secondary")?.uri);
	if (photo)
		return (
			<img
				src={photo}
				alt=""
				draggable={false}
				referrerPolicy="no-referrer"
				className="absolute inset-0 h-full w-full object-cover"
			/>
		);
	const tracks = (release?.tracklist ?? []).filter(
		(t) => (t.type_ ?? "track") === "track",
	);
	const labels = release?.labels ?? b.labels ?? [];
	return (
		<div
			className="absolute inset-0 flex flex-col text-white/85"
			style={{ padding: M * 0.07, fontSize: Math.max(5, M * 0.022) }}
		>
			<p className="uppercase tracking-[0.2em] opacity-70">{artist}</p>
			<p
				className="font-serif font-bold"
				style={{ fontSize: "1.9em", lineHeight: 1.1 }}
			>
				{b.title}
			</p>
			<ol className="mt-[6%] columns-2 gap-x-[8%]" style={{ lineHeight: 1.55 }}>
				{tracks.map((t, i) => (
					<li
						// biome-ignore lint/suspicious/noArrayIndexKey: posições do Discogs podem repetir
						key={`${t.position}-${i}`}
						className="break-inside-avoid truncate"
					>
						<span className="opacity-50">{t.position}</span> {t.title}
					</li>
				))}
			</ol>
			<p className="mt-auto uppercase tracking-[0.14em] opacity-50">
				{[labels[0]?.name, labels[0]?.catno, b.year || ""]
					.filter(Boolean)
					.join(" · ")}
			</p>
		</div>
	);
}
