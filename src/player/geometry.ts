// Geometria do toca-discos num viewBox 400×340 (≈ 1 unidade = 1 mm de disco 12").
// Cada trecho do braço é calculado a partir do pivô: o ângulo do estilete
// sobre o raio R do disco sai da lei dos cossenos, então o movimento é
// naturalmente não-linear, como num braço real.

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export const VIEW = { w: 400, h: 340 };
export const SPINDLE = { x: 180, y: 175 };
export const PIVOT = { x: 356, y: 52 };

export const R_DISC = 146;
export const R_PLATTER = 156;
export const R_LABEL = 48;
export const R_OUTER_GROOVE = 140;
export const R_INNER_GROOVE = 60;

/** Braço: tubo reto de comprimento K + headshell inclinado em `BETA`. */
export const ARM = { K: 198.5, H: 34, BETA: -22 };

const sx = ARM.K + ARM.H * Math.cos(rad(ARM.BETA));
const sy = ARM.H * Math.sin(rad(ARM.BETA));
/** Comprimento efetivo pivô → estilete. */
export const L = Math.hypot(sx, sy);
/** Ângulo do estilete em relação ao eixo do tubo. */
export const DELTA = deg(Math.atan2(sy, sx));

const dx = SPINDLE.x - PIVOT.x;
const dy = SPINDLE.y - PIVOT.y;
const D = Math.hypot(dx, dy);
const THETA_PC = deg(Math.atan2(dy, dx));

/** Ângulo (graus, horário no SVG) do estilete quando está no raio r do disco. */
export function stylusAngleAtRadius(r: number) {
	const c = (L * L + D * D - r * r) / (2 * L * D);
	return THETA_PC + deg(Math.acos(Math.min(1, Math.max(-1, c))));
}

/** progress 0 = sulco externo, 1 = sulco interno. Retorna a rotação do grupo do braço. */
export function armAngleForProgress(progress: number) {
	const p = Math.min(1, Math.max(0, progress));
	const r = R_OUTER_GROOVE - (R_OUTER_GROOVE - R_INNER_GROOVE) * p;
	return stylusAngleAtRadius(r) - DELTA;
}

/** Braço no descanso: paralelo à borda direita, fora do disco. */
export const ARM_REST_ANGLE = 90 - DELTA;
