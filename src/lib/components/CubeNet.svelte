<script lang="ts">
	import { FACES, type CubeState } from '$lib/cube';

	let { cube, highlight = new Set<number>() }: { cube: CubeState; highlight?: Set<number> } =
		$props();

	// net layout offsets (row, col) per face, matching the engine's scan order
	const OFFSET: Record<string, [number, number]> = {
		U: [0, 3],
		L: [3, 0],
		F: [3, 3],
		R: [3, 6],
		B: [3, 9],
		D: [6, 3]
	};

	function cellPos(i: number): { r: number; c: number } {
		const face = FACES[Math.floor(i / 9)];
		const [ro, co] = OFFSET[face];
		const k = i % 9;
		return { r: ro + Math.floor(k / 3) + 1, c: co + (k % 3) + 1 };
	}
</script>

<div class="net" aria-label="Jaring kubus (tampilan 2D)">
	{#each cube as color, i}
		{@const p = cellPos(i)}
		<div
			class="cell"
			class:hl={highlight.has(i)}
			class:dim={highlight.size > 0 && !highlight.has(i)}
			style:grid-row={p.r}
			style:grid-column={p.c}
			style:background={`var(--c-${color})`}
		></div>
	{/each}
</div>

<style>
	.net {
		display: grid;
		grid-template-columns: repeat(12, var(--cell, 13px));
		grid-template-rows: repeat(9, var(--cell, 13px));
		gap: 2px;
		width: max-content;
	}
	.cell {
		border-radius: 2px;
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.35);
		transition: filter 0.25s ease;
	}
	.cell.dim {
		filter: brightness(0.42) saturate(0.6);
	}
	.cell.hl {
		animation: net-pulse 1.1s ease-in-out infinite;
		z-index: 1;
	}
	@keyframes net-pulse {
		0%,
		100% {
			box-shadow:
				0 0 0 2px rgb(255 255 255 / 0.95),
				0 0 8px 1px rgb(255 255 255 / 0.5);
		}
		50% {
			box-shadow:
				0 0 0 2px rgb(255 255 255 / 0.3),
				0 0 2px 0 rgb(255 255 255 / 0.1);
		}
	}
</style>
