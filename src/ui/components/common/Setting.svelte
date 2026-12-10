<script lang="ts">
	import type { Snippet } from "svelte";

	interface Props {
		title: string;
		description: string;
		/** The control: a checkbox or a select. */
		children: Snippet;
	}

	let { title, description, children }: Props = $props();
</script>

<label class="setting-toggle">
	<span class="setting-label">
		<strong>{title}</strong>
		<span>{description}</span>
	</span>
	{@render children()}
</label>
