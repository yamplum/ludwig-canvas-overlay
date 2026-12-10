<script lang="ts">
	import Setting from "../common/Setting.svelte";
	import {
		focusDimMode,
		focusMode,
		templateDisplayMode,
	} from "../../state/settings.svelte";
</script>

<section>
	<h2>Display</h2>

	<div class="setting-group">
		<Setting
			title="Focus mode"
			description="Dim everything outside the template areas."
		>
			<input type="checkbox" bind:checked={focusMode.value} />
		</Setting>

		{#if focusMode.value}
		<div class="setting-subgroup">
			<Setting
				title="Dimming"
				description="Choose how strongly areas outside templates are dimmed."
			>
				<select bind:value={focusDimMode.value}>
					<option value="partial">Partial dim</option>
					<option value="full">Full dim</option>
				</select>
			</Setting>

			<Setting
				title="Template pixels"
				description="Hide template pixels, show each as a dot, or fill the whole cell."
			>
				<select bind:value={templateDisplayMode.value}>
					<option value="off">Hidden</option>
					<option value="half">Dots</option>
					<option value="full">Filled</option>
				</select>
			</Setting>
		</div>
		{/if}
	</div>
</section>
