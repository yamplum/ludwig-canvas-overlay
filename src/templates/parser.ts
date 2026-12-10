import type { TemplateSet, WhitelistEntry } from "./types";
import { fetchText } from "../lib/request";

export interface FetchedTemplateSet {
    templateSet: TemplateSet;
    contentHash: string;
}

async function hashText(text: string): Promise<string> {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", bytes);

    return Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0"),
    ).join("");
}

export async function fetchTemplateSetSnapshot(
    url: string,
    options: { forceRefresh?: boolean } = {},
): Promise<FetchedTemplateSet> {
    const text = await fetchText(url, options);

    let data: unknown;

    try {
        data = JSON.parse(text);
    } catch {
        throw new Error("Invalid JSON");
    }

    return {
        templateSet: parseTemplateSet(data),
        contentHash: await hashText(text),
    };
}

function optionalNumber(value: unknown): number | undefined {
    return typeof value === "number" ? value : undefined;
}

export function parseTemplateSet(data: unknown): TemplateSet {
    if (typeof data !== "object" || data === null) {
        throw new Error("Invalid template set: expected an object");
    }

    const value = data as Record<string, unknown>;

    if (typeof value.faction !== "string") {
        throw new Error("Invalid template set: missing faction");
    }

    if (!Array.isArray(value.templates)) {
        throw new Error("Invalid template set: missing templates");
    }

    const templates = value.templates.map((item, index) => {
        if (typeof item !== "object" || item === null) {
            throw new Error(`Invalid template at index ${index}`);
        }

        const template = item as Record<string, unknown>;

        if (typeof template.name !== "string") {
            throw new Error(`Template ${index}: invalid name`);
        }

        if (!Number.isInteger(template.x) || !Number.isInteger(template.y)) {
            throw new Error(`Template ${index}: coordinates must be integers`);
        }

        if (
            !Array.isArray(template.sources) ||
            !template.sources.every((source) => typeof source === "string")
        ) {
            throw new Error(`Template ${index}: invalid sources`);
        }

        return {
            name: template.name,
            x: template.x as number,
            y: template.y as number,
            sources: [...template.sources],
            frameCount: optionalNumber(template.frameCount),
            frameWidth: optionalNumber(template.frameWidth),
            secondsPerFrame: optionalNumber(template.secondsPerFrame),
            startTimestamp: optionalNumber(template.startTimestamp),
        };
    });

    let whitelist: WhitelistEntry[] | undefined;

    if (Array.isArray(value.whitelist)) {
        whitelist = value.whitelist.flatMap((item) => {
            if (typeof item !== "object" || item === null) return [];

            const entry = item as Record<string, unknown>;
            if (
                typeof entry.name !== "string" ||
                typeof entry.url !== "string"
            ) {
                return [];
            }

            return [{ name: entry.name, url: entry.url }];
        });
    }

    return {
        faction: value.faction,
        contact: typeof value.contact === "string" ? value.contact : undefined,
        whitelist,
        templates,
    };
}
