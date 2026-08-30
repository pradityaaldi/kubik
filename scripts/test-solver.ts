// Mass property test: solver must solve many random scrambles.
import {
	applyMove,
	applyMoves,
	isSolved,
	parseAlg,
	randomScramble,
	solvedState,
	stickerIndex,
	FACE_COLOR
} from '../src/lib/cube';
import { solve } from '../src/lib/solver';

// --- basic engine sanity ---
{
	const s = solvedState();
	if (!isSolved(s)) throw new Error('solved state not solved');
	for (const m of ['U', 'R', 'F', 'D', 'L', 'B']) {
		let t = s;
		for (let i = 0; i < 4; i++) t = applyMove(t, m);
		if (!isSolved(t)) throw new Error(`${m} x4 != identity`);
	}
	// chirality check: after R (orange face CW seen from the right),
	// the front (green) column rises to U.
	const afterR = applyMove(s, 'R');
	const uIdx = stickerIndex([1, 1, 1], [0, 1, 0]);
	if (afterR[uIdx] !== 'G') throw new Error(`chirality wrong: got ${afterR[uIdx]}, want G`);
	// sexy move has order 6
	let t = s;
	for (let i = 0; i < 6; i++) t = applyMoves(t, parseAlg("R U R' U'"));
	if (!isSolved(t)) throw new Error('sexy^6 != identity');
	if (FACE_COLOR.U !== 'Y' || FACE_COLOR.D !== 'W') throw new Error('color scheme wrong');
	console.log('engine sanity OK');
}

// --- mass solve test ---
const N = Number(process.argv[2] ?? 300);
let totalMoves = 0;
let maxMoves = 0;
const t0 = Date.now();
for (let i = 0; i < N; i++) {
	const scramble = randomScramble(22);
	let sol;
	try {
		sol = solve(scramble);
	} catch (e) {
		console.error(`FAIL at #${i}, scramble: ${scramble.join(' ')}`);
		throw e;
	}
	// re-verify independently: apply scramble + all steps, must be solved
	let state = applyMoves(solvedState(), scramble);
	for (const stage of sol.stages)
		for (const step of stage.steps) state = applyMoves(state, step.moves);
	if (!isSolved(state)) {
		console.error(`VERIFY FAIL at #${i}, scramble: ${scramble.join(' ')}`);
		throw new Error('replay not solved');
	}
	totalMoves += sol.moveCount;
	maxMoves = Math.max(maxMoves, sol.moveCount);
}
const dt = Date.now() - t0;
console.log(
	`OK: ${N} scrambles solved. avg ${(totalMoves / N).toFixed(1)} moves, max ${maxMoves}, ${(dt / N).toFixed(1)} ms/solve`
);

// --- state-entry tests (scan mode) ---
{
	const { validateState, stateToString, stateFromString } = await import('../src/lib/cube');
	const { solveFromState } = await import('../src/lib/solver');
	for (let i = 0; i < 200; i++) {
		const state = applyMoves(solvedState(), randomScramble(25));
		const errs = validateState(state);
		if (errs.length) throw new Error(`valid state rejected: ${errs[0]}`);
		const sol = solveFromState(state);
		let s = state;
		for (const st of sol.stages) for (const step of st.steps) s = applyMoves(s, step.moves);
		if (!isSolved(s)) throw new Error('solveFromState replay failed');
	}
	// round trip
	const st0 = applyMoves(solvedState(), randomScramble(25));
	if (stateToString(stateFromString(stateToString(st0))) !== stateToString(st0))
		throw new Error('state string roundtrip failed');
	// tampered states must be rejected by validation or trial solve
	let rejected = 0;
	const N2 = 200;
	for (let i = 0; i < N2; i++) {
		const state = applyMoves(solvedState(), randomScramble(25));
		const a = Math.floor(Math.random() * 54);
		let b = Math.floor(Math.random() * 54);
		while (b === a || state[a] === state[b]) b = Math.floor(Math.random() * 54);
		[state[a], state[b]] = [state[b], state[a]];
		const errs = validateState(state);
		if (errs.length) {
			rejected++;
			continue;
		}
		try {
			solveFromState(state);
		} catch {
			rejected++;
		}
	}
	if (rejected !== N2) throw new Error(`tampered states accepted: ${N2 - rejected}/${N2}`);
	console.log(`state-entry OK: 200 solves, ${rejected}/${N2} tampered rejected`);
}
