// Beginner (layer-by-layer) solver producing a staged, human-followable solution.
// All moves are plain face turns; the cube is never rotated in hand
// (yellow stays up, green stays front).

import {
	type Color,
	type CubeState,
	type Face,
	type Vec,
	CORNERS,
	COLOR_FACE,
	COLOR_NAME_ID,
	FACE_COLOR,
	MOVES,
	applyMove,
	applyMoves,
	faceOfIndex,
	findPiece,
	isSolved,
	mapAlgY,
	mergeMoves,
	parseAlg,
	pieceSolved,
	solvedState,
	stickerIndex
} from './cube';

export interface SolveStep {
	label: string;
	detail?: string;
	moves: string[];
	/** Pieces (as color lists) this step is about; the UI highlights them on the cube. */
	focus?: Color[][];
}

export interface SolveStage {
	key: string;
	name: string;
	intro: string;
	steps: SolveStep[];
}

export interface Solution {
	scramble: string[];
	stages: SolveStage[];
	moveCount: number;
}

const eq = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

class Ctx {
	state: CubeState;
	constructor(state: CubeState) {
		this.state = state;
	}
	do(moves: readonly string[], rec: string[]) {
		this.state = applyMoves(this.state, moves);
		rec.push(...moves);
	}
}

// ---------- stage 1: white cross (BFS per edge) ----------------------------

const CROSS_EDGES: Color[][] = [
	['W', 'G'],
	['W', 'O'],
	['W', 'B'],
	['W', 'R']
];

function edgeKey(state: CubeState, pairs: Color[][]): string {
	return pairs
		.map((pair) => {
			const p = findPiece(state, pair);
			return p.stickerIdx.join(',') + state[p.stickerIdx[0]];
		})
		.join('|');
}

function bfsSolveEdges(state: CubeState, tracked: Color[][], maxDepth = 8): string[] {
	const goal = (s: CubeState) => tracked.every((pair) => pieceSolved(s, pair));
	if (goal(state)) return [];
	const visited = new Set<string>([edgeKey(state, tracked)]);
	let frontier: { s: CubeState; path: string[] }[] = [{ s: state, path: [] }];
	for (let depth = 1; depth <= maxDepth; depth++) {
		const next: typeof frontier = [];
		for (const node of frontier) {
			const lastFace = node.path.length ? node.path[node.path.length - 1][0] : '';
			for (const m of MOVES) {
				if (m[0] === lastFace) continue;
				const s2 = applyMove(node.s, m);
				const k = edgeKey(s2, tracked);
				if (visited.has(k)) continue;
				visited.add(k);
				const path = [...node.path, m];
				if (goal(s2)) return path;
				next.push({ s: s2, path });
			}
		}
		frontier = next;
	}
	throw new Error('BFS palang putih gagal');
}

function stageWhiteCross(ctx: Ctx): SolveStage {
	const steps: SolveStep[] = [];
	const done: Color[][] = [];
	for (const pair of CROSS_EDGES) {
		done.push(pair);
		const moves = bfsSolveEdges(ctx.state, done);
		if (moves.length === 0) continue;
		const rec: string[] = [];
		ctx.do(moves, rec);
		steps.push({
			label: `Pasang sisi putih-${COLOR_NAME_ID[pair[1]]}`,
			detail: `Bawa kepingan pinggir putih-${COLOR_NAME_ID[pair[1]]} ke bawah, sejajar dengan center ${COLOR_NAME_ID[pair[1]]}.`,
			moves: mergeMoves(rec),
			focus: [pair]
		});
	}
	return {
		key: 'cross',
		name: 'Palang Putih',
		intro:
			'Buat palang putih di sisi bawah. Setiap kepingan pinggir putih harus sejajar dengan warna center di sampingnya. Pegang kubus: kuning di atas, hijau menghadap kamu.',
		steps
	};
}

// ---------- stage 2: white corners -----------------------------------------

const WHITE_CORNERS: Color[][] = [
	['W', 'G', 'O'],
	['W', 'O', 'B'],
	['W', 'B', 'R'],
	['W', 'R', 'G']
];

function slotPosOf(colors: readonly Color[]): Vec {
	let x = 0;
	let z = 0;
	for (const c of colors) {
		const f = COLOR_FACE[c];
		if (f === 'R') x = 1;
		if (f === 'L') x = -1;
		if (f === 'F') z = 1;
		if (f === 'B') z = -1;
	}
	return [x, -1, z];
}

// For each bottom slot: the "sexy move" that inserts from the U position
// directly above it (and also lifts whatever occupies the slot).
const SLOT_SEXY = new Map<string, string[]>([
	['1,-1,1', parseAlg("R U R' U'")],
	['1,-1,-1', parseAlg("B U B' U'")],
	['-1,-1,-1', parseAlg("L U L' U'")],
	['-1,-1,1', parseAlg("F U F' U'")]
]);

const posKey = (v: Vec) => `${v[0]},${v[1]},${v[2]}`;

function stageWhiteCorners(ctx: Ctx): SolveStage {
	const steps: SolveStep[] = [];
	for (const colors of WHITE_CORNERS) {
		const rec: string[] = [];
		let guard = 0;
		while (!pieceSolved(ctx.state, colors)) {
			if (++guard > 30) throw new Error('sudut putih: loop');
			const p = findPiece(ctx.state, colors);
			if (p.pos[1] === -1) {
				// wrong slot or twisted in place: pop it up with that slot's sexy move
				ctx.do(SLOT_SEXY.get(posKey(p.pos))!, rec);
				continue;
			}
			const target = slotPosOf(colors);
			const above: Vec = [target[0], 1, target[2]];
			if (!eq(p.pos, above)) {
				ctx.do(['U'], rec);
				continue;
			}
			ctx.do(SLOT_SEXY.get(posKey(target))!, rec);
		}
		if (rec.length === 0) continue;
		const [a, b] = colors.filter((c) => c !== 'W');
		steps.push({
			label: `Pasang sudut putih-${COLOR_NAME_ID[a]}-${COLOR_NAME_ID[b]}`,
			detail:
				'Bawa sudutnya ke lapisan atas tepat di atas rumahnya, lalu ulangi gerakan sexy move sampai masuk dengan benar.',
			moves: mergeMoves(rec),
			focus: [colors]
		});
	}
	return {
		key: 'corners1',
		name: 'Sudut Lapisan Pertama',
		intro:
			'Lengkapi lapisan putih. Posisikan sudut putih di atas rumahnya, lalu ulangi 4 gerakan (sexy move) sampai sudut masuk. Kalau sudutnya terjebak di bawah, gerakan yang sama akan mengeluarkannya dulu.',
		steps
	};
}

// ---------- stage 3: second layer ------------------------------------------

const MID_EDGES: Color[][] = [
	['G', 'O'],
	['O', 'B'],
	['B', 'R'],
	['R', 'G']
];

// slot pairs ordered (A, B): facing A, B is the face to the right
const SLOT_PAIRS: [Face, Face][] = [
	['F', 'R'],
	['R', 'B'],
	['B', 'L'],
	['L', 'F']
];

const rightInsert = (A: Face, B: Face) => parseAlg(`U ${B} U' ${B}' U' ${A}' U ${A}`);
const leftInsert = (A: Face, B: Face) => parseAlg(`U' ${A}' U ${A} U ${B} U' ${B}'`);

function slotPairAt(pos: Vec): [Face, Face] {
	const faces: Face[] = [];
	if (pos[0] === 1) faces.push('R');
	if (pos[0] === -1) faces.push('L');
	if (pos[2] === 1) faces.push('F');
	if (pos[2] === -1) faces.push('B');
	for (const [A, B] of SLOT_PAIRS) {
		if (faces.includes(A) && faces.includes(B)) return [A, B];
	}
	throw new Error('slot tidak dikenal');
}

function stageSecondLayer(ctx: Ctx): SolveStage {
	const steps: SolveStep[] = [];
	let guard = 0;
	while (!MID_EDGES.every((e) => pieceSolved(ctx.state, e))) {
		if (++guard > 20) throw new Error('lapisan kedua: loop');
		const rec: string[] = [];
		const inTop = MID_EDGES.find(
			(e) => !pieceSolved(ctx.state, e) && findPiece(ctx.state, e).pos[1] === 1
		);
		if (!inTop) {
			// a target edge is stuck in a middle slot: eject it
			const stuck = MID_EDGES.find((e) => !pieceSolved(ctx.state, e))!;
			const p = findPiece(ctx.state, stuck);
			const [A, B] = slotPairAt(p.pos);
			ctx.do(rightInsert(A, B), rec);
			const [a, b] = stuck;
			steps.push({
				label: `Keluarkan sisi ${COLOR_NAME_ID[a]}-${COLOR_NAME_ID[b]}`,
				detail: 'Kepingan ini terjebak di lapisan tengah. Pakai algoritma memasukkan untuk mendorongnya keluar ke lapisan atas dulu.',
				moves: mergeMoves(rec),
				focus: [stuck]
			});
			continue;
		}
		// align its side sticker with the matching center
		let p = findPiece(ctx.state, inTop);
		let sideIdx = p.stickerIdx.find((i) => faceOfIndex(i) !== 'U')!;
		const c1 = ctx.state[sideIdx];
		const f1 = COLOR_FACE[c1];
		let g2 = 0;
		while (faceOfIndex(sideIdx) !== f1) {
			if (++g2 > 4) throw new Error('align loop');
			ctx.do(['U'], rec);
			p = findPiece(ctx.state, inTop);
			sideIdx = p.stickerIdx.find((i) => faceOfIndex(i) !== 'U')!;
		}
		const uIdx = p.stickerIdx.find((i) => faceOfIndex(i) === 'U')!;
		const c2 = ctx.state[uIdx];
		const f2 = COLOR_FACE[c2];
		const isRight = SLOT_PAIRS.some(([A, B]) => A === f1 && B === f2);
		ctx.do(isRight ? rightInsert(f1, f2) : leftInsert(f2, f1), rec);
		const [a, b] = inTop;
		steps.push({
			label: `Pasang sisi ${COLOR_NAME_ID[a]}-${COLOR_NAME_ID[b]}`,
			detail: `Sejajarkan stiker samping (${COLOR_NAME_ID[c1]}) dengan center-nya, lalu masukkan ke ${
				isRight ? 'kanan' : 'kiri'
			}.`,
			moves: mergeMoves(rec),
			focus: [inTop]
		});
	}
	return {
		key: 'middle',
		name: 'Lapisan Kedua',
		intro:
			'Pasang 4 kepingan pinggir lapisan tengah (yang tidak punya warna kuning). Sejajarkan stiker sampingnya dengan center, lalu masukkan ke kanan atau kiri.',
		steps
	};
}

// ---------- operator machinery for last-layer stages -----------------------

interface USlot {
	pos: Vec;
	sideFaces: Face[];
	uIdx: number;
	sideIdx: number[];
}

function makeUSlot(pos: Vec): USlot {
	const sideFaces: Face[] = [];
	if (pos[0] === 1) sideFaces.push('R');
	if (pos[0] === -1) sideFaces.push('L');
	if (pos[2] === 1) sideFaces.push('F');
	if (pos[2] === -1) sideFaces.push('B');
	const axisOf: Record<Face, Vec> = {
		R: [1, 0, 0],
		L: [-1, 0, 0],
		F: [0, 0, 1],
		B: [0, 0, -1],
		U: [0, 1, 0],
		D: [0, -1, 0]
	};
	return {
		pos,
		sideFaces,
		uIdx: stickerIndex(pos, [0, 1, 0]),
		sideIdx: sideFaces.map((f) => stickerIndex(pos, axisOf[f]))
	};
}

const U_EDGE_SLOTS: USlot[] = (
	[
		[0, 1, 1],
		[1, 1, 0],
		[0, 1, -1],
		[-1, 1, 0]
	] as Vec[]
).map(makeUSlot);

const U_CORNER_SLOTS: USlot[] = (
	[
		[1, 1, 1],
		[1, 1, -1],
		[-1, 1, -1],
		[-1, 1, 1]
	] as Vec[]
).map(makeUSlot);

interface Op {
	label: string;
	moves: string[];
	dest: number[]; // piece at slot i moves to slot dest[i]
	flip: boolean[]; // edge orientation change for the piece leaving slot i
	isSetup: boolean;
}

function edgeOp(label: string, moves: string[], isSetup = false): Op {
	const s1 = applyMoves(solvedState(), moves);
	const dest: number[] = [];
	const flip: boolean[] = [];
	U_EDGE_SLOTS.forEach((slot, i) => {
		const colors: Color[] = ['Y', FACE_COLOR[slot.sideFaces[0]]];
		const p = findPiece(s1, colors);
		const j = U_EDGE_SLOTS.findIndex((sl) => eq(sl.pos, p.pos));
		if (j < 0) throw new Error(`alg ${label} melempar edge keluar lapisan atas`);
		dest[i] = j;
		flip[i] = s1[U_EDGE_SLOTS[j].uIdx] !== 'Y';
	});
	// F2L must be untouched
	for (const pair of [...CROSS_EDGES, ...MID_EDGES]) {
		if (!pieceSolved(s1, pair)) throw new Error(`alg ${label} merusak F2L`);
	}
	for (const c of WHITE_CORNERS) {
		if (!pieceSolved(s1, c)) throw new Error(`alg ${label} merusak F2L`);
	}
	return { label, moves, dest, flip, isSetup };
}

function cornerOp(label: string, moves: string[]): Op {
	const s1 = applyMoves(solvedState(), moves);
	const dest: number[] = [];
	U_CORNER_SLOTS.forEach((slot, i) => {
		const colors: Color[] = ['Y', ...slot.sideFaces.map((f) => FACE_COLOR[f])];
		const p = findPiece(s1, colors);
		const j = U_CORNER_SLOTS.findIndex((sl) => eq(sl.pos, p.pos));
		if (j < 0) throw new Error(`alg ${label} melempar sudut keluar lapisan atas`);
		dest[i] = j;
	});
	// edges + F2L must be fully solved afterwards
	for (const pair of [...CROSS_EDGES, ...MID_EDGES]) {
		if (!pieceSolved(s1, pair)) throw new Error(`alg ${label} merusak F2L`);
	}
	for (const slot of U_EDGE_SLOTS) {
		const colors: Color[] = ['Y', FACE_COLOR[slot.sideFaces[0]]];
		if (!pieceSolved(s1, colors)) throw new Error(`alg ${label} merusak palang kuning`);
	}
	return { label, moves, dest, flip: [false, false, false, false], isSetup: false };
}

function bfsOps<T>(
	init: T,
	ops: Op[],
	applyOp: (s: T, op: Op) => T,
	key: (s: T) => string,
	goal: (s: T) => boolean,
	maxDepth = 10
): Op[] {
	if (goal(init)) return [];
	const visited = new Set([key(init)]);
	let frontier: { s: T; path: Op[] }[] = [{ s: init, path: [] }];
	for (let d = 1; d <= maxDepth; d++) {
		const next: typeof frontier = [];
		for (const node of frontier) {
			for (const op of ops) {
				const s2 = applyOp(node.s, op);
				const k = key(s2);
				if (visited.has(k)) continue;
				visited.add(k);
				const path = [...node.path, op];
				if (goal(s2)) return path;
				next.push({ s: s2, path });
			}
		}
		frontier = next;
	}
	throw new Error('bfsOps gagal');
}

/** Turn an op sequence into tutorial steps: fold setup (U) ops into the alg step after them. */
function opsToSteps(
	ctx: Ctx,
	opSeq: Op[],
	algDetail: (op: Op) => string,
	focus?: Color[][]
): SolveStep[] {
	const steps: SolveStep[] = [];
	let pendingSetup: string[] = [];
	for (const op of opSeq) {
		if (op.isSetup) {
			pendingSetup.push(...op.moves);
			continue;
		}
		const rec: string[] = [];
		ctx.do([...pendingSetup, ...op.moves], rec);
		steps.push({ label: op.label, detail: algDetail(op), moves: mergeMoves(rec), focus });
		pendingSetup = [];
	}
	if (pendingSetup.length) {
		const rec: string[] = [];
		ctx.do(pendingSetup, rec);
		steps.push({
			label: 'Sejajarkan lapisan atas',
			detail: 'Putar lapisan atas sampai warnanya cocok dengan center.',
			moves: mergeMoves(rec),
			focus
		});
	}
	return steps;
}

const YELLOW_EDGES: Color[][] = [
	['Y', 'G'],
	['Y', 'O'],
	['Y', 'B'],
	['Y', 'R']
];

const YELLOW_CORNERS: Color[][] = [
	['Y', 'G', 'O'],
	['Y', 'O', 'B'],
	['Y', 'B', 'R'],
	['Y', 'R', 'G']
];

const U_SETUPS: [string, string[]][] = [
	['U', ['U']],
	['U2', ['U2']],
	["U'", ["U'"]]
];

// ---------- stage 4: yellow cross ------------------------------------------

const YELLOW_CROSS_BASE = parseAlg("F R U R' U' F'");

function stageYellowCross(ctx: Ctx): SolveStage {
	const ops: Op[] = [
		...U_SETUPS.map(([l, m]) => edgeOp(`Putar ${l}`, m, true)),
		...[0, 1, 2, 3].map((k) =>
			edgeOp('Algoritma palang kuning', mapAlgY(YELLOW_CROSS_BASE, k))
		)
	];
	const init = U_EDGE_SLOTS.map((slot) => ctx.state[slot.uIdx] === 'Y');
	const opSeq = bfsOps(
		init,
		ops,
		(s, op) => {
			const out = [...s];
			s.forEach((v, i) => (out[op.dest[i]] = v !== op.flip[i]));
			return out;
		},
		(s) => s.join(','),
		(s) => s.every(Boolean)
	);
	const steps = opsToSteps(
		ctx,
		opSeq,
		() => 'Jalankan algoritma sampai keempat stiker kuning pinggir menghadap ke atas.',
		YELLOW_EDGES
	);
	return {
		key: 'yellowcross',
		name: 'Palang Kuning',
		intro:
			'Buat palang kuning di sisi atas dengan algoritma F R U R\' U\' F\' (atau variasinya dari sisi lain). Warna samping belum perlu cocok.',
		steps
	};
}

// ---------- stage 5: permute yellow edges ----------------------------------

const SUNE = parseAlg("R U R' U R U2 R'");

function stageYellowEdges(ctx: Ctx): SolveStage {
	const ops: Op[] = [
		...U_SETUPS.map(([l, m]) => edgeOp(`Putar ${l}`, m, true)),
		...[0, 1, 2, 3].map((k) => edgeOp('Algoritma Sune', mapAlgY(SUNE, k)))
	];
	for (const op of ops) {
		if (op.flip.some(Boolean)) throw new Error('op stage 5 membalik edge');
	}
	const init = U_EDGE_SLOTS.map((slot) => ctx.state[slot.sideIdx[0]]);
	const opSeq = bfsOps(
		init,
		ops,
		(s, op) => {
			const out = [...s];
			s.forEach((v, i) => (out[op.dest[i]] = v));
			return out;
		},
		(s) => s.join(','),
		(s) => s.every((c, i) => c === FACE_COLOR[U_EDGE_SLOTS[i].sideFaces[0]])
	);
	const steps = opsToSteps(
		ctx,
		opSeq,
		() => 'Tukar posisi kepingan pinggir kuning sampai warna sampingnya cocok dengan center.',
		YELLOW_EDGES
	);
	return {
		key: 'yellowedges',
		name: 'Posisi Palang Kuning',
		intro:
			'Sekarang cocokkan warna samping palang kuning dengan center di sekelilingnya. Putar lapisan atas, lalu pakai algoritma Sune untuk menukar yang belum cocok.',
		steps
	};
}

// ---------- stage 6: permute yellow corners --------------------------------

const CORNER_CYCLE = parseAlg("U R U' L' U R' U' L");

function stageYellowCornerPos(ctx: Ctx): SolveStage {
	const ops: Op[] = [0, 1, 2, 3].map((k) =>
		cornerOp('Algoritma rotasi sudut', mapAlgY(CORNER_CYCLE, k))
	);
	const occupantId = (slot: USlot) =>
		[ctx.state[slot.uIdx], ...slot.sideIdx.map((i) => ctx.state[i])].sort().join('');
	const targetId = (slot: USlot) =>
		(['Y', ...slot.sideFaces.map((f) => FACE_COLOR[f])] as Color[]).sort().join('');
	const init = U_CORNER_SLOTS.map(occupantId);
	const targets = U_CORNER_SLOTS.map(targetId);
	const opSeq = bfsOps(
		init,
		ops,
		(s, op) => {
			const out = [...s];
			s.forEach((v, i) => (out[op.dest[i]] = v));
			return out;
		},
		(s) => s.join('|'),
		(s) => s.every((v, i) => v === targets[i]),
		6
	);
	const steps = opsToSteps(
		ctx,
		opSeq,
		() =>
			'Algoritma ini memutar posisi tiga sudut sekaligus. Orientasinya (arah stiker kuning) belum penting.',
		YELLOW_CORNERS
	);
	return {
		key: 'cornerpos',
		name: 'Posisi Sudut Kuning',
		intro:
			'Pindahkan keempat sudut kuning ke rumahnya masing-masing (warna cocok dengan ketiga sisi di sekitarnya), tanpa memedulikan arah stikernya dulu.',
		steps
	};
}

// ---------- stage 7: orient yellow corners ---------------------------------

const TWIST = parseAlg("R' D' R D");
const UFR: Vec = [1, 1, 1];

function ufrOriented(state: CubeState): boolean {
	return state[stickerIndex(UFR, [0, 1, 0])] === 'Y';
}

function allCornersOriented(state: CubeState): boolean {
	return U_CORNER_SLOTS.every((slot) => state[slot.uIdx] === 'Y');
}

function stageYellowCornerTwist(ctx: Ctx): SolveStage {
	const steps: SolveStep[] = [];
	let guard = 0;
	while (!allCornersOriented(ctx.state)) {
		if (++guard > 6) throw new Error('orientasi sudut: loop');
		const rec: string[] = [];
		let g2 = 0;
		while (ufrOriented(ctx.state)) {
			if (++g2 > 4) throw new Error('orientasi sudut: tidak ada target');
			ctx.do(['U'], rec);
		}
		const ufrCorner = CORNERS.find((c) => eq(c.pos, UFR))!;
		const targetColors = ufrCorner.stickerIdx.map((i) => ctx.state[i]) as Color[];
		let g3 = 0;
		while (!ufrOriented(ctx.state)) {
			if (++g3 > 6) throw new Error('twist loop');
			ctx.do(TWIST, rec);
		}
		steps.push({
			label: 'Putar sudut kanan-depan',
			detail:
				"Bawa sudut yang belum kuning ke posisi kanan-depan-atas (dengan U), lalu ulangi R' D' R D sampai kuningnya menghadap atas. Lapisan bawah akan terlihat berantakan — abaikan, nanti pulih sendiri.",
			moves: mergeMoves(rec),
			focus: [targetColors]
		});
	}
	// final alignment
	const rec: string[] = [];
	let g4 = 0;
	while (!isSolved(ctx.state)) {
		if (++g4 > 4) throw new Error('AUF gagal: kubus tidak selesai');
		ctx.do(['U'], rec);
	}
	if (rec.length) {
		steps.push({
			label: 'Luruskan lapisan atas',
			detail: 'Putar lapisan atas sampai semua warna cocok. Selesai!',
			moves: mergeMoves(rec)
		});
	}
	return {
		key: 'cornertwist',
		name: 'Orientasi Sudut Kuning',
		intro:
			"Langkah terakhir: putar stiker kuning tiap sudut agar menghadap atas dengan R' D' R D. Kubus akan tampak rusak di tengah proses — itu normal.",
		steps
	};
}

// ---------- top level -------------------------------------------------------

/** Solve an arbitrary (already validated) cube state. */
export function solveFromState(initial: CubeState): Solution {
	const ctx = new Ctx([...initial]);
	const stages = [
		stageWhiteCross(ctx),
		stageWhiteCorners(ctx),
		stageSecondLayer(ctx),
		stageYellowCross(ctx),
		stageYellowEdges(ctx),
		stageYellowCornerPos(ctx),
		stageYellowCornerTwist(ctx)
	];
	if (!isSolved(ctx.state)) throw new Error('solver gagal: hasil akhir tidak selesai');
	const moveCount = stages.reduce(
		(n, st) => n + st.steps.reduce((m, s) => m + s.moves.length, 0),
		0
	);
	return { scramble: [], stages, moveCount };
}

export function solve(scramble: string[]): Solution {
	const sol = solveFromState(applyMoves(solvedState(), scramble));
	return { ...sol, scramble };
}
