<script lang="ts">
	interface Props {
		value: string;
		placeholder: string;
		label: string;
		submitLabel: string;
		error?: string;
		disabled?: boolean;
		onsubmit: () => void;
		oncancel: () => void;
		oninput?: () => void;
	}

	let {
		value = $bindable(),
		placeholder,
		label,
		submitLabel,
		error = "",
		disabled = false,
		onsubmit,
		oncancel,
		oninput,
	}: Props = $props();
</script>

<form
	class="source-form"
	onsubmit={(event) => {
		event.preventDefault();
		if (!disabled) onsubmit();
	}}
>
	<input
		type="url"
		bind:value
		{oninput}
		{placeholder}
		aria-label={label}
		aria-invalid={!!error}
		{disabled}
		required
	/>

	{#if error}
		<p class="error">{error}</p>
	{/if}

	<div class="form-actions">
		<button type="submit" class="action" {disabled}>
			{submitLabel}
		</button>
		<button
			type="button"
			class="small-button cancel-button"
			onclick={oncancel}
			{disabled}
		>
			Cancel
		</button>
	</div>
</form>
