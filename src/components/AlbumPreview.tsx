import { useEffect, useState } from "react";
import type { DiscogsImage } from "#/services/discogs";
import { VinylPreview } from "./VinylPreview";

interface Props {
	releaseId: number;
	title: string;
	images: DiscogsImage[];
	/** Capa usada quando o release não tem imagens. */
	fallbackFront?: string;
}

type Choice = { front?: string; back?: string };

const storageKey = (id: number) => `album.cover.${id}`;

function loadChoice(id: number): Choice {
	try {
		return JSON.parse(localStorage.getItem(storageKey(id)) ?? "{}") as Choice;
	} catch {
		return {};
	}
}

/** Preview do disco + ajuste de qual imagem do Discogs é capa e contracapa. */
export function AlbumPreview({
	releaseId,
	title,
	images,
	fallbackFront,
}: Props) {
	const [open, setOpen] = useState(false);
	const [choice, setChoice] = useState<Choice>(() => loadChoice(releaseId));

	// Troca de disco: recarrega a escolha salva daquele release.
	useEffect(() => setChoice(loadChoice(releaseId)), [releaseId]);

	const uris = images.map((i) => i.uri);
	const valid = (u?: string) => (u && uris.includes(u) ? u : undefined);
	const front =
		valid(choice.front) ??
		images.find((i) => i.type === "primary")?.uri ??
		images[0]?.uri ??
		fallbackFront;
	const back =
		valid(choice.back) ??
		images.find((i) => i.type === "secondary" && i.uri !== front)?.uri;

	const pick = (side: keyof Choice, uri: string) => {
		const next = { ...choice, [side]: uri };
		setChoice(next);
		localStorage.setItem(storageKey(releaseId), JSON.stringify(next));
	};

	const reset = () => {
		setChoice({});
		localStorage.removeItem(storageKey(releaseId));
	};

	return (
		<div>
			<VinylPreview front={front} back={back} title={title} />
			<p className="mt-2 text-sm text-fg-2">{title}</p>

			{images.length > 1 && (
				<button
					type="button"
					className="mt-1 text-sm underline"
					onClick={() => setOpen((o) => !o)}
				>
					{open ? "Fechar ajuste" : "Ajustar imagens"}
				</button>
			)}

			{open && (
				<div className="mt-3 max-w-xl space-y-4">
					{(["front", "back"] as const).map((side) => {
						const selected = side === "front" ? front : back;
						return (
							<div key={side}>
								<p className="mb-1 text-sm font-bold">
									{side === "front" ? "Capa" : "Contracapa"}
								</p>
								<div className="flex flex-wrap gap-2">
									{images.map((img) => (
										<button
											type="button"
											key={img.uri}
											onClick={() => pick(side, img.uri)}
											aria-pressed={img.uri === selected}
											className={`h-20 w-20 overflow-hidden rounded border-2 ${
												img.uri === selected
													? "border-fg"
													: "border-transparent opacity-70 hover:opacity-100"
											}`}
										>
											<img
												src={img.uri150 ?? img.uri}
												alt=""
												className="h-full w-full object-cover"
											/>
										</button>
									))}
								</div>
							</div>
						);
					})}
					<button type="button" className="text-sm underline" onClick={reset}>
						Restaurar padrão
					</button>
				</div>
			)}
		</div>
	);
}
