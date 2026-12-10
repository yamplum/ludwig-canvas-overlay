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
	import { formatPercent, formatTimeAgo, plural } from "../../../lib/format";
	import { normalizeHttpUrl } from "../../../lib/url";
	import VisibilityButton from "../common/VisibilityButton.svelte";
	import RemoveSourceButton from "./RemoveSourceButton.svelte";
	import TemplateRow from "./TemplateRow.svelte";

	interface Props {
		source: StoredTemplateSource;
		selectedTemplate: Template | undefined;
		/** Progress of the templates being drawn. */
		progress: Map<Template, TemplateProgress>;
		/** Lower-case search text; empty shows every template. */
		query: string;
		/** Hide finished templates and list those with most left first. */
		todoOnly: boolean;
	}

	let { source, selectedTemplate, progress, query, todoOnly }: Props =
		$props();

	// A search looks inside collapsed sources too.
	const collapsed = $derived(isSourceCollapsed(source.id) && query === "");

	const templates = $derived(source.templateSet?.templates ?? []);
	const keys = $derived(templateKeys(templates));

	function pixelsLeft(template: Template): number {
		const item = progress.get(template);
		return item ? item.total - item.correct : 0;
	}

	const rows = $derived.by(() => {
		let list = templates.map((template, index) => ({
			template,
			key: keys[index],
		}));

		if (query) {
			list = list.filter(({ template }) =>
				template.name.toLowerCase().includes(query),
			);
		}

		if (todoOnly) {
			// Templates without progress (hidden ones) can't be "done".
			list = list
				.filter(({ template }) => {
					const item = progress.get(template);
					return !item || item.correct < item.total;
				})
				.sort((a, b) => pixelsLeft(b.template) - pixelsLeft(a.template));
		}

		return list;
	});

	/** Over the templates being drawn, so hidden ones don't count. */
	const sourceProgress = $derived.by(() => {
		let correct = 0;
		let total = 0;

		for (const template of templates) {
			const item = progress.get(template);
			if (!item) continue;
			correct += item.correct;
			total += item.total;
		}

		return total > 0 ? { correct, total } : undefined;
	});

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
</script>

{#if !(query && rows.length === 0)}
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
			{#if sourceProgress}
				<span class="source-progress">
					{formatPercent(sourceProgress.correct, sourceProgress.total, 0)}
				</span>
			{/if}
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
					{#each rows as { template, key } (key)}
						<TemplateRow
							{template}
							sourceId={source.id}
							{key}
							selected={selectedTemplate === template}
							progress={progress.get(template)}
						/>
					{:else}
						{#if todoOnly && templates.length > 0}
							<p class="muted empty-list">
								All done here.
							</p>
						{/if}
					{/each}
				</div>
			{:else if !error}
				<p class="muted">Loading source…</p>
			{/if}
		</div>
	{/if}
</article>
{/if}
