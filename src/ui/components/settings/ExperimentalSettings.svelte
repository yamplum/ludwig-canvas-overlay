<script lang="ts">
	import Setting from "../common/Setting.svelte";
	import { keepCanvasVisibleDuringRefresh } from "../../state/settings.svelte";
</script>

<section>
	<h2>Experimental</h2>

	<p class="muted">May cause unexpected issues or behave unreliably.</p>

	<div class="setting-group">
		<Setting
			title="Prevent canvas flashing"
			description="Keep the canvas from briefly disappearing when it updates."
		>
			<input
				type="checkbox"
				bind:checked={keepCanvasVisibleDuringRefresh.value}
			/>
		</Setting>
	</div>
</section>
