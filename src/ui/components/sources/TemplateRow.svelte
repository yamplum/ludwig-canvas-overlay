<script lang="ts">
	import type { Template } from "../../../templates/types";
	import type { TemplateProgress } from "../../../canvas/types";
	import { formatPercent } from "../../../lib/format";
	import { visibility } from "../../state/visibility.svelte";
	import { outline } from "../../state/outline.svelte";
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

	const pinned = $derived(outline.pinned === template);
	const left = $derived(progress ? progress.total - progress.correct : 0);

	// Don't leave the outline behind if this row goes away.
	$effect(() => {
		const current = template;
		return () => outline.forget(current);
	});
</script>

<!-- Hovering a row outlines its template on the board; clicking goes to it. -->
<div class="template-item">
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="template-row"
	class:selected
	class:pinned
	onmouseenter={() => (outline.hovered = template)}
	onmouseleave={() => outline.unhover(template)}
>
	<button
		type="button"
		class="template-main"
		aria-pressed={pinned}
		title={pinned ? "Stop outlining on the board" : "Go to this template on the board"}
		onclick={() => outline.toggle(template)}
		onfocus={() => (outline.hovered = template)}
		onblur={() => outline.unhover(template)}
	>
		<TemplateThumbnail {template} />

		<span class="template-details">
			<span class="template-title">
				<strong>{template.name}</strong>
				{#if progress && progress.total > 0}
					<span class="template-left" class:done={left === 0}>
						{left === 0 ? "done" : `${left.toLocaleString()} left`}
					</span>
				{/if}
			</span>
			<span class="muted">
				{template.x}, {template.y}
				{#if template.sources.length > 1}
					· {template.sources.length} layers
				{/if}
				{#if progress && progress.total > 0}
					· {formatPercent(progress.correct, progress.total, 0)}
				{/if}
			</span>
			{#if progress && progress.total > 0}
				<progress max={progress.total} value={progress.correct}></progress>
			{/if}
		</span>
	</button>

	<VisibilityButton
		visible={visibility.isTemplateVisible(sourceId, key)}
		label={template.name}
		title="template"
		onclick={() => visibility.toggleTemplate(sourceId, key)}
	/>
</div>

<AnimationStatus {template} />
</div>
