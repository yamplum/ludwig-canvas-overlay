<script lang="ts">
	import { onMount } from "svelte";
	import { GM_getValue, GM_setValue, GM_notification } from "$";
	import type {
		TemplateSet,
		StoredTemplateSource,
		Template,
	} from "../templates/types";
	import { getSources, saveSources } from "../templates/storage";
	import { fetchTemplateSetSnapshot } from "../templates/parser";
	import { CanvasOverlayController } from "../templates/controller";

	const UPDATE_CHECK_INTERVAL = 5 * 60 * 1000;

	const PANEL_OPEN_KEY = "panelOpen";
	const COLLAPSED_SOURCES_KEY = "collapsedSources";
	const NOTIFICATION_SOUND_URL_KEY = "pixelReadySoundUrl";
	const NOTIFICATIONS_ENABLED_KEY = "notificationsEnabled";
	const SOUND_ENABLED_KEY = "notificationSoundEnabled";
	const FOCUS_MODE_KEY = "focusModeEnabled";
	const TEMPLATE_DISPLAY_MODE_KEY = "templateDisplayMode";
	const FOCUS_DIM_MODE_KEY = "focusDimMode";
	const KEEP_CANVAS_VISIBLE_DURING_REFRESH_KEY =
		"keepCanvasVisibleDuringRefresh";

	const DEFAULT_NOTIFICATION_SOUND_URL =
		"https://pxls.daavko.moe/sounds/wan-wan.mp3";

	const MAX_TIMEOUT = 2_147_000_000;

	interface AnimatedTemplate {
		key: string;
		template: Template;
	}

	interface ObservedFrame {
		signature: string;
		frame: number;
	}

	interface TemplateCoverage {
		coveredPixels: number;
		totalPixels: number;
	}

	interface TemplateAnimationInfo {
		frameCount: number;
		frameWidth?: number;
		frameIndex: number;
		timingAvailable: boolean;
		nextFrameIn?: number;
	}

	let open = $state(false);

	let sources = $state<StoredTemplateSource[]>([]);
	let errors = $state<Record<string, string>>({});
	let checking = $state<Record<string, boolean>>({});
	let collapsedSources = $state<Record<string, boolean>>({});
	let confirmingSourceRemoval = $state<string | undefined>(undefined);

	let addingSource = $state(false);
	let templateUrl = $state("");
	let sourceUrlError = $state("");

	let allTemplatesVisible = $state(true);
	let sourceVisibility = $state<Record<string, boolean>>({});
	let templateVisibility = $state<Record<string, boolean>>({});
	let focusMode = $state(false);
	let templateDisplayMode = $state<"off" | "half" | "full">("half");
	let focusDimMode = $state<"partial" | "full">("partial");
	let keepCanvasVisibleDuringRefresh = $state(false);
	let templateCoverage = $state<TemplateCoverage>({
		coveredPixels: 0,
		totalPixels: 0,
	});

	let controller = $state<CanvasOverlayController | undefined>(undefined);
	let selectedTemplate = $state<Template | undefined>(undefined);

	let notificationsEnabled = $state(true);
	let soundEnabled = $state(true);
	let notificationSoundUrl = $state(DEFAULT_NOTIFICATION_SOUND_URL);
	let soundUrlInput = $state(DEFAULT_NOTIFICATION_SOUND_URL);
	let soundError = $state("");
	let addingSoundUrl = $state(false);
	let playingSound = $state(false);

	// Drives the visible countdowns in the template list.
	let clockNow = $state(Date.now());
	let frameNotificationTimer: number | undefined;
	let lastObservedFrames = new Map<string, ObservedFrame>();

	function setPanelOpen(value: boolean) {
		open = value;
		void GM_setValue(PANEL_OPEN_KEY, value);
	}

	function setFocusMode(value: boolean) {
		focusMode = value;
		void GM_setValue(FOCUS_MODE_KEY, value);
	}

	function setTemplateDisplayMode(value: "off" | "half" | "full") {
		templateDisplayMode = value;
		void GM_setValue(TEMPLATE_DISPLAY_MODE_KEY, value);
	}

	function setFocusDimMode(value: "partial" | "full") {
		focusDimMode = value;
		void GM_setValue(FOCUS_DIM_MODE_KEY, value);
	}

	function setKeepCanvasVisibleDuringRefresh(value: boolean) {
		keepCanvasVisibleDuringRefresh = value;
		void GM_setValue(KEEP_CANVAS_VISIBLE_DURING_REFRESH_KEY, value);
	}

	function setNotificationsEnabled(value: boolean) {
		notificationsEnabled = value;
		void GM_setValue(NOTIFICATIONS_ENABLED_KEY, value);
	}

	function setSoundEnabled(value: boolean) {
		soundEnabled = value;
		void GM_setValue(SOUND_ENABLED_KEY, value);
	}

	function toggleSourceCollapsed(sourceId: string) {
		collapsedSources = {
			...collapsedSources,
			[sourceId]: !collapsedSources[sourceId],
		};

		void GM_setValue(COLLAPSED_SOURCES_KEY, collapsedSources);
	}

	function isSourceCollapsed(sourceId: string): boolean {
		return collapsedSources[sourceId] === true;
	}

	function templateKey(sourceId: string, index: number): string {
		return `${sourceId}:${index}`;
	}

	function getAllTemplates(): Template[] {
		if (!allTemplatesVisible) return [];

		return sources.flatMap((source) => {
			if (sourceVisibility[source.id] === false) return [];

			return (source.templateSet?.templates ?? []).filter(
				(_, index) =>
					templateVisibility[templateKey(source.id, index)] !== false,
			);
		});
	}

	function getAnimatedTemplates(): AnimatedTemplate[] {
		return sources.flatMap((source) =>
			(source.templateSet?.templates ?? []).map((template, index) => ({
				key: templateKey(source.id, index),
				template,
			})),
		);
	}

	function isSourceVisible(sourceId: string): boolean {
		return sourceVisibility[sourceId] !== false;
	}

	function toggleSourceVisibility(sourceId: string) {
		sourceVisibility = {
			...sourceVisibility,
			[sourceId]: !isSourceVisible(sourceId),
		};
	}

	function toggleAllTemplatesVisibility() {
		allTemplatesVisible = !allTemplatesVisible;
	}

	function toggleTemplateVisibility(key: string) {
		templateVisibility = {
			...templateVisibility,
			[key]: templateVisibility[key] === false,
		};
	}

	function updateSourceRecord(updated: StoredTemplateSource) {
		sources = sources.map((source) =>
			source.id === updated.id ? updated : source,
		);
		void saveSources(sources);
	}

	function setError(url: string, message?: string) {
		const next = { ...errors };
		if (message) next[url] = message;
		else delete next[url];
		errors = next;
	}

	function normalizeHttpUrl(
		value: string,
		baseUrl?: string,
	): string | undefined {
		try {
			const url = baseUrl ? new URL(value, baseUrl) : new URL(value);
			if (url.protocol !== "http:" && url.protocol !== "https:") return;
			return url.href;
		} catch {
			return;
		}
	}

	function getFrameCount(template: Template): number | undefined {
		return Number.isInteger(template.frameCount) &&
			template.frameCount !== undefined &&
			template.frameCount > 1
			? template.frameCount
			: undefined;
	}

	function getCurrentFrameIndex(
		template: Template,
		nowSeconds: number,
	): number {
		const frameCount = getFrameCount(template);
		const secondsPerFrame = template.secondsPerFrame;
		const startTimestamp = template.startTimestamp;

		if (
			frameCount === undefined ||
			typeof template.frameWidth !== "number" ||
			!Number.isFinite(template.frameWidth) ||
			template.frameWidth <= 0 ||
			typeof secondsPerFrame !== "number" ||
			!Number.isFinite(secondsPerFrame) ||
			secondsPerFrame <= 0 ||
			typeof startTimestamp !== "number" ||
			!Number.isFinite(startTimestamp)
		) {
			return 0;
		}

		if (nowSeconds < startTimestamp) return 0;

		const elapsedFrames = Math.floor(
			(nowSeconds - startTimestamp) / secondsPerFrame,
		);

		// Animations are one-shot: the final frame persists indefinitely.
		return Math.min(frameCount - 1, Math.max(0, elapsedFrames));
	}

	function getTemplateAnimationInfo(
		template: Template,
		nowMilliseconds: number,
	): TemplateAnimationInfo | undefined {
		const frameCount = getFrameCount(template);
		if (frameCount === undefined) return undefined;

		const frameWidth =
			typeof template.frameWidth === "number" &&
			Number.isFinite(template.frameWidth) &&
			template.frameWidth > 0
				? template.frameWidth
				: undefined;

		const secondsPerFrame = template.secondsPerFrame;
		const startTimestamp = template.startTimestamp;
		const hasTiming =
			typeof secondsPerFrame === "number" &&
			Number.isFinite(secondsPerFrame) &&
			secondsPerFrame > 0 &&
			typeof startTimestamp === "number" &&
			Number.isFinite(startTimestamp);

		const nowSeconds = nowMilliseconds / 1000;
		const frameIndex = getCurrentFrameIndex(template, nowSeconds);

		if (!hasTiming || frameWidth === undefined) {
			return {
				frameCount,
				frameWidth,
				frameIndex,
				timingAvailable: false,
			};
		}

		if (frameIndex >= frameCount - 1) {
			return {
				frameCount,
				frameWidth,
				frameIndex,
				timingAvailable: true,
			};
		}

		const nextBoundary =
			startTimestamp! + (frameIndex + 1) * secondsPerFrame!;

		return {
			frameCount,
			frameWidth,
			frameIndex,
			timingAvailable: true,
			nextFrameIn: Math.max(0, nextBoundary - nowSeconds),
		};
	}

	function formatDuration(totalSeconds: number): string {
		const seconds = Math.max(0, Math.ceil(totalSeconds));
		const days = Math.floor(seconds / 86400);
		const hours = Math.floor((seconds % 86400) / 3600);
		const minutes = Math.floor((seconds % 3600) / 60);
		const remainingSeconds = seconds % 60;
		const time = [hours, minutes, remainingSeconds]
			.map((part) => String(part).padStart(2, "0"))
			.join(":");

		return days > 0 ? `${days}d ${time}` : time;
	}

	function getAnimationSignature(template: Template): string {
		return [
			template.frameCount ?? "",
			template.frameWidth ?? "",
			template.secondsPerFrame ?? "",
			template.startTimestamp ?? "",
		].join(":");
	}

	function getNextFrameTimestamp(
		template: Template,
		nowSeconds: number,
	): number | undefined {
		const frameCount = getFrameCount(template);
		const secondsPerFrame = template.secondsPerFrame;
		const startTimestamp = template.startTimestamp;

		if (
			frameCount === undefined ||
			typeof template.frameWidth !== "number" ||
			!Number.isFinite(template.frameWidth) ||
			template.frameWidth <= 0 ||
			typeof secondsPerFrame !== "number" ||
			!Number.isFinite(secondsPerFrame) ||
			secondsPerFrame <= 0 ||
			typeof startTimestamp !== "number" ||
			!Number.isFinite(startTimestamp)
		) {
			return undefined;
		}

		const currentFrame = getCurrentFrameIndex(template, nowSeconds);
		if (currentFrame >= frameCount - 1) return undefined;

		return startTimestamp + (currentFrame + 1) * secondsPerFrame;
	}

	function clearFrameNotificationTimer() {
		if (frameNotificationTimer !== undefined) {
			window.clearTimeout(frameNotificationTimer);
			frameNotificationTimer = undefined;
		}
	}

	function scheduleFrameNotifications(templates: AnimatedTemplate[]) {
		clearFrameNotificationTimer();

		const nowSeconds = Date.now() / 1000;
		const activeKeys = new Set<string>();
		let nextBoundary = Number.POSITIVE_INFINITY;

		for (const item of templates) {
			activeKeys.add(item.key);
			const signature = getAnimationSignature(item.template);
			const previous = lastObservedFrames.get(item.key);

			if (!previous || previous.signature !== signature) {
				lastObservedFrames.set(item.key, {
					signature,
					frame: getCurrentFrameIndex(item.template, nowSeconds),
				});
			}

			const boundary = getNextFrameTimestamp(item.template, nowSeconds);
			if (boundary !== undefined && boundary > nowSeconds) {
				nextBoundary = Math.min(nextBoundary, boundary);
			}
		}

		for (const key of lastObservedFrames.keys()) {
			if (!activeKeys.has(key)) lastObservedFrames.delete(key);
		}

		if (!Number.isFinite(nextBoundary)) return;

		const delay = Math.max(0, (nextBoundary - nowSeconds) * 1000);
		frameNotificationTimer = window.setTimeout(
			() => {
				frameNotificationTimer = undefined;
				checkFrameChanges(templates);
			},
			Math.min(delay + 25, MAX_TIMEOUT),
		);
	}

	function checkFrameChanges(templates: AnimatedTemplate[]) {
		const nowSeconds = Date.now() / 1000;

		for (const item of templates) {
			const signature = getAnimationSignature(item.template);
			const currentFrame = getCurrentFrameIndex(
				item.template,
				nowSeconds,
			);
			const previous = lastObservedFrames.get(item.key);

			if (!previous || previous.signature !== signature) {
				lastObservedFrames.set(item.key, {
					signature,
					frame: currentFrame,
				});
				continue;
			}

			if (currentFrame > previous.frame) {
				lastObservedFrames.set(item.key, {
					signature,
					frame: currentFrame,
				});
				notifyFrameChanged(item.template, currentFrame);
			} else if (currentFrame < previous.frame) {
				lastObservedFrames.set(item.key, {
					signature,
					frame: currentFrame,
				});
			}
		}

		scheduleFrameNotifications(templates);
	}

	async function discoverWhitelistedSources(
		parent: StoredTemplateSource,
		templateSet: TemplateSet,
		forceRefresh = false,
	) {
		const additions: StoredTemplateSource[] = [];

		for (const entry of templateSet.whitelist ?? []) {
			const url = normalizeHttpUrl(entry.url, parent.url);

			if (
				!url ||
				sources.some((source) => source.url === url) ||
				additions.some((source) => source.url === url)
			) {
				continue;
			}

			additions.push({
				id: crypto.randomUUID(),
				url,
				addedAt: Date.now(),
				parentUrl: parent.url,
			});
		}

		if (additions.length === 0) return;

		sources = [...sources, ...additions];
		await saveSources(sources);

		for (const source of additions) {
			void loadSource(source, false, forceRefresh);
		}
	}

	async function loadSource(
		source: StoredTemplateSource,
		discoverWhitelist = !source.parentUrl,
		forceRefresh = false,
	) {
		if (!source.url || checking[source.id]) return;

		checking = { ...checking, [source.id]: true };

		try {
			const result = await fetchTemplateSetSnapshot(source.url, {
				forceRefresh,
			});

			const updated: StoredTemplateSource = {
				...source,
				templateSet: result.templateSet,
				contentHash: result.contentHash,
				pendingUpdate: undefined,
				lastCheckedAt: Date.now(),
			};

			updateSourceRecord(updated);
			setError(source.url);

			if (discoverWhitelist) {
				await discoverWhitelistedSources(
					updated,
					result.templateSet,
					forceRefresh,
				);
			}
		} catch (error) {
			setError(
				source.url,
				error instanceof Error ? error.message : String(error),
			);
		} finally {
			const next = { ...checking };
			delete next[source.id];
			checking = next;
		}
	}

	async function checkForUpdates(source: StoredTemplateSource) {
		if (checking[source.id] || !source.contentHash) return;

		checking = { ...checking, [source.id]: true };

		try {
			const result = await fetchTemplateSetSnapshot(source.url);

			const updated: StoredTemplateSource = {
				...source,
				pendingUpdate:
					result.contentHash === source.contentHash
						? undefined
						: {
								templateSet: result.templateSet,
								contentHash: result.contentHash,
							},
				lastCheckedAt: Date.now(),
			};

			updateSourceRecord(updated);
			setError(source.url);
		} catch (error) {
			setError(
				source.url,
				error instanceof Error ? error.message : String(error),
			);
		} finally {
			const next = { ...checking };
			delete next[source.id];
			checking = next;
		}
	}

	async function acceptUpdate(source: StoredTemplateSource) {
		if (!source.pendingUpdate) return;

		const updated: StoredTemplateSource = {
			...source,
			templateSet: source.pendingUpdate.templateSet,
			contentHash: source.pendingUpdate.contentHash,
			pendingUpdate: undefined,
			lastCheckedAt: Date.now(),
		};

		updateSourceRecord(updated);

		if (!updated.parentUrl) {
			await discoverWhitelistedSources(updated, updated.templateSet!);
		}
	}

	async function addSource() {
		const normalizedUrl = normalizeHttpUrl(templateUrl.trim());

		if (!normalizedUrl) {
			sourceUrlError = "Please enter a valid HTTP or HTTPS URL.";
			return;
		}

		if (sources.some((source) => source.url === normalizedUrl)) {
			sourceUrlError = "This source has already been added.";
			return;
		}

		const source: StoredTemplateSource = {
			id: crypto.randomUUID(),
			url: normalizedUrl,
			addedAt: Date.now(),
		};

		sources = [...sources, source];
		await saveSources(sources);

		templateUrl = "";
		sourceUrlError = "";
		addingSource = false;

		await loadSource(source, true);
	}

	function cancelAddSource() {
		addingSource = false;
		templateUrl = "";
		sourceUrlError = "";
	}

	function cancelRemoveSource() {
		confirmingSourceRemoval = undefined;
	}

	async function removeSource(source: StoredTemplateSource) {
		if (confirmingSourceRemoval !== source.id) {
			confirmingSourceRemoval = source.id;
			return;
		}

		sources = sources.filter((item) => item.id !== source.id);
		await saveSources(sources);
		setError(source.url);

		const next = { ...collapsedSources };
		delete next[source.id];
		collapsedSources = next;
		void GM_setValue(COLLAPSED_SOURCES_KEY, next);

		const nextVisibility = { ...sourceVisibility };
		delete nextVisibility[source.id];
		sourceVisibility = nextVisibility;

		confirmingSourceRemoval = undefined;
	}

	function beginSoundUrlEdit() {
		soundUrlInput = notificationSoundUrl;
		soundError = "";
		addingSoundUrl = true;
	}

	function cancelSoundUrlEdit() {
		soundUrlInput = notificationSoundUrl;
		soundError = "";
		addingSoundUrl = false;
	}

	async function saveNotificationSoundUrl() {
		const normalizedUrl = normalizeHttpUrl(soundUrlInput.trim());

		if (!normalizedUrl) {
			soundError = "Please enter a valid HTTP or HTTPS URL.";
			return;
		}

		soundError = "";
		notificationSoundUrl = normalizedUrl;
		soundUrlInput = normalizedUrl;

		await GM_setValue(NOTIFICATION_SOUND_URL_KEY, normalizedUrl);
		addingSoundUrl = false;
	}

	async function playNotificationSound() {
		if (
			!notificationsEnabled ||
			!soundEnabled ||
			!notificationSoundUrl ||
			playingSound
		)
			return;

		playingSound = true;

		const audio = new Audio(notificationSoundUrl);

		try {
			await new Promise<void>((resolve, reject) => {
				audio.addEventListener("ended", () => resolve(), {
					once: true,
				});

				audio.addEventListener(
					"error",
					() => reject(new Error("Audio playback failed")),
					{ once: true },
				);

				void audio.play().catch(reject);
			});
		} catch (error) {
			soundError =
				"Could not play audio. Check the URL and browser permissions.";

			console.warn("[Ludwig] Audio playback failed:", error);
		} finally {
			playingSound = false;
		}
	}

	function sendNotification(title: string, text: string) {
		if (!notificationsEnabled) return;

		GM_notification({
			title,
			text,
			timeout: 10000,
		});

		if (soundEnabled) {
			void playNotificationSound();
		}
	}

	function sendTestNotification() {
		sendNotification("Ludwig Canvas", "Your pixel is ready!");
	}

	function notifyPixelReady() {
		sendNotification("Ludwig Canvas", "Your pixel is ready!");
	}

	function notifyFrameChanged(template: Template, frameIndex: number) {
		const frameCount = getFrameCount(template);
		if (!frameCount) return;

		sendNotification(
			"Ludwig Canvas · Template updated",
			`${template.name}: frame ${frameIndex + 1}/${frameCount}`,
		);
	}

	function readPixelReady(): boolean | undefined {
		const container = document.querySelector<HTMLElement>(
			"div.flex.min-h-7.flex-col.items-center.gap-1.whitespace-nowrap.pt-2.font-poppins.text-sm.font-bold.tabular-nums.text-white",
		);

		if (!container) return undefined;

		return [...container.querySelectorAll("p")].some(
			(element) => element.textContent?.trim() === "Free pixel ready!",
		);
	}

	function startPixelReadyObserver(): MutationObserver {
		let wasReady = readPixelReady();

		const observer = new MutationObserver(() => {
			const ready = readPixelReady();

			if (ready === undefined) return;

			if (wasReady === false && ready === true) {
				notifyPixelReady();
			}

			wasReady = ready;
		});

		observer.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
		});

		return observer;
	}

	function startDonateButtonObserver(): MutationObserver {
		const style = document.createElement("style");
		style.id = "ludwig-donate-button-style";
		style.textContent = `
            #ludwig-donate-button {
                position: fixed !important;
                left: 12px !important;
                bottom: 12px !important;
                right: auto !important;
                top: auto !important;
                z-index: 2147483647 !important;

                padding: 7px 11px !important;
                border: 1px solid rgba(255, 255, 255, 0.25) !important;
                border-radius: 7px !important;
                background: rgba(35, 35, 35, 0.9) !important;
                color: rgba(255, 255, 255, 0.8) !important;

                font-size: 11px !important;
                font-weight: 600 !important;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35) !important;

                opacity: 0.85;
                transform: none !important;
                transition: opacity 150ms ease, background 150ms ease,
                    color 150ms ease !important;
            }

            #ludwig-donate-button:hover {
                opacity: 1;
                background: #3b3b3b !important;
                color: white !important;
            }
		`;
		document.head.appendChild(style);

		function updateDonateButton() {
			const button = document.querySelector<HTMLAnchorElement>(
				'a[href="/donate?place"]',
			);

			if (!button) return;

			if (button.parentElement !== document.body) {
				document.body.appendChild(button);
			}

			button.id = "ludwig-donate-button";
		}

		updateDonateButton();

		const observer = new MutationObserver(updateDonateButton);

		observer.observe(document.body, {
			childList: true,
			subtree: true,
		});

		return observer;
	}

	onMount(() => {
		let cancelled = false;

		open = GM_getValue<boolean>(PANEL_OPEN_KEY, false);
		focusMode = GM_getValue<boolean>(FOCUS_MODE_KEY, false);
		const savedTemplateDisplayMode = GM_getValue<string>(
			TEMPLATE_DISPLAY_MODE_KEY,
			"half",
		);
		templateDisplayMode =
			savedTemplateDisplayMode === "off" ||
			savedTemplateDisplayMode === "full"
				? savedTemplateDisplayMode
				: "half";
		const savedFocusDimMode = GM_getValue<string>(
			FOCUS_DIM_MODE_KEY,
			"partial",
		);
		focusDimMode = savedFocusDimMode === "full" ? "full" : "partial";
		keepCanvasVisibleDuringRefresh = GM_getValue<boolean>(
			KEEP_CANVAS_VISIBLE_DURING_REFRESH_KEY,
			false,
		);

		collapsedSources = GM_getValue<Record<string, boolean>>(
			COLLAPSED_SOURCES_KEY,
			{},
		);

		notificationsEnabled = GM_getValue<boolean>(
			NOTIFICATIONS_ENABLED_KEY,
			true,
		);

		soundEnabled = GM_getValue<boolean>(SOUND_ENABLED_KEY, true);

		notificationSoundUrl = GM_getValue<string>(
			NOTIFICATION_SOUND_URL_KEY,
			DEFAULT_NOTIFICATION_SOUND_URL,
		);

		if (!notificationSoundUrl) {
			notificationSoundUrl = DEFAULT_NOTIFICATION_SOUND_URL;
			void GM_setValue(
				NOTIFICATION_SOUND_URL_KEY,
				DEFAULT_NOTIFICATION_SOUND_URL,
			);
		}

		soundUrlInput = notificationSoundUrl;

		const handleTemplateCoverage = (event: Event) => {
			const detail = (event as CustomEvent<TemplateCoverage>).detail;
			if (detail) templateCoverage = detail;
		};
		window.addEventListener(
			"ludwig-template-coverage",
			handleTemplateCoverage,
		);

		controller = new CanvasOverlayController(
			"canvas.block.size-full",
			(template) => (selectedTemplate = template),
		);

		const pixelReadyObserver = startPixelReadyObserver();
		const donateButtonObserver = startDonateButtonObserver();
		const clockInterval = window.setInterval(() => {
			clockNow = Date.now();
		}, 1000);

		async function initialize() {
			try {
				const storedSources = await getSources();
				if (cancelled) return;

				// ?charity=<template URL> and #charity=<template URL> are
				// alternative ways to add sources. Support repeated parameters
				// in both locations and avoid duplicate URLs.
				const charityUrls = [
					...new URLSearchParams(window.location.search).getAll(
						"charity",
					),
					...new URLSearchParams(
						window.location.hash.slice(1),
					).getAll("charity"),
				]
					.map((value) => normalizeHttpUrl(value.trim()))
					.filter((url): url is string => Boolean(url));

				const knownUrls = new Set(
					storedSources.map((source) => source.url),
				);
				const addedUrls = new Set<string>();
				const querySources: StoredTemplateSource[] = [];

				for (const url of charityUrls) {
					if (knownUrls.has(url) || addedUrls.has(url)) continue;
					addedUrls.add(url);
					querySources.push({
						id: crypto.randomUUID(),
						url,
						addedAt: Date.now(),
					});
				}

				const initialSources = [...storedSources, ...querySources];
				sources = initialSources;

				if (querySources.length > 0) {
					await saveSources(initialSources);
					if (cancelled) return;
				}

				for (const source of initialSources) {
					// Fetch the live source on every page load. The stored snapshot is
					// retained if the URL cannot be reached. Query sources are fetched
					// immediately as well as being persisted for future visits.
					if (source.url) {
						void loadSource(source, !source.parentUrl, true);
					}
				}
			} catch (error) {
				console.error("[Ludwig] Failed to initialize:", error);
			}
		}

		void initialize();

		const interval = window.setInterval(() => {
			for (const source of sources) {
				if (source.contentHash) {
					void checkForUpdates(source);
				} else if (source.url) {
					void loadSource(source, !source.parentUrl);
				}
			}
		}, UPDATE_CHECK_INTERVAL);

		return () => {
			cancelled = true;
			window.removeEventListener(
				"ludwig-template-coverage",
				handleTemplateCoverage,
			);
			window.clearInterval(interval);
			window.clearInterval(clockInterval);
			clearFrameNotificationTimer();
			lastObservedFrames.clear();
			pixelReadyObserver.disconnect();
			donateButtonObserver.disconnect();
			document.getElementById("ludwig-donate-button-style")?.remove();
			controller?.destroy();
			controller = undefined;
		};
	});

	$effect(() => {
		const templates = getAllTemplates();

		console.log("[Ludwig] App sending templates:", templates.length);

		controller?.setTemplates(templates);
	});

	$effect(() => {
		controller?.setOptions({
			focusMode,
			templateDisplayMode,
			focusDimMode,
			keepCanvasVisibleDuringRefresh,
		});
	});

	$effect(() => {
		const animatedTemplates = getAnimatedTemplates();
		scheduleFrameNotifications(animatedTemplates);
	});
</script>

<button
	class="toggle"
	class:active={open}
	onclick={() => setPanelOpen(!open)}
	aria-label={open ? "Close panel" : "Open panel"}
	aria-expanded={open}
	aria-controls="panel"
>
	{#if open}✕{:else}☰{/if}
</button>

<aside id="panel" class:open aria-hidden={!open} inert={!open}>
	<header>
		<div>
			<h1>Ludwig Canvas Overlay</h1>
		</div>

		<button
			class="close"
			onclick={() => setPanelOpen(false)}
			aria-label="Close panel"
		>
			✕
		</button>
	</header>

	<main>
		<section>
			<div class="global-visibility-row">
				<h2>Template sources</h2>
				<button
					type="button"
					class="small-button visibility-button"
					class:active={!allTemplatesVisible}
					aria-pressed={allTemplatesVisible}
					aria-label={allTemplatesVisible
						? "Hide all templates"
						: "Show all templates"}
					title={allTemplatesVisible
						? "Hide all templates"
						: "Show all templates"}
					onclick={toggleAllTemplatesVisibility}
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
						{#if !allTemplatesVisible}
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
			</div>

			<div class="template-coverage">
				<span class="setting-label">
					<strong>Template area</strong>
					<span>
						Unique canvas pixels covered by enabled templates.
					</span>
				</span>
				<span class="template-coverage-value">
					{#if templateCoverage.totalPixels > 0}
						{templateCoverage.coveredPixels.toLocaleString()} / {templateCoverage.totalPixels.toLocaleString()}
						px
						<span>
							{(
								(templateCoverage.coveredPixels /
									templateCoverage.totalPixels) *
								100
							).toFixed(2)}%
						</span>
					{:else}
						Waiting for canvas…
					{/if}
				</span>
			</div>
			{#if addingSource}
				<form
					class="source-form"
					onsubmit={(event) => {
						event.preventDefault();
						void addSource();
					}}
				>
					<input
						type="url"
						bind:value={templateUrl}
						oninput={() => (sourceUrlError = "")}
						placeholder="https://example.com/template.json"
						aria-label="Template source URL"
						aria-invalid={!!sourceUrlError}
						required
					/>

					{#if sourceUrlError}
						<p class="error">{sourceUrlError}</p>
					{/if}

					<div class="form-actions">
						<button type="submit" class="action">
							Import source
						</button>
						<button
							type="button"
							class="small-button cancel-button"
							onclick={cancelAddSource}
						>
							Cancel
						</button>
					</div>
				</form>
			{:else}
				<button
					type="button"
					class="action"
					onclick={() => (addingSource = true)}
				>
					+ Add source
				</button>
			{/if}

			{#each sources as source (source.id)}
				<article class="source-card">
					<div class="source-header">
						<button
							type="button"
							class="source-collapse"
							aria-expanded={!isSourceCollapsed(source.id)}
							aria-label={`${isSourceCollapsed(source.id) ? "Expand" : "Collapse"} ${source.templateSet?.faction ?? source.url}`}
							onclick={() => toggleSourceCollapsed(source.id)}
						>
							<span class="source-chevron"> </span>

							<strong>
								{source.templateSet?.faction ?? source.url}
							</strong>
						</button>

						<div class="source-actions">
							<button
								type="button"
								class="small-button visibility-button"
								class:active={!isSourceVisible(source.id)}
								aria-pressed={isSourceVisible(source.id)}
								aria-label={`${isSourceVisible(source.id) ? "Hide" : "Show"} all templates in this source`}
								title={`${isSourceVisible(source.id) ? "Hide" : "Show"} source templates`}
								onclick={() =>
									toggleSourceVisibility(source.id)}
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
									{#if !isSourceVisible(source.id)}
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

							{#if source.contentHash}
								<button
									class="small-button"
									onclick={() => void checkForUpdates(source)}
									disabled={!!checking[source.id]}
									aria-label="Check source for updates"
									title="Check for updates"
								>
									{checking[source.id] ? "…" : "↻"}
								</button>
							{/if}

							{#if confirmingSourceRemoval === source.id}
								<button
									type="button"
									class="small-button remove-confirm"
									onmouseenter={() =>
										(confirmingSourceRemoval = source.id)}
									onmouseleave={cancelRemoveSource}
									onclick={() => void removeSource(source)}
									aria-label="Confirm source deletion"
								>
									Delete?
								</button>
							{:else}
								<button
									type="button"
									class="small-button remove-button"
									onclick={() => void removeSource(source)}
									aria-label="Remove source"
									title="Remove source"
								>
									✕
								</button>
							{/if}
						</div>
					</div>

					{#if !isSourceCollapsed(source.id)}
						<div class="source-content">
							<p class="source-url">{source.url}</p>

							{#if source.parentUrl}
								<p class="muted">
									Whitelisted by: {source.parentUrl}
								</p>
							{/if}

							{#if errors[source.url]}
								<p class="error">{errors[source.url]}</p>
							{:else if source.templateSet}
								<p class="muted">
									{source.templateSet.templates.length} templates
									{#if source.lastCheckedAt}
										· Checked {new Date(
											source.lastCheckedAt,
										).toLocaleString()}
									{/if}
								</p>

								{#if source.pendingUpdate}
									<div class="update-notice">
										<span>Update available</span>
										<button
											class="small-button update-button"
											onclick={() =>
												void acceptUpdate(source)}
										>
											Update source
										</button>
									</div>
								{/if}

								<div class="template-list">
									{#each source.templateSet.templates as template, templateIndex (`${source.id}:${templateIndex}`)}
										{@const key = templateKey(
											source.id,
											templateIndex,
										)}
										{@const visible =
											templateVisibility[key] !== false}
										{@const animation =
											getTemplateAnimationInfo(
												template,
												clockNow,
											)}

										<div
											class="template-row"
											class:selected={selectedTemplate ===
												template}
										>
											{#if template.sources[0]}
												<img
													class="template-preview"
													src={template.sources[0]}
													alt={`Preview of ${template.name}`}
													loading="lazy"
												/>
											{:else}
												<div
													class="template-preview template-preview-empty"
												>
													No image
												</div>
											{/if}

											<div class="template-details">
												<strong>{template.name}</strong>
												<span class="muted">
													{template.x}, {template.y}
													· {template.sources.length} image(s)
												</span>
												{#if animation}
													<div
														class="template-animation-info"
													>
														<div
															class="animation-status"
														>
															<strong
																class="animation-frame"
															>
																Frame {animation.frameIndex +
																	1}
																<span>
																	of {animation.frameCount}
																</span>
															</strong>

															{#if !animation.timingAvailable}
																<span
																	class="animation-countdown"
																>
																	Timing
																	unavailable
																</span>
															{:else if animation.nextFrameIn === undefined}
																<span
																	class="animation-countdown final-frame"
																>
																	Final frame
																</span>
															{:else}
																<span
																	class="animation-countdown"
																>
																	Next frame
																	in
																	<strong>
																		{formatDuration(
																			animation.nextFrameIn,
																		)}
																	</strong>
																</span>
															{/if}
														</div>

														<div
															class="animation-progress"
															role="progressbar"
															aria-label={`Frame ${animation.frameIndex + 1} of ${animation.frameCount}`}
															aria-valuemin="1"
															aria-valuemax={animation.frameCount}
															aria-valuenow={animation.frameIndex +
																1}
														>
															<div
																class="animation-progress-fill"
																style={`width: ${((animation.frameIndex + 1) / animation.frameCount) * 100}%`}
															></div>
														</div>
													</div>
												{/if}
											</div>

											<button
												type="button"
												class="small-button visibility-button"
												class:active={!visible}
												aria-pressed={visible}
												aria-label={`${visible ? "Hide" : "Show"} ${template.name}`}
												title={`${visible ? "Hide" : "Show"} template`}
												onclick={() =>
													toggleTemplateVisibility(
														key,
													)}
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
										</div>
									{/each}
								</div>
							{:else}
								<p class="muted">Loading source…</p>
							{/if}
						</div>
					{/if}
				</article>
			{/each}
		</section>

		<section>
			<h2>Display</h2>

			<div class="setting-group">
				<label class="setting-toggle">
					<span class="setting-label">
						<strong>Focus mode</strong>
						<span>
							Dim everything outside the template areas.
						</span>
					</span>
					<input
						type="checkbox"
						checked={focusMode}
						onchange={(event) =>
							setFocusMode(event.currentTarget.checked)}
					/>
				</label>

				<div
					class="setting-subgroup"
					class:disabled={!focusMode}
					aria-disabled={!focusMode}
				>
					<label class="setting-toggle">
						<span class="setting-label">
							<strong>Dimming</strong>
							<span>
								Choose how strongly areas outside templates are
								dimmed.
							</span>
						</span>
						<select
							value={focusDimMode}
							disabled={!focusMode}
							onchange={(event) =>
								setFocusDimMode(
									event.currentTarget.value as
										"partial" | "full",
								)}
						>
							<option value="partial">Partial dim</option>
							<option value="full">Full dim</option>
						</select>
					</label>

					<label class="setting-toggle">
						<span class="setting-label">
							<strong>Template visibility</strong>
							<span>
								Choose whether templates are hidden, shown at
								50%, or fill each cell.
							</span>
						</span>
						<select
							value={templateDisplayMode}
							disabled={!focusMode}
							onchange={(event) =>
								setTemplateDisplayMode(
									event.currentTarget.value as
										"off" | "half" | "full",
								)}
						>
							<option value="off">Off</option>
							<option value="half">50%</option>
							<option value="full">Full size</option>
						</select>
					</label>
				</div>
			</div>
		</section>

		<section>
			<h2>Notifications</h2>

			<div class="setting-group">
				<label class="setting-toggle">
					<span class="setting-label">
						<strong>System notification</strong>
						<span>
							Show a desktop notification when your pixel is ready
							or a template changes frame.
						</span>
					</span>
					<input
						type="checkbox"
						checked={notificationsEnabled}
						onchange={(event) =>
							setNotificationsEnabled(
								event.currentTarget.checked,
							)}
					/>
				</label>

				<button
					type="button"
					class="action"
					onclick={sendTestNotification}
					disabled={!notificationsEnabled}
				>
					Test notification
				</button>

				<div
					class="setting-subgroup"
					class:disabled={!notificationsEnabled}
					aria-disabled={!notificationsEnabled}
				>
					<div class="sound-setting">
						<label class="setting-toggle">
							<span class="setting-label">
								<strong>Notification sound</strong>
								<span>
									Play a sound alongside desktop
									notifications.
								</span>
							</span>
							<input
								type="checkbox"
								checked={soundEnabled}
								disabled={!notificationsEnabled}
								onchange={(event) =>
									setSoundEnabled(
										event.currentTarget.checked,
									)}
							/>
						</label>

						<div
							class="sound-configured"
							class:disabled={!soundEnabled}
							aria-disabled={!soundEnabled ||
								!notificationsEnabled}
						>
							{#if addingSoundUrl}
								<form
									class="source-form"
									onsubmit={(event) => {
										event.preventDefault();
										if (
											notificationsEnabled &&
											soundEnabled
										) {
											void saveNotificationSoundUrl();
										}
									}}
								>
									<input
										type="url"
										bind:value={soundUrlInput}
										placeholder="https://example.com/notification.mp3"
										aria-label="Notification sound URL"
										aria-invalid={!!soundError}
										disabled={!notificationsEnabled ||
											!soundEnabled}
										required
									/>

									{#if soundError}
										<p class="error">{soundError}</p>
									{/if}

									<div class="form-actions">
										<button
											type="submit"
											class="action"
											disabled={!notificationsEnabled ||
												!soundEnabled}
										>
											Save sound
										</button>
										<button
											type="button"
											class="small-button cancel-button"
											onclick={cancelSoundUrlEdit}
											disabled={!notificationsEnabled ||
												!soundEnabled}
										>
											Cancel
										</button>
									</div>
								</form>
							{:else}
								<p class="source-url">{notificationSoundUrl}</p>

								<div class="form-actions">
									<button
										type="button"
										class="small-button"
										onclick={() =>
											void playNotificationSound()}
										disabled={!notificationsEnabled ||
											!soundEnabled ||
											playingSound}
									>
										{playingSound
											? "Playing…"
											: "▶ Preview"}
									</button>
									<button
										type="button"
										class="small-button"
										onclick={beginSoundUrlEdit}
										disabled={!notificationsEnabled ||
											!soundEnabled}
									>
										Change
									</button>
								</div>
							{/if}
						</div>
					</div>
				</div>

				{#if soundError && !addingSoundUrl}
					<p class="error">{soundError}</p>
				{/if}
			</div>
		</section>

		<section>
			<h2>Experimental</h2>

			<p class="muted">
				May cause unexpected issues or behave unreliably.
			</p>

			<div class="setting-group">
				<label class="setting-toggle">
					<span class="setting-label">
						<strong>Prevent canvas flashing</strong>
						<span>
							Keep the canvas from briefly disappearing when it
							updates.
						</span>
					</span>
					<input
						type="checkbox"
						checked={keepCanvasVisibleDuringRefresh}
						onchange={(event) =>
							setKeepCanvasVisibleDuringRefresh(
								event.currentTarget.checked,
							)}
					/>
				</label>
			</div>
		</section>
	</main>

	<footer>Ludwig Canvas Overlay · v{__USERSCRIPT_VERSION__}</footer>
</aside>
