<script lang="ts">
	import type { BoardProgress } from "../../../canvas/types";
	import { formatPercent } from "../../../lib/format";

	let { progress }: { progress: BoardProgress } = $props();

	const left = $derived(
		progress.correctPixels === undefined
			? undefined
			: progress.templatePixels - progress.correctPixels,
	);
</script>

<div class="progress-summary">
	{#if progress.boardPixels === 0}
		<p class="muted">Waiting for the board…</p>
	{:else if progress.templatePixels === 0}
		<p class="muted">No templates shown.</p>
	{:else if progress.correctPixels === undefined || left === undefined}
		<div class="progress-heading">
			<strong>Templates</strong>
			<span>{progress.templatePixels.toLocaleString()} px</span>
		</div>
		<p class="muted">
			{formatPercent(progress.templatePixels, progress.boardPixels, 2)} of
			the board. Waiting for the board to load to show progress…
		</p>
	{:else}
		<div class="progress-heading">
			<strong>Progress</strong>
			<span>{formatPercent(progress.correctPixels, progress.templatePixels)}</span>
		</div>
		<progress max={progress.templatePixels} value={progress.correctPixels}
		></progress>
		<p class="muted">
			{progress.correctPixels.toLocaleString()} / {progress.templatePixels.toLocaleString()}
			px correct ·
			{#if left === 0}
				all done
			{:else}
				{left.toLocaleString()} left
			{/if}
		</p>
	{/if}
</div>
