<script lang="ts">
	import type { Template } from "../../../templates/types";
	import {
		getAnimation,
		getFrameIndex,
		getNextFrameTimestamp,
	} from "../../../templates/animation";
	import { formatDuration } from "../../../lib/format";
	import { clock } from "../../state/clock.svelte";

	let { template }: { template: Template } = $props();

	const animation = $derived(getAnimation(template));

	const status = $derived.by(() => {
		if (!animation) return undefined;

		const nowSeconds = clock.now / 1000;
		const nextFrame = getNextFrameTimestamp(template, nowSeconds);

		return {
			frameCount: animation.frameCount,
			frameNumber: getFrameIndex(template, nowSeconds) + 1,
			timingAvailable:
				animation.timing !== undefined &&
				animation.frameWidth !== undefined,
			nextFrameIn:
				nextFrame === undefined ? undefined : nextFrame - nowSeconds,
		};
	});
</script>

{#if status}
	<div class="template-animation-info">
		<div class="animation-status">
			<strong class="animation-frame">
				Frame {status.frameNumber}
				<span>of {status.frameCount}</span>
			</strong>

			{#if !status.timingAvailable}
				<span class="animation-countdown">Timing unavailable</span>
			{:else if status.nextFrameIn === undefined}
				<span class="animation-countdown final-frame">Final frame</span>
			{:else}
				<span class="animation-countdown">
					Next frame in
					<strong>{formatDuration(status.nextFrameIn)}</strong>
				</span>
			{/if}
		</div>

		<div
			class="animation-progress"
			role="progressbar"
			aria-label={`Frame ${status.frameNumber} of ${status.frameCount}`}
			aria-valuemin="1"
			aria-valuemax={status.frameCount}
			aria-valuenow={status.frameNumber}
		>
			<div
				class="animation-progress-fill"
				style={`width: ${(status.frameNumber / status.frameCount) * 100}%`}
			></div>
		</div>
	</div>
{/if}
