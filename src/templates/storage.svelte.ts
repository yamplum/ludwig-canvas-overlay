import { GM_getValue, GM_setValue } from "$";
import type { StoredTemplateSource } from "./types";

const STORAGE_KEY = "template-sources";

export function getSources(): StoredTemplateSource[] {
    return GM_getValue<StoredTemplateSource[]>(STORAGE_KEY, []);
}

export function saveSources(sources: StoredTemplateSource[]): void {
    // Svelte state is a proxy; store a plain copy.
    GM_setValue(STORAGE_KEY, $state.snapshot(sources));
}
