import { animated, useSpring } from "@react-spring/web";
import { useState } from "react";
import { useReducedMotion } from "#/player/useReducedMotion";
import { AlbumArtwork } from "../shared/AlbumArtwork";
import { VinylDisc } from "../turntable/VinylDisc";

interface Props {
	cover?: string;
	title: string;
}

/**
 * Interação-assinatura: o disco desliza para fora da capa. Ao abrir ele sai
 * parcialmente; ao passar o mouse/focar, sai mais — como puxar o vinil.
 */
export function VinylReveal({ cover, title }: Props) {
	const reduced = useReducedMotion();
	const [pulled, setPulled] = useState(false);

	const { x, rot } = useSpring({
		from: { x: 0, rot: 0 },
		to: { x: pulled ? 62 : 38, rot: pulled ? 8 : 0 },
		delay: pulled ? 0 : 250, // na entrada espera a gaveta chegar
		config: { mass: 1.3, tension: 120, friction: 20 },
		immediate: reduced,
	});

	return (
		<button
			type="button"
			aria-label={`Puxar o disco de ${title}`}
			aria-pressed={pulled}
			onClick={() => setPulled((p) => !p)}
			onPointerEnter={() => setPulled(true)}
			onPointerLeave={() => setPulled(false)}
			onFocus={() => setPulled(true)}
			onBlur={() => setPulled(false)}
			className="relative block aspect-[1.55/1] w-full max-w-[22rem] cursor-pointer border-0 bg-transparent p-0"
		>
			{/* disco (atrás da capa) */}
			<animated.span
				className="absolute left-0 top-[2%] block aspect-square w-[64%]"
				style={{
					transform: x.to((v) => `translate3d(${v}%, 0, 0)`),
					rotate: rot.to((r) => `${r}deg`),
				}}
			>
				<VinylDisc labelUrl={cover} spinning={false} rpm={33} />
			</animated.span>

			{/* capa */}
			<span
				className="absolute left-0 top-0 block aspect-square w-[66%] overflow-hidden rounded-[3px]"
				style={{ boxShadow: "var(--shadow-3)" }}
			>
				<AlbumArtwork
					src={cover}
					alt={`Capa de ${title}`}
					eager
					className="h-full w-full"
				/>
			</span>
		</button>
	);
}
