import { GM } from "$";
import type { StoredTemplateSource } from "./types";

const STORAGE_KEY = "template-sources";

export async function getSources(): Promise<StoredTemplateSource[]> {
    const stored = await GM.getValue<StoredTemplateSource[]>(STORAGE_KEY, []);

    // Older installations only stored id, url, and addedAt. Those records
    // remain valid and will be populated with a snapshot when next loaded.
    return stored.map((source) => ({
        ...source,
        parentUrl: source.parentUrl,
        templateSet: source.templateSet,
        contentHash: source.contentHash,
        pendingUpdate: source.pendingUpdate,
        lastCheckedAt: source.lastCheckedAt,
    }));
}

export async function saveSources(sources: StoredTemplateSource[]) {
    await GM.setValue(STORAGE_KEY, sources);
}
