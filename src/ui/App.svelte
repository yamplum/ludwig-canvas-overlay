<script lang="ts">
	import { onMount } from "svelte";
	import type { Template } from "../templates/types";
	import type { BoardProgress } from "../canvas/types";
	import { CanvasOverlayController } from "../canvas/controller";
	import { FrameWatcher } from "../templates/frameWatcher";
	import { BOARD_CANVAS_SELECTOR } from "../site/dom";
	import { getCharityUrls } from "../site/charityLinks";
	import { watchPixelReady } from "../site/pixelReady";
	import { relocateDonateButton } from "../site/donateButton";
	import {
		focusDimMode,
		focusHighlight,
		focusMode,
		keepCanvasVisibleDuringRefresh,
		panelOpen,
		panelTab,
		templateDisplayMode,
	} from "./state/settings.svelte";
	import { sourceStore } from "./state/sources.svelte";
	import { visibility } from "./state/visibility.svelte";
	import { outline } from "./state/outline.svelte";
	import { clock } from "./state/clock.svelte";
	import {
		notifyFrameChanged,
		notifyPixelReady,
	} from "./notifications/notify.svelte";
	import SourcesSection from "./components/sources/SourcesSection.svelte";
	import DisplaySettings from "./components/settings/DisplaySettings.svelte";
	import NotificationSettings from "./components/settings/NotificationSettings.svelte";
	import ExperimentalSettings from "./components/settings/ExperimentalSettings.svelte";

	let controller = $state<CanvasOverlayController>();
	let panel = $state<HTMLElement>();
	let selectedTemplate = $state<Template>();
	let progress = $state<BoardProgress>({
		boardPixels: 0,
		templatePixels: 0,
		templates: new Map(),
	});

	const frameWatcher = new FrameWatcher(notifyFrameChanged);

	onMount(() => {
		controller = new CanvasOverlayController(BOARD_CANVAS_SELECTOR, {
			onTemplateSelected: (template) => (selectedTemplate = template),
			onProgress: (value) => (progress = value),
		});

		outline.navigate = (template) => {
			// Centre the template in the part of the board the panel leaves.
			const covered =
				panelOpen.value && panel ? panel.getBoundingClientRect().width : 0;
			controller?.navigateTo(template, covered);
		};

		const cleanups = [
			clock.start(),
			sourceStore.start(getCharityUrls()),
			watchPixelReady(notifyPixelReady),
			relocateDonateButton(),
		];

		return () => {
			for (const cleanup of cleanups) cleanup();
			frameWatcher.stop();
			controller?.destroy();
			controller = undefined;
		};
	});

	const visibleTemplates = $derived(
		visibility.visibleTemplates(sourceStore.sources),
	);

	$effect(() => {
		controller?.setTemplates(visibleTemplates.map((item) => item.template));
	});

	$effect(() => {
		controller?.setOptions({
			focusMode: focusMode.value,
			templateDisplayMode: templateDisplayMode.value,
			focusDimMode: focusDimMode.value,
			focusHighlight: focusHighlight.value,
			keepCanvasVisibleDuringRefresh: keepCanvasVisibleDuringRefresh.value,
		});
	});

	$effect(() => {
		controller?.outlineTemplate(outline.shown, outline.dim);
	});

	// Only visible templates send frame-change notifications.
	$effect(() => {
		frameWatcher.watch(visibleTemplates);
	});
</script>

<button
	class="toggle"
	class:active={panelOpen.value}
	onclick={() => (panelOpen.value = !panelOpen.value)}
	aria-label={panelOpen.value ? "Close panel" : "Open panel"}
	aria-expanded={panelOpen.value}
	aria-controls="panel"
>
	{#if panelOpen.value}✕{:else}☰{/if}
</button>

<aside
	bind:this={panel}
	id="panel"
	class:open={panelOpen.value}
	aria-hidden={!panelOpen.value}
	inert={!panelOpen.value}
>
	<header>
		<div>
			<h1>Ludwig Canvas Overlay</h1>
		</div>

		<button
			class="close"
			onclick={() => (panelOpen.value = false)}
			aria-label="Close panel"
		>
			✕
		</button>
	</header>

	<div class="tabs" role="tablist" aria-label="Panel">
		<button
			role="tab"
			aria-selected={panelTab.value === "templates"}
			onclick={() => (panelTab.value = "templates")}
		>
			Templates
		</button>
		<button
			role="tab"
			aria-selected={panelTab.value === "settings"}
			onclick={() => (panelTab.value = "settings")}
		>
			Settings
		</button>
	</div>

	<main>
		<div role="tabpanel">
			{#if panelTab.value === "templates"}
				<SourcesSection {progress} {selectedTemplate} />
			{:else}
				<DisplaySettings />
				<NotificationSettings />
				<ExperimentalSettings />
			{/if}
		</div>
	</main>

	<footer>Ludwig Canvas Overlay · v{__USERSCRIPT_VERSION__}</footer>
</aside>
