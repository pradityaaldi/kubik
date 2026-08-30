// Cube engine: facelet-based 3x3x3 model with geometrically generated move tables.
//
// Orientation convention (fixed, matches a real cube held with yellow on top,
// green facing you): U=yellow, D=white, F=green, B=blue, R=orange, L=red.
//
// Coordinates: x in [-1,1] L->R, y in [-1,1] D->U, z in [-1,1] B->F.

export type Vec = readonly [number, number, number];
export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';
export type Color = 'W' | 'Y' | 'G' | 'B' | 'O' | 'R';
export type CubeState = Color[]; // length 54

export const FACES: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B'];

export const FACE_COLOR: Record<Face, Color> = {
	U: 'Y',
	D: 'W',
	F: 'G',
	B: 'B',
	R: 'O',
	L: 'R'
};

export const COLOR_FACE: Record<Color, Face> = {
	Y: 'U',
	W: 'D',
	G: 'F',
	B: 'B',
	O: 'R',
	R: 'L'
};

export const COLOR_NAME_ID: Record<Color, string> = {
	W: 'putih',
	Y: 'kuning',
	G: 'hijau',
	B: 'biru',
	O: 'oranye',
	R: 'merah'
};

export const AXIS: Record<Face, Vec> = {
	U: [0, 1, 0],
	D: [0, -1, 0],
	R: [1, 0, 0],
	L: [-1, 0, 0],
	F: [0, 0, 1],
	B: [0, 0, -1]
};

interface FaceDef {
	n: Vec;
	row: Vec; // direction of increasing row index
	col: Vec; // direction of increasing column index
}

const FACE_DEF: Record<Face, FaceDef> = {
	U: { n: [0, 1, 0], row: [0, 0, 1], col: [1, 0, 0] },
	R: { n: [1, 0, 0], row: [0, -1, 0], col: [0, 0, -1] },
	F: { n: [0, 0, 1], row: [0, -1, 0], col: [1, 0, 0] },
	D: { n: [0, -1, 0], row: [0, 0, -1], col: [1, 0, 0] },
	L: { n: [-1, 0, 0], row: [0, -1, 0], col: [0, 0, 1] },
	B: { n: [0, 0, -1], row: [0, -1, 0], col: [-1, 0, 0] }
};

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const vkey = (v: Vec) => `${v[0]},${v[1]},${v[2]}`;

/** Rotate v a quarter turn clockwise as seen from outside along axis n (unit). */
export function cwRotate(v: Vec, n: Vec): Vec {
	return add(scale(n, dot(n, v)), scale(cross(n, v), -1));
}

export interface Sticker {
	face: Face;
	pos: Vec; // cubie position
	normal: Vec; // outward normal
}

export const STICKERS: Sticker[] = [];
{
	for (const face of FACES) {
		const d = FACE_DEF[face];
		for (let row = 0; row < 3; row++) {
			for (let col = 0; col < 3; col++) {
				const pos = add(d.n, add(scale(d.row, row - 1), scale(d.col, col - 1)));
				STICKERS.push({ face, pos, normal: d.n });
			}
		}
	}
}

const NORMAL_TO_FACE = new Map<string, Face>(FACES.map((f) => [vkey(FACE_DEF[f].n), f]));

export function stickerIndex(pos: Vec, normal: Vec): number {
	const face = NORMAL_TO_FACE.get(vkey(normal));
	if (!face) throw new Error(`bad normal ${vkey(normal)}`);
	const d = FACE_DEF[face];
	const row = dot(pos, d.row) + 1;
	const col = dot(pos, d.col) + 1;
	return FACES.indexOf(face) * 9 + row * 3 + col;
}

export function faceOfIndex(i: number): Face {
	return FACES[Math.floor(i / 9)];
}

// ---- move tables ----------------------------------------------------------

/** perm[j] = i means: after the move, sticker j shows what sticker i showed before. */
function buildFacePerm(face: Face): number[] {
	const n = AXIS[face];
	const perm = STICKERS.map((_, i) => i);
	STICKERS.forEach((s, i) => {
		if (dot(s.pos, n) === 1) {
			const j = stickerIndex(cwRotate(s.pos, n), cwRotate(s.normal, n));
			perm[j] = i;
		}
	});
	return perm;
}

function composePerm(a: number[], b: number[]): number[] {
	// apply a first, then b
	return b.map((i) => a[i]);
}

export const MOVES: string[] = [];
const MOVE_PERM = new Map<string, number[]>();
for (const face of FACES) {
	const cw = buildFacePerm(face);
	const two = composePerm(cw, cw);
	const ccw = composePerm(two, cw);
	MOVE_PERM.set(face, cw);
	MOVE_PERM.set(`${face}2`, two);
	MOVE_PERM.set(`${face}'`, ccw);
	MOVES.push(face, `${face}2`, `${face}'`);
}

export function solvedState(): CubeState {
	return STICKERS.map((s) => FACE_COLOR[s.face]);
}

export function applyMove(state: CubeState, move: string): CubeState {
	const perm = MOVE_PERM.get(move);
	if (!perm) throw new Error(`unknown move: ${move}`);
	return perm.map((i) => state[i]);
}

export function applyMoves(state: CubeState, moves: readonly string[]): CubeState {
	let s = state;
	for (const m of moves) s = applyMove(s, m);
	return s;
}

export function parseAlg(alg: string): string[] {
	const tokens = alg.trim().split(/\s+/).filter(Boolean);
	for (const t of tokens) {
		if (!MOVE_PERM.has(t)) throw new Error(`gerakan tidak dikenal: ${t}`);
	}
	return tokens;
}

export function invertMoves(moves: readonly string[]): string[] {
	return [...moves].reverse().map((m) => {
		if (m.endsWith('2')) return m;
		if (m.endsWith("'")) return m[0];
		return `${m}'`;
	});
}

/** Merge consecutive same-face moves; drop identities. */
export function mergeMoves(moves: readonly string[]): string[] {
	const out: string[] = [];
	const qt = (m: string) => (m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1);
	for (const m of moves) {
		const last = out[out.length - 1];
		if (last && last[0] === m[0]) {
			const total = (qt(last) + qt(m)) % 4;
			out.pop();
			if (total === 1) out.push(m[0]);
			else if (total === 2) out.push(`${m[0]}2`);
			else if (total === 3) out.push(`${m[0]}'`);
		} else {
			out.push(m);
		}
	}
	return out;
}

/** Map a move token through a whole-cube y rotation (used to generate alg variants). */
export function mapMoveY(move: string): string {
	const face = move[0] as Face;
	const newNormal = cwRotate(AXIS[face], AXIS.U);
	const newFace = NORMAL_TO_FACE.get(vkey(newNormal))!;
	return newFace + move.slice(1);
}

export function mapAlgY(moves: readonly string[], times = 1): string[] {
	let out = [...moves];
	for (let k = 0; k < times; k++) out = out.map(mapMoveY);
	return out;
}

// ---- pieces ---------------------------------------------------------------

export interface PieceDef {
	pos: Vec;
	stickerIdx: number[]; // sticker indices of this cubie
}

export const EDGES: PieceDef[] = [];
export const CORNERS: PieceDef[] = [];
{
	for (let x = -1; x <= 1; x++)
		for (let y = -1; y <= 1; y++)
			for (let z = -1; z <= 1; z++) {
				const pos: Vec = [x, y, z];
				const axes = [x, y, z].filter((c) => c !== 0).length;
				if (axes < 2) continue;
				const stickerIdx: number[] = [];
				const units: Vec[] = [
					[Math.sign(x), 0, 0],
					[0, Math.sign(y), 0],
					[0, 0, Math.sign(z)]
				];
				for (const n of units) {
					if (dot(n, n) === 0) continue;
					stickerIdx.push(stickerIndex(pos, n));
				}
				(axes === 2 ? EDGES : CORNERS).push({ pos, stickerIdx });
			}
}

export function findPiece(state: CubeState, colors: readonly Color[]): PieceDef {
	const want = [...colors].sort().join('');
	const list = colors.length === 2 ? EDGES : CORNERS;
	for (const p of list) {
		const have = p.stickerIdx
			.map((i) => state[i])
			.sort()
			.join('');
		if (have === want) return p;
	}
	throw new Error(`piece not found: ${want}`);
}

/** True if every sticker of this piece sits on the face matching its color. */
export function pieceSolved(state: CubeState, colors: readonly Color[]): boolean {
	const p = findPiece(state, colors);
	return p.stickerIdx.every((i) => state[i] === FACE_COLOR[faceOfIndex(i)]);
}

export function isSolved(state: CubeState): boolean {
	return state.every((c, i) => c === FACE_COLOR[faceOfIndex(i)]);
}

// ---- state serialization & validation --------------------------------------

export const COLORS: readonly Color[] = ['W', 'Y', 'G', 'B', 'O', 'R'];

export function stateToString(state: CubeState): string {
	return state.join('');
}

export function stateFromString(s: string): CubeState {
	const arr = s.trim().toUpperCase().split('');
	if (arr.length !== 54 || arr.some((c) => !COLORS.includes(c as Color))) {
		throw new Error('state harus 54 huruf dari W Y G B O R');
	}
	return arr as CubeState;
}

const VALID_EDGE_KEYS = new Set<string>();
const VALID_CORNER_KEYS = new Set<string>();
{
	const s = solvedState();
	for (const e of EDGES)
		VALID_EDGE_KEYS.add(
			e.stickerIdx
				.map((i) => s[i])
				.sort()
				.join('')
		);
	for (const c of CORNERS)
		VALID_CORNER_KEYS.add(
			c.stickerIdx
				.map((i) => s[i])
				.sort()
				.join('')
		);
}

export interface StateIssue {
	msg: string;
	/** sticker indices involved, so a UI can highlight the culprits */
	stickers: number[];
}

/**
 * Structural checks for a user-entered/scanned state. Empty result = pieces are
 * all real and distinct (solvability still needs a trial solve).
 */
export function validateStateDetailed(state: CubeState): StateIssue[] {
	const issues: StateIssue[] = [];
	if (state.length !== 54) return [{ msg: 'State harus 54 stiker.', stickers: [] }];

	for (const color of COLORS) {
		const n = state.filter((c) => c === color).length;
		if (n !== 9)
			issues.push({
				msg: `Warna ${COLOR_NAME_ID[color]}: ${n} stiker (harus tepat 9).`,
				stickers: []
			});
	}

	for (const face of FACES) {
		const idx = FACES.indexOf(face) * 9 + 4;
		if (state[idx] !== FACE_COLOR[face]) {
			issues.push({
				msg: `Center sisi ${face} harus ${COLOR_NAME_ID[FACE_COLOR[face]]}, sekarang ${COLOR_NAME_ID[state[idx]]}.`,
				stickers: [idx]
			});
		}
	}

	const label = (key: string) =>
		key
			.split('')
			.map((c) => COLOR_NAME_ID[c as Color])
			.join('-');
	const checkPieces = (pieces: PieceDef[], valid: Set<string>, kind: string) => {
		const seen = new Map<string, number[]>();
		for (const p of pieces) {
			const key = p.stickerIdx
				.map((i) => state[i])
				.sort()
				.join('');
			if (!valid.has(key)) {
				issues.push({
					msg: `Kepingan ${kind} ${label(key)} tidak ada di kubus asli.`,
					stickers: p.stickerIdx
				});
			} else if (seen.has(key)) {
				issues.push({
					msg: `Kepingan ${kind} ${label(key)} muncul dua kali.`,
					stickers: [...seen.get(key)!, ...p.stickerIdx]
				});
			}
			seen.set(key, p.stickerIdx);
		}
	};
	checkPieces(EDGES, VALID_EDGE_KEYS, 'pinggir');
	checkPieces(CORNERS, VALID_CORNER_KEYS, 'sudut');
	return issues;
}

export function validateState(state: CubeState): string[] {
	return [...new Set(validateStateDetailed(state).map((i) => i.msg))];
}

// ---- scramble -------------------------------------------------------------

export function randomScramble(length = 22, rng: () => number = Math.random): string[] {
	const faces = FACES;
	const suffixes = ['', '2', "'"];
	const opposite: Record<Face, Face> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
	const out: string[] = [];
	let prev: Face | null = null;
	let prev2: Face | null = null;
	while (out.length < length) {
		const f = faces[Math.floor(rng() * 6)];
		if (f === prev) continue;
		if (prev2 === f && prev !== null && opposite[prev] === f) continue;
		out.push(f + suffixes[Math.floor(rng() * 3)]);
		prev2 = prev;
		prev = f;
	}
	return out;
}
