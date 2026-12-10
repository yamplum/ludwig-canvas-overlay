<script lang="ts">
	import type { Template } from "../../../templates/types";
	import { getFrameIndex, getFrameWidth } from "../../../templates/animation";
	import { getTemplatePixels } from "../../../pixels/templatePixels";
	import { opaqueBounds } from "../../../pixels/bounds";
	import { clock } from "../../state/clock.svelte";

	let { template }: { template: Template } = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let empty = $state(false);

	const url = $derived(template.sources[0]);
	const frame = $derived(getFrameIndex(template, clock.now / 1000));

	// Templates are often mostly transparent (a whole-board image with a
	// small drawing in it), so show only the part that has pixels.
	$effect(() => {
		const target = canvas;
		if (!target || !url) return;

		let cancelled = false;

		getTemplatePixels(url, frame, getFrameWidth(template)).then(
			(pixels) => {
				if (cancelled) return;

				const bounds = pixels ? opaqueBounds(pixels) : undefined;
				empty = !bounds;
				if (!pixels || !bounds) return;

				target.width = bounds.width;
				target.height = bounds.height;
				target
					.getContext("2d")
					?.putImageData(
						pixels,
						-bounds.x,
						-bounds.y,
						bounds.x,
						bounds.y,
						bounds.width,
						bounds.height,
					);
			},
			() => {
				if (!cancelled) empty = true;
			},
		);

		return () => {
			cancelled = true;
		};
	});
</script>

{#if url && !empty}
	<canvas
		class="template-preview"
		bind:this={canvas}
		width="0"
		height="0"
		aria-label={`Preview of ${template.name}`}
	></canvas>
{:else}
	<div class="template-preview template-preview-empty">No image</div>
{/if}
