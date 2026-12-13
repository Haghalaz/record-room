import { Check, Droplets, Palette, Sparkles } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import type { CollectionItem } from "#/services/discogs";
import { getArtwork, useAllArtwork } from "#/store/artwork";
import { artistOf } from "#/store/collectionView";
import { VinylDisc } from "../turntable/VinylDisc";
import { pct } from "./stats";
import { hasEffect, type VinylColor, vinylColorOf } from "./vinylColor";

/*
 * Discos coloridos: quantos não são pretos, de que cores (famílias
 * clicáveis, que filtram a página) e uma prateleira com cada um desenhado
 * como vinil — com a cor da personalização ou a que o Discogs descreve.
 */

const SHELF_STEP = 36;

export function ColoredVinyls({
	items,
	picked,
	onPick,
}: {
	items: CollectionItem[];
	picked?: string;
	onPick: (family: string) => void;
}) {
	const [shown, setShown] = useState(SHELF_STEP);
	const [hover, setHover] = useState<number | null>(null);

	const artwork = useAllArtwork(); // cor mudada no app: recalcula
	// biome-ignore lint/correctness/useExhaustiveDependencies: vinylColorOf lê a personalização
	const data = useMemo(() => {
		const list = items
			.map((i) => ({ i, v: vinylColorOf(i) }))
			.filter((x): x is { i: CollectionItem; v: VinylColor } => !!x.v);
		const families = new Map<string, { n: number; swatch: string }>();
		for (const { v } of list) {
			const f = families.get(v.family);
			if (f) f.n++;
			else families.set(v.family, { n: 1, swatch: v.swatch });
		}
		return {
			list,
			families: [...families.entries()].sort((a, b) => b[1].n - a[1].n),
			clear: list.filter(({ v }) => v.style.clear >= 0.3).length,
			effect: list.filter(({ v }) => hasEffect(v)).length,
			custom: list.filter(({ v }) => v.source === "custom").length,
		};
	}, [items, artwork]);

	const total = items.length;
	const n = data.list.length;

	if (!n)
		return (
			<div className="flex flex-col items-center gap-2 py-8 text-center">
				<Palette className="h-6 w-6 text-fg-3" />
				<p className="text-[0.875rem]">Nenhum disco colorido por aqui.</p>
				<p className="t-meta max-w-md text-[0.75rem] leading-relaxed">
					A cor vem do que o Discogs descreve no formato ("Red", "Clear",
					"Splatter"…) ou da sua personalização: abra o disco → Personalizar →
					Vinil.
				</p>
			</div>
		);

	return (
		<div className="grid gap-6 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-8">
			{/* números */}
			<div>
				<p className="text-[2.75rem] font-bold leading-none tracking-[-0.03em]">
					{pct(n, total)}
				</p>
				<p className="t-meta mt-1.5 text-[0.75rem]">
					{n} de {total} {total === 1 ? "disco" : "discos"} não{" "}
					{n === 1 ? "é preto" : "são pretos"}
				</p>

				{/* composição: cada família na sua cor, os pretos no fim */}
				<div className="mt-4 flex h-2.5 gap-[2px] overflow-hidden rounded-full">
					{data.families.map(([name, f]) => (
						<span
							key={name}
							title={`${name}: ${f.n}`}
							className="h-full first:rounded-l-full"
							style={{ width: `${(f.n / total) * 100}%`, background: f.swatch }}
						/>
					))}
					<span
						title={`Pretos: ${total - n}`}
						className="h-full flex-1 rounded-r-full bg-elevated"
					/>
				</div>

				<ul className="mt-5 space-y-2 text-[0.8125rem]">
					<Fact
						icon={<Droplets className="h-3.5 w-3.5" />}
						label="Transparentes ou translúcidos"
						value={data.clear}
					/>
					<Fact
						icon={<Sparkles className="h-3.5 w-3.5" />}
						label="Com efeito (respingos, mármore…)"
						value={data.effect}
					/>
					<Fact
						icon={<Palette className="h-3.5 w-3.5" />}
						label="Cor definida por você no app"
						value={data.custom}
					/>
				</ul>
			</div>

			<div className="min-w-0">
				{/* famílias: filtram a página */}
				<div className="flex flex-wrap gap-1.5">
					{data.families.map(([name, f]) => {
						const on = picked === name;
						return (
							<button
								key={name}
								type="button"
								aria-pressed={on}
								onClick={() => onPick(name)}
								className={`inline-flex items-center gap-2 rounded-full border py-1 pl-1.5 pr-3 text-[0.8125rem] transition-colors ${
									on
										? "border-gold bg-gold/10"
										: "border-line text-fg-2 hover:bg-hover hover:text-fg"
								}`}
							>
								<span
									className="h-4 w-4 rounded-full ring-1 ring-black/20"
									style={{ background: f.swatch }}
								/>
								{name}
								<span className="text-[0.75rem] tabular-nums text-fg-3">
									{f.n}
								</span>
								{on && <Check className="h-3.5 w-3.5 text-gold" />}
							</button>
						);
					})}
				</div>

				{/* a prateleira: cada disco desenhado com a sua cor */}
				<ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-x-2 gap-y-3">
					{data.list.slice(0, shown).map(({ i, v }) => {
						const b = i.basic_information;
						const art = getArtwork(b.id);
						const label = art.label ?? (b.cover_image || b.thumb);
						return (
							<li key={i.instance_id}>
								<a
									href={`https://www.discogs.com/release/${b.id}`}
									target="_blank"
									rel="noreferrer"
									title={`${artistOf(i)} — ${b.title}\n${
										v.source === "custom"
											? "Cor personalizada no app"
											: `Discogs: ${v.text ?? v.family}`
									}`}
									onMouseEnter={() => setHover(i.instance_id)}
									onMouseLeave={() => setHover(null)}
									className="group block"
								>
									<span className="mx-auto block aspect-square w-full max-w-[64px] transition-transform duration-300 group-hover:-translate-y-1">
										<VinylDisc
											mini
											labelUrl={label}
											labelZoom={art.label ? art.labelZoom : undefined}
											vinyl={v.style}
											seed={b.id}
											spinning={hover === i.instance_id}
											rpm={33}
										/>
									</span>
									<span className="mt-1.5 block truncate text-center text-[0.625rem] text-fg-3 group-hover:text-fg-2">
										{b.title}
									</span>
								</a>
							</li>
						);
					})}
				</ul>
				{n > shown && (
					<button
						type="button"
						onClick={() => setShown((s) => s + SHELF_STEP * 2)}
						className="t-meta mt-3 text-[0.75rem] hover:text-fg"
					>
						Mostrar mais ({n - shown})
					</button>
				)}
			</div>
		</div>
	);
}

function Fact({
	icon,
	label,
	value,
}: {
	icon: ReactNode;
	label: string;
	value: number;
}) {
	return (
		<li className="flex items-center gap-2.5 text-fg-2">
			<span className="text-fg-3">{icon}</span>
			<span className="min-w-0 flex-1">{label}</span>
			<span className="tabular-nums text-fg">{value}</span>
		</li>
	);
}
