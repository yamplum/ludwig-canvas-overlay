<script lang="ts">
	interface Props {
		visible: boolean;
		/** Accessible name; prefixed with "Hide" or "Show". */
		label: string;
		/** Tooltip; prefixed with "Hide" or "Show". Defaults to `label`. */
		title?: string;
		onclick: () => void;
	}

	let { visible, label, title = label, onclick }: Props = $props();

	const verb = $derived(visible ? "Hide" : "Show");
</script>

<button
	type="button"
	class="small-button visibility-button"
	class:active={!visible}
	aria-pressed={visible}
	aria-label={`${verb} ${label}`}
	title={`${verb} ${title}`}
	{onclick}
>
	<svg
		viewBox="0 0 24 24"
		aria-hidden="true"
		focusable="false"
		style="width: 1.1em; height: 1.1em; display: block;"
	>
		<path
			d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linejoin="round"
		/>
		<circle
			cx="12"
			cy="12"
			r="3"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
		/>
		{#if !visible}
			<path
				d="m4 4 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/>
		{/if}
	</svg>
</button>
