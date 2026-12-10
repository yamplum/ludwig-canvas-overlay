<script lang="ts">
	import type { TemplateCoverage } from "../../../canvas/types";

	let { coverage }: { coverage: TemplateCoverage } = $props();

	const percent = $derived(
		((coverage.coveredPixels / coverage.totalPixels) * 100).toFixed(2),
	);
</script>

<div class="template-coverage">
	<span class="setting-label">
		<strong>Template area</strong>
		<span>Unique canvas pixels covered by enabled templates.</span>
	</span>
	<span class="template-coverage-value">
		{#if coverage.totalPixels > 0}
			{coverage.coveredPixels.toLocaleString()} / {coverage.totalPixels.toLocaleString()}
			px
			<span>{percent}%</span>
		{:else}
			Waiting for canvas…
		{/if}
	</span>
</div>
