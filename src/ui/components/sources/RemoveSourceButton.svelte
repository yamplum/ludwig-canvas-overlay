<script lang="ts">
	/** Two-step delete: the first click asks for confirmation. */
	let { onremove }: { onremove: () => void } = $props();

	let confirming = $state(false);
</script>

{#if confirming}
	<button
		type="button"
		class="small-button remove-confirm"
		onmouseleave={() => (confirming = false)}
		onclick={onremove}
		aria-label="Confirm source deletion"
	>
		Delete?
	</button>
{:else}
	<button
		type="button"
		class="small-button remove-button"
		onclick={() => (confirming = true)}
		aria-label="Remove source"
		title="Remove source"
	>
		✕
	</button>
{/if}
