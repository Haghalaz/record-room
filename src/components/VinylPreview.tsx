import { useState } from "react";

interface Props {
	front?: string;
	back?: string;
	title?: string;
}

function Side({ src, label }: { src?: string; label: string }) {
	return src ? (
		<img src={src} alt={label} className="h-full w-full object-cover" />
	) : (
		<div className="flex h-full w-full items-center justify-center bg-neutral-800 text-xs text-neutral-400">
			{label}
		</div>
	);
}

/** Mini preview: capa e contracapa do disco, clique para virar. */
export function VinylPreview({ front, back, title = "Disco" }: Props) {
	const [flipped, setFlipped] = useState(false);

	return (
		<button
			type="button"
			onClick={() => setFlipped((f) => !f)}
			aria-label={`${title}: ver ${flipped ? "capa" : "contracapa"}`}
			className="group h-40 w-40 [perspective:800px] cursor-pointer"
		>
			<div
				className="relative h-full w-full transition-transform duration-500 [transform-style:preserve-3d]"
				style={{ transform: flipped ? "rotateY(180deg)" : undefined }}
			>
				<div className="absolute inset-0 overflow-hidden rounded shadow-lg [backface-visibility:hidden]">
					<Side src={front} label="Capa" />
				</div>
				<div className="absolute inset-0 overflow-hidden rounded shadow-lg [backface-visibility:hidden] [transform:rotateY(180deg)]">
					<Side src={back} label="Contracapa" />
				</div>
			</div>
		</button>
	);
}
