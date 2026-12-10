<script lang="ts">
	import type { StoredTemplateSource, Template } from "../../../templates/types";
	import { sourceStore } from "../../state/sources.svelte";
	import {
		isSourceCollapsed,
		toggleSourceCollapsed,
	} from "../../state/settings.svelte";
	import { templateKeys, visibility } from "../../state/visibility.svelte";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import RemoveSourceButton from "./RemoveSourceButton.svelte";
	import TemplateRow from "./TemplateRow.svelte";

	interface Props {
		source: StoredTemplateSource;
		selectedTemplate: Template | undefined;
	}

	let { source, selectedTemplate }: Props = $props();

	const collapsed = $derived(isSourceCollapsed(source.id));
	const title = $derived(source.templateSet?.faction ?? source.url);
	const checking = $derived(sourceStore.checking[source.id] === true);
	const error = $derived(sourceStore.errors[source.url]);
	const keys = $derived(templateKeys(source.templateSet?.templates ?? []));
</script>

<article class="source-card">
	<div class="source-header">
		<button
			type="button"
			class="source-collapse"
			aria-expanded={!collapsed}
			aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
			onclick={() => toggleSourceCollapsed(source.id)}
		>
			<span class="source-chevron"> </span>
			<strong>{title}</strong>
		</button>

		<div class="source-actions">
			<VisibilityButton
				visible={visibility.isSourceVisible(source.id)}
				label="all templates in this source"
				title="source templates"
				onclick={() => visibility.toggleSource(source.id)}
			/>

			{#if source.contentHash}
				<button
					class="small-button"
					onclick={() => void sourceStore.checkForUpdates(source)}
					disabled={checking}
					aria-label="Check source for updates"
					title="Check for updates"
				>
					{checking ? "…" : "↻"}
				</button>
			{/if}

			<RemoveSourceButton onremove={() => sourceStore.remove(source)} />
		</div>
	</div>

	{#if source.pendingUpdate}
		<div class="update-notice">
			<span>Update available</span>
			<button
				class="small-button update-button"
				onclick={() => void sourceStore.acceptUpdate(source)}
			>
				Update source
			</button>
		</div>
	{/if}

	{#if !collapsed}
		<div class="source-content">
			<p class="source-url">{source.url}</p>

			{#if source.parentUrl}
				<p class="muted">Whitelisted by: {source.parentUrl}</p>
			{/if}

			{#if error}
				<p class="error">{error}</p>
			{:else if source.templateSet}
				<p class="muted">
					{source.templateSet.templates.length} templates
					{#if source.lastCheckedAt}
						· Checked {new Date(source.lastCheckedAt).toLocaleString()}
					{/if}
				</p>

				<div class="template-list">
					{#each source.templateSet.templates as template, index (index)}
						<TemplateRow
							{template}
							sourceId={source.id}
							key={keys[index]}
							selected={selectedTemplate === template}
						/>
					{/each}
				</div>
			{:else}
				<p class="muted">Loading source…</p>
			{/if}
		</div>
	{/if}
</article>
