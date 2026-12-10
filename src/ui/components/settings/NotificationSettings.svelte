<script lang="ts">
	import Setting from "../common/Setting.svelte";
	import SoundSetting from "./SoundSetting.svelte";
	import { notificationsEnabled } from "../../state/settings.svelte";
	import {
		notifyPixelReady,
		soundPlayer,
	} from "../../notifications/notify.svelte";

	// SoundSetting shows its own errors while its URL form is open.
	let soundFormOpen = $state(false);
</script>

<section>
	<h2>Notifications</h2>

	<div class="setting-group">
		<Setting
			title="System notification"
			description="Show a desktop notification when your pixel is ready or a template changes frame."
		>
			<input type="checkbox" bind:checked={notificationsEnabled.value} />
		</Setting>

		<button
			type="button"
			class="action"
			onclick={notifyPixelReady}
			disabled={!notificationsEnabled.value}
		>
			Test notification
		</button>

		<div
			class="setting-subgroup"
			class:disabled={!notificationsEnabled.value}
			aria-disabled={!notificationsEnabled.value}
		>
			<SoundSetting bind:editing={soundFormOpen} />
		</div>

		{#if soundPlayer.error && !soundFormOpen}
			<p class="error">{soundPlayer.error}</p>
		{/if}
	</div>
</section>
