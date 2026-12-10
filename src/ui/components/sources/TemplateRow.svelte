<script lang="ts">
	import type { Template } from "../../../templates/types";
	import { visibility } from "../../state/visibility.svelte";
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
	}

	let { template, sourceId, key, selected }: Props = $props();
</script>

<div class="template-row" class:selected>
	<TemplateThumbnail {template} />

	<div class="template-details">
		<strong>{template.name}</strong>
		<span class="muted">
			{template.x}, {template.y}
			{#if template.sources.length > 1}
				· {template.sources.length} layers
			{/if}
		</span>
		<AnimationStatus {template} />
	</div>

	<VisibilityButton
		visible={visibility.isTemplateVisible(sourceId, key)}
		label={template.name}
		title="template"
		onclick={() => visibility.toggleTemplate(sourceId, key)}
	/>
</div>
