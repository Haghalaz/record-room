import { Disc3 } from "lucide-react";
import { useState } from "react";

interface Props {
	src?: string;
	alt: string;
	className?: string;
	eager?: boolean;
}

/** Arte do disco com carregamento preguiçoso e reserva se faltar/falhar. */
export function AlbumArtwork({ src, alt, className = "", eager }: Props) {
	const [failed, setFailed] = useState(false);
	if (!src || failed) {
		return (
			<div
				role="img"
				aria-label={alt}
				className={`flex items-center justify-center bg-elevated text-fg-3 ${className}`}
			>
				<Disc3 className="h-1/3 w-1/3 opacity-50" />
			</div>
		);
	}
	return (
		<img
			src={src}
			alt={alt}
			loading={eager ? "eager" : "lazy"}
			decoding="async"
			draggable={false}
			onError={() => setFailed(true)}
			className={`bg-elevated object-cover ${className}`}
		/>
	);
}
