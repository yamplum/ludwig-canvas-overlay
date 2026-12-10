<script lang="ts">
	import Setting from "../common/Setting.svelte";
	import UrlForm from "../common/UrlForm.svelte";
	import { normalizeHttpUrl } from "../../../lib/url";
	import {
		notificationSoundUrl,
		notificationsEnabled,
		soundEnabled,
	} from "../../state/settings.svelte";
	import { soundPlayer } from "../../notifications/notify.svelte";

	/** Whether the URL form is open (bindable, so the parent knows). */
	let { editing = $bindable(false) }: { editing?: boolean } = $props();

	let urlInput = $state("");

	const disabled = $derived(!notificationsEnabled.value || !soundEnabled.value);

	function startEditing() {
		urlInput = notificationSoundUrl.value;
		soundPlayer.error = "";
		editing = true;
	}

	function stopEditing() {
		soundPlayer.error = "";
		editing = false;
	}

	function save() {
		const url = normalizeHttpUrl(urlInput);

		if (!url) {
			soundPlayer.error = "Please enter a valid HTTP or HTTPS URL.";
			return;
		}

		notificationSoundUrl.value = url;
		stopEditing();
	}
</script>

<div class="sound-setting">
	<Setting
		title="Notification sound"
		description="Play a sound alongside desktop notifications."
	>
		<input
			type="checkbox"
			bind:checked={soundEnabled.value}
			disabled={!notificationsEnabled.value}
		/>
	</Setting>

	<div
		class="sound-configured"
		class:disabled={!soundEnabled.value}
		aria-disabled={disabled}
	>
		{#if editing}
			<UrlForm
				bind:value={urlInput}
				placeholder="https://example.com/notification.mp3"
				label="Notification sound URL"
				submitLabel="Save sound"
				error={soundPlayer.error}
				{disabled}
				onsubmit={save}
				oncancel={stopEditing}
			/>
		{:else}
			<p class="source-url">{notificationSoundUrl.value}</p>

			<div class="form-actions">
				<button
					type="button"
					class="small-button"
					onclick={() => void soundPlayer.play()}
					disabled={disabled || soundPlayer.playing}
				>
					{soundPlayer.playing ? "Playing…" : "▶ Preview"}
				</button>
				<button
					type="button"
					class="small-button"
					onclick={startEditing}
					{disabled}
				>
					Change
				</button>
			</div>
		{/if}
	</div>
</div>
