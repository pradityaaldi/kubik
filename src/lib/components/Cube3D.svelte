<script lang="ts">
	import { AXIS, type CubeState, type Face, type Vec, stickerIndex } from '$lib/cube';

	let {
		cube,
		anim = null,
		speed = 300,
		highlight = new Set<number>(),
		onDone = () => {}
	}: {
		cube: CubeState;
		anim?: { move: string; id: number } | null;
		speed?: number;
		highlight?: Set<number>;
		onDone?: () => void;
	} = $props();

	// orbit
	let rx = $state(-26);
	let ry = $state(-34);
	let dragging = false;
	let lastX = 0;
	let lastY = 0;

	function onPointerDown(e: PointerEvent) {
		dragging = true;
		lastX = e.clientX;
		lastY = e.clientY;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function onPointerMove(e: PointerEvent) {
		if (!dragging) return;
		ry += (e.clientX - lastX) * 0.45;
		rx -= (e.clientY - lastY) * 0.45;
		rx = Math.max(-80, Math.min(30, rx));
		lastX = e.clientX;
		lastY = e.clientY;
	}
	function onPointerUp() {
		dragging = false;
	}

	// layer turn animation
	let angle = $state(0);
	let animFace = $state<Face | null>(null);
	let raf = 0;

	$effect(() => {
		const a = anim;
		if (!a) {
			angle = 0;
			animFace = null;
			return;
		}
		const face = a.move[0] as Face;
		const q = a.move.endsWith('2') ? 2 : a.move.endsWith("'") ? -1 : 1;
		animFace = face;
		angle = 0;
		const target = 90 * q;
		const dur = Math.max(1, speed * (Math.abs(q) === 2 ? 1.6 : 1));
		if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
			onDone();
			return;
		}
		const t0 = performance.now();
		const tick = (t: number) => {
			const p = Math.min(1, (t - t0) / dur);
			const e = 1 - Math.pow(1 - p, 3);
			angle = target * e;
			if (p < 1) raf = requestAnimationFrame(tick);
			else onDone();
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});

	const positions: Vec[] = [];
	for (let x = -1; x <= 1; x++)
		for (let y = -1; y <= 1; y++)
			for (let z = -1; z <= 1; z++) {
				if (x === 0 && y === 0 && z === 0) continue;
				positions.push([x, y, z]);
			}

	const faceDefs: { n: Vec; css: string }[] = [
		{ n: [0, 0, 1], css: '' },
		{ n: [0, 0, -1], css: 'rotateY(180deg)' },
		{ n: [1, 0, 0], css: 'rotateY(90deg)' },
		{ n: [-1, 0, 0], css: 'rotateY(-90deg)' },
		{ n: [0, 1, 0], css: 'rotateX(90deg)' },
		{ n: [0, -1, 0], css: 'rotateX(-90deg)' }
	];

	function idxOf(pos: Vec, n: Vec): number {
		if (pos[0] * n[0] + pos[1] * n[1] + pos[2] * n[2] !== 1) return -1;
		return stickerIndex(pos, n);
	}

	function inLayer(pos: Vec, face: Face | null): boolean {
		if (!face) return false;
		const n = AXIS[face];
		return pos[0] * n[0] + pos[1] * n[1] + pos[2] * n[2] === 1;
	}

	function cubieTransform(pos: Vec, moving: boolean, ang: number, face: Face | null): string {
		const t = `translate3d(calc(var(--d) * ${pos[0]}), calc(var(--d) * ${-pos[1]}), calc(var(--d) * ${pos[2]}))`;
		if (!moving || !face) return t;
		const n = AXIS[face];
		return `rotate3d(${n[0]}, ${-n[1]}, ${n[2]}, ${ang}deg) ${t}`;
	}
</script>

<div
	class="viewport"
	role="img"
	aria-label="Simulasi kubus Rubik 3D. Seret untuk memutar pandangan."
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
>
	<div class="scene">
		<div class="cube" style:transform={`rotateX(${rx}deg) rotateY(${ry}deg)`}>
			{#each positions as pos (pos.join(','))}
				<div
					class="cubie"
					style:transform={cubieTransform(pos, inLayer(pos, animFace), angle, animFace)}
				>
					{#each faceDefs as fd}
						{@const idx = idxOf(pos, fd.n)}
						{@const c = idx >= 0 ? cube[idx] : null}
						<div
							class="cface"
							class:sticker={c !== null}
							class:hl={idx >= 0 && highlight.has(idx)}
							class:dim={idx >= 0 && highlight.size > 0 && !highlight.has(idx)}
							style:transform={`${fd.css} translateZ(calc(var(--d) / 2))`}
							style:background={c ? `var(--c-${c})` : 'var(--plastic)'}
						></div>
					{/each}
				</div>
			{/each}
		</div>
	</div>
</div>

<style>
	.viewport {
		--d: clamp(52px, 9vw, 74px);
		width: 100%;
		display: flex;
		justify-content: center;
		align-items: center;
		padding: calc(var(--d) * 0.9) 0;
		cursor: grab;
		touch-action: none;
		user-select: none;
	}
	.viewport:active {
		cursor: grabbing;
	}
	.scene {
		perspective: 1100px;
		width: calc(var(--d) * 3);
		height: calc(var(--d) * 3);
	}
	.cube {
		width: 100%;
		height: 100%;
		position: relative;
		transform-style: preserve-3d;
	}
	.cubie {
		position: absolute;
		left: calc(50% - var(--d) / 2);
		top: calc(50% - var(--d) / 2);
		width: var(--d);
		height: var(--d);
		transform-style: preserve-3d;
	}
	.cface {
		position: absolute;
		inset: 0;
		border: 3px solid var(--plastic);
		border-radius: 14%;
		background-clip: padding-box;
		backface-visibility: hidden;
	}
	.cface.sticker {
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06);
		transition: filter 0.25s ease;
	}
	.cface.dim {
		filter: brightness(0.42) saturate(0.6);
	}
	.cface.hl {
		animation: pulse 1.1s ease-in-out infinite;
	}
	@keyframes pulse {
		0%,
		100% {
			box-shadow:
				inset 0 0 0 3px rgb(255 255 255 / 0.95),
				0 0 16px 2px rgb(255 255 255 / 0.55);
		}
		50% {
			box-shadow:
				inset 0 0 0 3px rgb(255 255 255 / 0.35),
				0 0 6px 0 rgb(255 255 255 / 0.15);
		}
	}
</style>
