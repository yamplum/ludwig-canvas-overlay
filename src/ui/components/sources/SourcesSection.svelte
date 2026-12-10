<script lang="ts">
	import type { Template } from "../../../templates/types";
	import type { BoardProgress } from "../../../canvas/types";
	import { sourceStore } from "../../state/sources.svelte";
	import { visibility } from "../../state/visibility.svelte";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import AddSource from "./AddSource.svelte";
	import ProgressSummary from "./ProgressSummary.svelte";
	import SourceCard from "./SourceCard.svelte";

	interface Props {
		progress: BoardProgress;
		selectedTemplate: Template | undefined;
	}

	let { progress, selectedTemplate }: Props = $props();
</script>

<section>
	<div class="global-visibility-row">
		<h2>Template sources</h2>
		<VisibilityButton
			visible={visibility.all}
			label="all templates"
			onclick={() => visibility.toggleAll()}
		/>
	</div>

	<ProgressSummary {progress} />
	<AddSource />

	{#each sourceStore.sources as source (source.id)}
		<SourceCard {source} {selectedTemplate} progress={progress.templates} />
	{/each}
</section>
