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

		{#if notificationsEnabled.value}
			<div class="setting-subgroup">
				<SoundSetting bind:editing={soundFormOpen} />

				<button type="button" class="action" onclick={notifyPixelReady}>
					Send a test notification
				</button>
			</div>
		{/if}

		{#if soundPlayer.error && !soundFormOpen}
			<p class="error">{soundPlayer.error}</p>
		{/if}
	</div>
</section>
