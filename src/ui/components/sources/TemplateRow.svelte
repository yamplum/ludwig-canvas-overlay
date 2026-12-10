<script lang="ts">
	import type { Template } from "../../../templates/types";
	import type { TemplateProgress } from "../../../canvas/types";
	import { formatPercent } from "../../../lib/format";
	import { visibility } from "../../state/visibility.svelte";
	import { hoveredTemplate } from "../../state/hover.svelte";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import AnimationStatus from "./AnimationStatus.svelte";
	import TemplateThumbnail from "./TemplateThumbnail.svelte";

	interface Props {
		template: Template;
		sourceId: string;
		/** Visibility key, from templateKeys(). */
		key: string;
		/** Highlighted because the user clicked one of its pixels. */
		selected: boolean;
		/** Unknown while the template is hidden or the board can't be read. */
		progress?: TemplateProgress;
	}

	let { template, sourceId, key, selected, progress }: Props = $props();

	// Don't leave the outline behind if this row goes away while hovered.
	$effect(() => {
		const current = template;
		return () => hoveredTemplate.clear(current);
	});
</script>

<!-- Hovering a row outlines its template on the board. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="template-row"
	class:selected
	onmouseenter={() => (hoveredTemplate.value = template)}
	onmouseleave={() => hoveredTemplate.clear(template)}
	onfocusin={() => (hoveredTemplate.value = template)}
	onfocusout={() => hoveredTemplate.clear(template)}
>
	<TemplateThumbnail {template} />

	<div class="template-details">
		<strong>{template.name}</strong>
		<span class="muted">
			{template.x}, {template.y}
			{#if template.sources.length > 1}
				· {template.sources.length} layers
			{/if}
		</span>
		{#if progress && progress.total > 0}
			<div class="template-progress muted">
				<span>
					{formatPercent(progress.correct, progress.total, 0)} ·
					{#if progress.correct === progress.total}
						done
					{:else}
						{(progress.total - progress.correct).toLocaleString()} left
					{/if}
				</span>
				<progress max={progress.total} value={progress.correct}></progress>
			</div>
		{/if}
		<AnimationStatus {template} />
	</div>

	<VisibilityButton
		visible={visibility.isTemplateVisible(sourceId, key)}
		label={template.name}
		title="template"
		onclick={() => visibility.toggleTemplate(sourceId, key)}
	/>
</div>
