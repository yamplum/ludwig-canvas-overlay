<script lang="ts">
	import type { Template } from "../../../templates/types";
	import type { TemplateCoverage } from "../../../canvas/types";
	import { sourceStore } from "../../state/sources.svelte";
	import { visibility } from "../../state/visibility.svelte";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import AddSource from "./AddSource.svelte";
	import CoverageCounter from "./CoverageCounter.svelte";
	import SourceCard from "./SourceCard.svelte";

	interface Props {
		coverage: TemplateCoverage;
		selectedTemplate: Template | undefined;
	}

	let { coverage, selectedTemplate }: Props = $props();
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

	<CoverageCounter {coverage} />
	<AddSource />

	{#each sourceStore.sources as source (source.id)}
		<SourceCard {source} {selectedTemplate} />
	{/each}
</section>
