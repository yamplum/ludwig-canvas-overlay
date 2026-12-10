<script lang="ts">
	import Setting from "../common/Setting.svelte";
	import {
		focusDimMode,
		focusHighlight,
		focusMode,
		templateDisplayMode,
	} from "../../state/settings.svelte";
</script>

<section>
	<h2>Display</h2>

	<div class="setting-group">
		<Setting
			title="Focus mode"
			description="Dim the board except the templates, or only the pixels they still need."
		>
			<input type="checkbox" bind:checked={focusMode.value} />
		</Setting>

		{#if focusMode.value}
		<div class="setting-subgroup">
			<Setting
				title="Undimmed"
				description="Show the whole template, or only pixels that don't match it yet."
			>
				<select bind:value={focusHighlight.value}>
					<option value="remaining">Pixels left</option>
					<option value="template">Whole template</option>
				</select>
			</Setting>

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
