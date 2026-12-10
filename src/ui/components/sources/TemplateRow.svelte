<script lang="ts">
	import type { Template } from "../../../templates/types";
	import { visibility } from "../../state/visibility.svelte";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import AnimationStatus from "./AnimationStatus.svelte";

	interface Props {
		template: Template;
		/** Visibility key, from templateKey(). */
		key: string;
		/** Highlighted because the user clicked one of its pixels. */
		selected: boolean;
	}

	let { template, key, selected }: Props = $props();

	const preview = $derived(template.sources[0]);
</script>

<div class="template-row" class:selected>
	{#if preview}
		<img
			class="template-preview"
			src={preview}
			alt={`Preview of ${template.name}`}
			loading="lazy"
		/>
	{:else}
		<div class="template-preview template-preview-empty">No image</div>
	{/if}

	<div class="template-details">
		<strong>{template.name}</strong>
		<span class="muted">
			{template.x}, {template.y}
			· {template.sources.length} image(s)
		</span>
		<AnimationStatus {template} />
	</div>

	<VisibilityButton
		visible={visibility.isTemplateVisible(key)}
		label={template.name}
		title="template"
		onclick={() => visibility.toggleTemplate(key)}
	/>
</div>
