import type { StoredTemplateSource, TemplateSet } from "../../templates/types";
import { fetchTemplateSetSnapshot } from "../../templates/parser";
import { getSources, saveSources } from "../../templates/storage";
import { normalizeHttpUrl } from "../../lib/url";
import { errorMessage } from "../../lib/format";
import { forgetCollapsedSource } from "./settings.svelte";
import { visibility } from "./visibility.svelte";

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

function newSource(url: string, parentUrl?: string): StoredTemplateSource {
    return { id: crypto.randomUUID(), url, addedAt: Date.now(), parentUrl };
}

/**
 * The list of template sources: loading, update checks, whitelists, and
 * persistence.
 *
 * Sources the user adds are "root" sources. A root source's `whitelist`
 * adds further sources (with `parentUrl` set); those don't add more.
 *
 * On page load every source is fetched and replaced outright. After that,
 * changes found by the periodic check are held in `pendingUpdate` until the
 * user accepts them.
 */
class SourceStore {
    sources = $state<StoredTemplateSource[]>([]);
    /** Last load/check error, by source URL. */
    errors = $state<Record<string, string>>({});
    /** Source ids with a request in flight. */
    checking = $state<Record<string, boolean>>({});

    /**
     * Loads saved sources plus `extraUrls` (from a charity link), fetches all
     * of them, and starts periodic update checks. Returns a stop function.
     */
    start(extraUrls: string[]): () => void {
        const stored = getSources();
        const known = new Set(stored.map((source) => source.url));
        const added = extraUrls
            .filter((url) => !known.has(url))
            .map((url) => newSource(url));

        this.sources = [...stored, ...added];
        if (added.length > 0) this.#save();

        for (const source of this.sources) {
            void this.load(source, { forceRefresh: true });
        }

        const interval = window.setInterval(
            () => this.#checkAll(),
            UPDATE_CHECK_INTERVAL_MS,
        );

        return () => window.clearInterval(interval);
    }

    /** Adds a source by URL; returns an error message if it can't. */
    add(input: string): string | undefined {
        const url = normalizeHttpUrl(input);

        if (!url) return "Please enter a valid HTTP or HTTPS URL.";

        if (this.sources.some((source) => source.url === url)) {
            return "This source has already been added.";
        }

        const source = newSource(url);
        this.sources = [...this.sources, source];
        this.#save();

        void this.load(source);
        return undefined;
    }

    /**
     * Removes a source together with the sources it whitelisted. Removing a
     * whitelisted source also stops its parent from adding it back.
     */
    remove(source: StoredTemplateSource): void {
        const removed = this.sources.filter(
            (item) => item.id === source.id || item.parentUrl === source.url,
        );
        const removedIds = new Set(removed.map((item) => item.id));

        this.sources = this.sources
            .filter((item) => !removedIds.has(item.id))
            .map((item) =>
                item.url === source.parentUrl
                    ? {
                          ...item,
                          dismissedWhitelistUrls: [
                              ...(item.dismissedWhitelistUrls ?? []),
                              source.url,
                          ],
                      }
                    : item,
            );
        this.#save();

        for (const item of removed) {
            this.#setError(item.url);
            forgetCollapsedSource(item.id);
            visibility.forgetSource(item.id);
        }
    }

    /** Fetches a source and replaces its stored template set. */
    async load(
        source: StoredTemplateSource,
        { forceRefresh = false } = {},
    ): Promise<void> {
        await this.#request(source, forceRefresh, async (result) => {
            const updated = this.#update(source.id, () => ({
                templateSet: result.templateSet,
                contentHash: result.contentHash,
                pendingUpdate: undefined,
                lastCheckedAt: Date.now(),
            }));

            if (updated && !updated.parentUrl) {
                await this.#addWhitelisted(updated, result.templateSet, forceRefresh);
            }
        });
    }

    /** Fetches a source and, if it changed, stores it as a pending update. */
    async checkForUpdates(source: StoredTemplateSource): Promise<void> {
        if (!source.contentHash) return;

        await this.#request(source, false, async (result) => {
            // Compare against the current record: the user may have accepted
            // an update while this request was in flight.
            this.#update(source.id, (current) => ({
                pendingUpdate:
                    result.contentHash === current.contentHash
                        ? undefined
                        : {
                              templateSet: result.templateSet,
                              contentHash: result.contentHash,
                          },
                lastCheckedAt: Date.now(),
            }));
        });
    }

    async acceptUpdate(source: StoredTemplateSource): Promise<void> {
        const pending = this.#find(source.id)?.pendingUpdate;
        if (!pending) return;

        const updated = this.#update(source.id, () => ({
            templateSet: pending.templateSet,
            contentHash: pending.contentHash,
            pendingUpdate: undefined,
            lastCheckedAt: Date.now(),
        }));

        if (updated && !updated.parentUrl) {
            await this.#addWhitelisted(updated, pending.templateSet);
        }
    }

    #checkAll(): void {
        for (const source of this.sources) {
            if (source.contentHash) {
                void this.checkForUpdates(source);
            } else {
                void this.load(source);
            }
        }
    }

    /**
     * Fetches `source` and passes the result to `onResult`, tracking the
     * request in `checking` and the outcome in `errors`. Skips sources that
     * already have a request in flight.
     */
    async #request(
        source: StoredTemplateSource,
        forceRefresh: boolean,
        onResult: (
            result: Awaited<ReturnType<typeof fetchTemplateSetSnapshot>>,
        ) => Promise<void>,
    ): Promise<void> {
        if (this.checking[source.id]) return;

        this.checking = { ...this.checking, [source.id]: true };

        try {
            const result = await fetchTemplateSetSnapshot(source.url, {
                forceRefresh,
            });
            this.#setError(source.url);
            await onResult(result);
        } catch (error) {
            this.#setError(source.url, errorMessage(error));
        } finally {
            const { [source.id]: _, ...rest } = this.checking;
            this.checking = rest;
        }
    }

    /** Adds the sources a root source whitelists, and loads them. */
    async #addWhitelisted(
        parent: StoredTemplateSource,
        templateSet: TemplateSet,
        forceRefresh = false,
    ): Promise<void> {
        // The parent may have been removed while it was loading.
        if (!this.#find(parent.id)) return;

        const knownUrls = new Set([
            ...this.sources.map((source) => source.url),
            ...(parent.dismissedWhitelistUrls ?? []),
        ]);
        const additions: StoredTemplateSource[] = [];

        for (const entry of templateSet.whitelist ?? []) {
            const url = normalizeHttpUrl(entry.url, parent.url);
            if (!url || knownUrls.has(url)) continue;

            knownUrls.add(url);
            additions.push(newSource(url, parent.url));
        }

        if (additions.length === 0) return;

        this.sources = [...this.sources, ...additions];
        this.#save();

        for (const source of additions) {
            void this.load(source, { forceRefresh });
        }
    }

    #find(id: string): StoredTemplateSource | undefined {
        return this.sources.find((source) => source.id === id);
    }

    /**
     * Applies changes to the current record with this id. Requests take a
     * while, so they must never write back the (possibly outdated) copy
     * they started with. Returns the new record, or undefined if the source
     * has been removed in the meantime.
     */
    #update(
        id: string,
        changes: (current: StoredTemplateSource) => Partial<StoredTemplateSource>,
    ): StoredTemplateSource | undefined {
        const current = this.#find(id);
        if (!current) return undefined;

        const updated = { ...current, ...changes(current) };
        this.sources = this.sources.map((source) =>
            source.id === id ? updated : source,
        );
        this.#save();

        return updated;
    }

    #setError(url: string, message?: string): void {
        const { [url]: _, ...rest } = this.errors;
        this.errors = message ? { ...rest, [url]: message } : rest;
    }

    #save(): void {
        saveSources($state.snapshot(this.sources));
    }
}

export const sourceStore = new SourceStore();
