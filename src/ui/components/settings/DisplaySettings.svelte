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

		<div
			class="setting-subgroup"
			class:disabled={!focusMode.value}
			aria-disabled={!focusMode.value}
		>
			<Setting
				title="Dimming"
				description="Choose how strongly areas outside templates are dimmed."
			>
				<select bind:value={focusDimMode.value} disabled={!focusMode.value}>
					<option value="partial">Partial dim</option>
					<option value="full">Full dim</option>
				</select>
			</Setting>

			<Setting
				title="Template visibility"
				description="Choose whether templates are hidden, shown at 50%, or fill each cell."
			>
				<select
					bind:value={templateDisplayMode.value}
					disabled={!focusMode.value}
				>
					<option value="off">Off</option>
					<option value="half">50%</option>
					<option value="full">Full size</option>
				</select>
			</Setting>
		</div>
	</div>
</section>
