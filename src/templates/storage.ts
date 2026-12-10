import type { StoredTemplateSource } from "./types";
import {
    readStored,
    registerStorageKey,
    writeStored,
} from "../lib/gmStorage";

const STORAGE_KEY = "template-sources";

registerStorageKey(STORAGE_KEY);

export function getSources(): StoredTemplateSource[] {
    const stored = readStored<unknown>(STORAGE_KEY, []);
    return Array.isArray(stored) ? stored : [];
}

export function saveSources(sources: StoredTemplateSource[]): void {
    writeStored(STORAGE_KEY, sources);
}
