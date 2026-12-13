import type { SpringValue } from "@react-spring/web";
import { memo, useMemo } from "react";
import type { CollectionItem } from "#/services/discogs";
import { jitter, Sleeve, smooth } from "./parts";

/*
 * Uma fileira física de discos, lado a lado. Todas as capas
 * ficam inclinadas para o mesmo lado (lombada à esquerda, capa à direita),
 * bem juntas e com leve sobreposição — como folhear uma caixa de vinis. O
 * selecionado vira quase de frente e vem para a frente; os vizinhos encostam
 * nele no mesmo ritmo do resto. A perspectiva faz cada capa aparecer num
 * ângulo um pouco diferente, e cada disco tem uma pequena variação própria.
 */

const LEAN = 66; // inclinação das capas na fileira (graus)
const LEAN_VARY = 5; // variação "à mão" por disco (± graus)
const SELECTED = 24; // inclinação do selecionado

export interface RowGeo {
	A: number; // lado da capa
	T: number; // espessura
	SP: number; // passo entre capas (menor que a largura aparente: sobrepõe)
	PUSH: number; // quanto os vizinhos se afastam do selecionado
	ZSEL: number; // quanto o selecionado vem para a frente
	y: number; // centro da fileira (relativo ao centro do palco)
	floorY: number; // linha de apoio (sombra)
	labelY: number; // centro do título, abaixo da fileira
	side: number; // discos desenhados de cada lado (os das pontas saem cortados)
	font: number;
	P: number; // perspectiva (longa: pouca distorção, como na foto de referência)
}

export function rowGeometry(W: number, H: number): RowGeo {
	// em retrato (celular em pé) as capas ganham mais da largura
	const share = W < H ? 0.44 : 0.3;
	const A = Math.round(Math.max(110, Math.min(H * 0.58, W * share, 400)));
	const SP = A * 0.26;
	const ZSEL = A * 0.16;
	const P = Math.max(1300, A * 4.6);
	const grow = P / (P - ZSEL);
	const LABEL = 64;
	// fileira + título centralizados na altura
	const y = -LABEL / 2 / grow;
	return {
		A,
		T: Math.max(4, A * 0.026), // lombada fina
		SP,
		// folga em volta do selecionado: o vizinho da direita (que inclina para
		// a frente) não encosta nele — nem quando a capa pousa de volta do modal
		PUSH: A * 0.4,
		ZSEL,
		y,
		floorY: y + A / 2,
		labelY: (y + A / 2) * grow + LABEL / 2 + 6,
		side: Math.ceil(W / 2 / SP) + 3,
		font: Math.max(4.5, A * 0.016), // texto bem pequeno
		P,
	};
}

/**
 * Pose do disco a `d` lugares do selecionado (d fracionário durante o giro),
 * relativa ao centro do palco: posição, avanço e inclinação.
 */
export function rowPose(d: number, g: RowGeo, vary: number) {
	const a = Math.min(Math.abs(d), 1);
	const near = smooth(1 - a); // 1 no selecionado
	const x = d * g.SP + Math.sign(d) * g.PUSH * smooth(a);
	// a perspectiva fecha as capas da direita e abre as da esquerda: compensa
	// parte disso para a fileira ficar regular (sem frestas de um lado só)
	const view = (Math.atan(x / g.P) * 180) / Math.PI;
	const lean = LEAN + LEAN_VARY * vary - 0.6 * view;
	return { x, y: g.y, z: g.ZSEL * near, rot: lean + (SELECTED - lean) * near };
}

export function rowTransform(d: number, g: RowGeo, vary: number) {
	const q = rowPose(d, g, vary);
	return `translate3d(${q.x}px, ${q.y}px, ${q.z}px) rotateY(${q.rot}deg)`;
}

/** Sombra suave nas capas inclinadas (o selecionado fica na luz). */
const rowShade = (d: number) =>
	0.24 * (1 - smooth(1 - Math.min(Math.abs(d), 1)));

interface RowAlbumProps {
	item: CollectionItem;
	u: number;
	g: RowGeo;
	pos: SpringValue<number>;
	hidden: boolean;
}

export const RowAlbum = memo(function RowAlbum({
	item,
	u,
	g,
	pos,
	hidden,
}: RowAlbumProps) {
	const anim = useMemo(() => {
		const vary = jitter(item);
		return {
			transform: pos.to((p) => rowTransform(u - p, g, vary)),
			style: {
				"--shade": pos.to((p) => rowShade(u - p)),
				visibility: hidden ? "hidden" : undefined,
			},
		};
	}, [item, u, g, pos, hidden]);
	return (
		<Sleeve
			item={item}
			size={g.A}
			thick={g.T}
			font={g.font}
			transform={anim.transform}
			style={anim.style}
			u={u}
		/>
	);
});
