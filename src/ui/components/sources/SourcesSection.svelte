<script lang="ts">
	import type { Template } from "../../../templates/types";
	import type { BoardProgress } from "../../../canvas/types";
	import { sourceStore } from "../../state/sources.svelte";
	import { visibility } from "../../state/visibility.svelte";
	import { focusMode, templateView } from "../../state/settings.svelte";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import AddSource from "./AddSource.svelte";
	import ProgressSummary from "./ProgressSummary.svelte";
	import SourceCard from "./SourceCard.svelte";

	interface Props {
		progress: BoardProgress;
		selectedTemplate: Template | undefined;
	}

	let { progress, selectedTemplate }: Props = $props();

	let search = $state("");
	const query = $derived(search.trim().toLowerCase());

	const hasTemplates = $derived(
		sourceStore.sources.some(
			(source) => (source.templateSet?.templates.length ?? 0) > 0,
		),
	);
</script>

<section>
	<div class="section-heading">
		<h2>Templates</h2>
		<div class="section-actions">
			<button
				type="button"
				class="chip"
				aria-pressed={focusMode.value}
				title="Dim the board outside the templates"
				onclick={() => (focusMode.value = !focusMode.value)}
			>
				Focus
			</button>
			<VisibilityButton
				visible={visibility.all}
				label="all templates"
				onclick={() => visibility.toggleAll()}
			/>
		</div>
	</div>

	<ProgressSummary {progress} />

	{#if hasTemplates}
		<div class="template-toolbar">
			<input
				type="search"
				placeholder="Search templates"
				aria-label="Search templates"
				bind:value={search}
			/>
			<select aria-label="Which templates to list" bind:value={templateView.value}>
				<option value="all">All</option>
				<option value="todo">To do</option>
			</select>
		</div>
	{/if}

	{#each sourceStore.sources as source (source.id)}
		<SourceCard
			{source}
			{selectedTemplate}
			progress={progress.templates}
			{query}
			todoOnly={templateView.value === "todo"}
		/>
	{/each}

	<AddSource />
</section>
