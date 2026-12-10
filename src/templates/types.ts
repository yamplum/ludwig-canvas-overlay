export interface TemplateSet {
    faction: string;
    contact?: string;
    whitelist?: WhitelistEntry[];
    templates: Template[];
}

export interface WhitelistEntry {
    name: string;
    url: string;
}

export interface Template {
    name: string;
    x: number;
    y: number;
    sources: string[];
    frameCount?: number;
    frameWidth?: number;
    secondsPerFrame?: number;
    startTimestamp?: number;
}

export interface PendingTemplateUpdate {
    templateSet: TemplateSet;
    contentHash: string;
}

export interface StoredTemplateSource {
    id: string;
    url: string;
    addedAt: number;

    /** URL of the source that listed this source in its whitelist. */
    parentUrl?: string;

    /** Whitelisted URLs the user deleted; not re-added on the next load. */
    dismissedWhitelistUrls?: string[];

    /** Last accepted version. */
    templateSet?: TemplateSet;
    contentHash?: string;

    /** A newer version, kept separate until the user accepts it. */
    pendingUpdate?: PendingTemplateUpdate;

    lastCheckedAt?: number;
}
