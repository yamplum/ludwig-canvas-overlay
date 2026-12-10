<script lang="ts">
	import type { StoredTemplateSource, Template } from "../../../templates/types";
	import type { TemplateProgress } from "../../../canvas/types";
	import { sourceStore } from "../../state/sources.svelte";
	import {
		isSourceCollapsed,
		toggleSourceCollapsed,
	} from "../../state/settings.svelte";
	import { templateKeys, visibility } from "../../state/visibility.svelte";
	import { clock } from "../../state/clock.svelte";
	import { formatTimeAgo, plural } from "../../../lib/format";
	import { normalizeHttpUrl } from "../../../lib/url";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import RemoveSourceButton from "./RemoveSourceButton.svelte";
	import TemplateRow from "./TemplateRow.svelte";

	interface Props {
		source: StoredTemplateSource;
		selectedTemplate: Template | undefined;
		/** Progress of the templates being drawn. */
		progress: Map<Template, TemplateProgress>;
	}

	let { source, selectedTemplate, progress }: Props = $props();

	const collapsed = $derived(isSourceCollapsed(source.id));

	const parent = $derived(
		source.parentUrl
			? sourceStore.sources.find((item) => item.url === source.parentUrl)
			: undefined,
	);
	/** The name the parent's whitelist gives this source. */
	const whitelistName = $derived(
		parent?.templateSet?.whitelist?.find(
			(entry) => normalizeHttpUrl(entry.url, parent.url) === source.url,
		)?.name,
	);
	const title = $derived(
		source.templateSet?.faction ?? whitelistName ?? source.url,
	);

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
			<p class="source-url" title={source.url}>{source.url}</p>

			{#if source.parentUrl}
				<p class="muted">
					Added by {parent?.templateSet?.faction ?? source.parentUrl}
				</p>
			{/if}

			{#if error}
				<div class="source-error">
					<p class="error">{error}</p>
					<button
						type="button"
						class="small-button"
						disabled={checking}
						onclick={() =>
							void (source.contentHash
								? sourceStore.checkForUpdates(source)
								: sourceStore.load(source, { forceRefresh: true }))}
					>
						{checking ? "Retrying…" : "Retry"}
					</button>
				</div>
			{/if}

			{#if source.templateSet}
				<p class="muted">
					{plural(source.templateSet.templates.length, "template")}
					{#if source.lastCheckedAt}
						<span
							title={new Date(source.lastCheckedAt).toLocaleString()}
						>
							· checked {formatTimeAgo(source.lastCheckedAt, clock.now)}
						</span>
					{/if}
				</p>

				<div class="template-list">
					{#each source.templateSet.templates as template, index (index)}
						<TemplateRow
							{template}
							sourceId={source.id}
							key={keys[index]}
							selected={selectedTemplate === template}
							progress={progress.get(template)}
						/>
					{/each}
				</div>
			{:else if !error}
				<p class="muted">Loading source…</p>
			{/if}
		</div>
	{/if}
</article>
