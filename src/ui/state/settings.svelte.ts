import type {
    FocusDimMode,
    FocusHighlight,
    TemplateDisplayMode,
} from "../../canvas/types";
import { Persisted, oneOf } from "./persisted.svelte";

export const DEFAULT_NOTIFICATION_SOUND_URL =
    "https://pxls.daavko.moe/sounds/wan-wan.mp3";

// The storage keys are what existing installs have saved: don't rename them.

export const panelOpen = new Persisted("panelOpen", false);

export const panelTab = new Persisted<"templates" | "settings">(
    "panelTab",
    "templates",
    oneOf("templates", "settings"),
);

/** "todo" hides finished templates and sorts by pixels left. */
export const templateView = new Persisted<"all" | "todo">(
    "templateView",
    "all",
    oneOf("all", "todo"),
);

export const collapsedSources = new Persisted<Record<string, boolean>>(
    "collapsedSources",
    {},
    (value): value is Record<string, boolean> =>
        typeof value === "object" && value !== null,
);

export const focusMode = new Persisted("focusModeEnabled", false);

export const templateDisplayMode = new Persisted<TemplateDisplayMode>(
    "templateDisplayMode",
    "half",
    oneOf("off", "half", "full"),
);

export const focusDimMode = new Persisted<FocusDimMode>(
    "focusDimMode",
    "partial",
    oneOf("partial", "full"),
);

export const focusHighlight = new Persisted<FocusHighlight>(
    "focusHighlight",
    "remaining",
    oneOf("template", "remaining"),
);

export const keepCanvasVisibleDuringRefresh = new Persisted(
    "keepCanvasVisibleDuringRefresh",
    false,
);

export const notificationsEnabled = new Persisted("notificationsEnabled", true);

export const soundEnabled = new Persisted("notificationSoundEnabled", true);

export const notificationSoundUrl = new Persisted(
    "pixelReadySoundUrl",
    DEFAULT_NOTIFICATION_SOUND_URL,
    (value): value is string => typeof value === "string" && value !== "",
);

export function isSourceCollapsed(sourceId: string): boolean {
    return collapsedSources.value[sourceId] === true;
}

export function toggleSourceCollapsed(sourceId: string): void {
    collapsedSources.value = {
        ...collapsedSources.value,
        [sourceId]: !isSourceCollapsed(sourceId),
    };
}

export function forgetCollapsedSource(sourceId: string): void {
    const { [sourceId]: _, ...rest } = collapsedSources.value;
    collapsedSources.value = rest;
}
