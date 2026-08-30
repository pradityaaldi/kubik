// Tutorial playback state (Svelte 5 runes).
import { type Color, type CubeState, applyMove, solvedState } from './cube';
import { solve, solveFromState } from './solver';

export interface UIStep {
	label: string;
	detail?: string;
	moves: string[];
	focus?: Color[][];
}

export interface UIStage {
	key: string;
	name: string;
	intro: string;
	steps: UIStep[];
}

export interface StepMeta {
	stage: number;
	step: number;
	start: number; // flat move index where this step begins
	end: number; // exclusive
}

export interface FlatMove {
	move: string;
	stage: number;
	step: number;
}

export class Player {
	scramble = $state<string[]>([]);
	stages = $state<UIStage[]>([]);
	flat = $state<FlatMove[]>([]);
	stepMetas = $state<StepMeta[]>([]);
	stageStarts = $state<number[]>([]);
	states = $state<CubeState[]>([solvedState()]);
	pointer = $state(0);
	playing = $state(false);
	busy = $state(false);
	speed = $state(300); // ms per quarter turn; 0 = instant
	anim = $state<{ move: string; id: number } | null>(null);

	private animResolve: (() => void) | null = null;
	private seq = 0;

	get total(): number {
		return this.flat.length;
	}

	get state(): CubeState {
		return this.states[this.pointer];
	}

	get done(): boolean {
		return this.total > 0 && this.pointer >= this.total;
	}

	/** The step the pointer is currently inside (or about to enter). */
	get currentMeta(): StepMeta | null {
		if (this.stepMetas.length === 0) return null;
		for (const m of this.stepMetas) {
			if (this.pointer < m.end) return m;
		}
		return this.stepMetas[this.stepMetas.length - 1];
	}

	get currentStage(): UIStage | null {
		const m = this.currentMeta;
		return m ? this.stages[m.stage] : null;
	}

	get currentStep(): UIStep | null {
		const m = this.currentMeta;
		return m ? this.stages[m.stage].steps[m.step] : null;
	}

	load(scramble: string[]) {
		const solution = solve(scramble);
		const stages: UIStage[] = [
			this.scrambleStage(scramble),
			...solution.stages
		];
		this.build(solvedState(), stages, scramble.length, scramble);
	}

	/** Start from an arbitrary (validated) state, e.g. a scanned real cube. */
	loadFromState(state: CubeState) {
		const solution = solveFromState(state);
		this.build([...state], solution.stages, 0, []);
	}

	private scrambleStage(scramble: string[]): UIStage {
		return {
			key: 'scramble',
			name: 'Acakan',
			intro:
				'Mulai dari kubus yang sudah selesai (pegang: kuning di atas, hijau menghadap kamu), lalu terapkan gerakan acakan ini ke kubusmu supaya sama dengan simulasi.',
			steps: [
				{
					label: 'Terapkan acakan ke kubusmu',
					detail:
						'Ikuti gerakan satu per satu. Setelah selesai, kubusmu dan kubus di layar akan identik.',
					moves: scramble
				}
			]
		};
	}

	private build(
		initial: CubeState,
		stages: UIStage[],
		startPointer: number,
		scramble: string[]
	) {
		const flat: FlatMove[] = [];
		const metas: StepMeta[] = [];
		const stageStarts: number[] = [];
		stages.forEach((stage, si) => {
			stageStarts.push(flat.length);
			stage.steps.forEach((step, pi) => {
				const start = flat.length;
				for (const move of step.moves) flat.push({ move, stage: si, step: pi });
				metas.push({ stage: si, step: pi, start, end: flat.length });
			});
		});

		const states: CubeState[] = [initial];
		for (const f of flat) states.push(applyMove(states[states.length - 1], f.move));

		this.playing = false;
		this.busy = false;
		this.anim = null;
		this.animResolve = null;
		this.scramble = scramble;
		this.stages = stages;
		this.flat = flat;
		this.stepMetas = metas;
		this.stageStarts = stageStarts;
		this.states = states;
		this.pointer = startPointer;
	}

	finishAnim() {
		const r = this.animResolve;
		this.animResolve = null;
		r?.();
	}

	async nextMove() {
		if (this.busy || this.pointer >= this.total) return;
		this.busy = true;
		const mv = this.flat[this.pointer].move;
		if (this.speed > 0) {
			await new Promise<void>((res) => {
				this.animResolve = res;
				this.anim = { move: mv, id: ++this.seq };
			});
		}
		this.anim = null;
		this.pointer++;
		this.busy = false;
	}

	prevMove() {
		this.playing = false;
		if (this.busy || this.pointer <= 0) return;
		this.pointer--;
	}

	/** Play until the end of the current step; toggles pause. */
	async playStep() {
		if (this.playing) {
			this.playing = false;
			return;
		}
		const meta = this.currentMeta;
		if (!meta || this.pointer >= meta.end) return;
		this.playing = true;
		while (this.playing && this.pointer < meta.end) {
			await this.nextMove();
		}
		this.playing = false;
	}

	gotoIndex(i: number) {
		this.playing = false;
		if (this.busy) return;
		this.pointer = Math.max(0, Math.min(this.total, i));
	}

	gotoStage(si: number) {
		this.gotoIndex(this.stageStarts[si] ?? 0);
	}

	gotoStep(meta: StepMeta) {
		this.gotoIndex(meta.start);
	}

	/** Jump to start of current step, or previous step if already at its start. */
	restartStep() {
		const meta = this.currentMeta;
		if (!meta) return;
		if (this.pointer > meta.start) this.gotoIndex(meta.start);
		else {
			const idx = this.stepMetas.indexOf(meta);
			if (idx > 0) this.gotoIndex(this.stepMetas[idx - 1].start);
		}
	}

	stepDone(meta: StepMeta): boolean {
		return this.pointer >= meta.end;
	}

	stageDone(si: number): boolean {
		const end = this.stageStarts[si + 1] ?? this.total;
		return this.pointer >= end;
	}

	stageActive(si: number): boolean {
		return this.currentMeta?.stage === si;
	}
}
