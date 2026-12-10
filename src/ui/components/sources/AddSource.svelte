<script lang="ts">
	import UrlForm from "../common/UrlForm.svelte";
	import { sourceStore } from "../../state/sources.svelte";

	let adding = $state(false);
	let url = $state("");
	let error = $state("");

	function close() {
		adding = false;
		url = "";
		error = "";
	}

	function submit() {
		error = sourceStore.add(url) ?? "";
		if (!error) close();
	}
</script>

{#if adding}
	<UrlForm
		bind:value={url}
		placeholder="https://example.com/template.json"
		label="Template source URL"
		submitLabel="Import source"
		{error}
		onsubmit={submit}
		oncancel={close}
		oninput={() => (error = "")}
	/>
{:else}
	<button type="button" class="action" onclick={() => (adding = true)}>
		+ Add source
	</button>
{/if}
