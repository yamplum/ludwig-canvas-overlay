import type { StoredTemplateSource, Template } from "../../templates/types";
import { Persisted } from "./persisted.svelte";

/**
 * Stable keys for a source's templates, so that hiding one survives the
 * source reordering its list. Templates are identified by name; repeated
 * names get a counter ("Logo", "Logo #2", ...).
 */
export function templateKeys(templates: Template[]): string[] {
    const seen = new Map<string, number>();

    return templates.map(({ name }) => {
        const count = (seen.get(name) ?? 0) + 1;
        seen.set(name, count);
        return count === 1 ? name : `${name} #${count}`;
    });
}

export interface VisibleTemplate {
    /** Unique across all sources. */
    key: string;
    template: Template;
}

const isRecord = (value: unknown): value is Record<string, never> =>
    typeof value === "object" && value !== null;

/** Which templates are drawn. Saved across reloads. */
class TemplateVisibility {
    #allHidden = new Persisted("allTemplatesHidden", false);
    /** Source ids that are hidden. */
    #hiddenSources = new Persisted<Record<string, true>>(
        "hiddenSources",
        {},
        isRecord,
    );
    /** Per source id, the templateKeys() of its hidden templates. */
    #hiddenTemplates = new Persisted<Record<string, string[]>>(
        "hiddenTemplates",
        {},
        isRecord,
    );

    get all(): boolean {
        return !this.#allHidden.value;
    }

    toggleAll(): void {
        this.#allHidden.value = !this.#allHidden.value;
    }

    isSourceVisible(sourceId: string): boolean {
        return !this.#hiddenSources.value[sourceId];
    }

    toggleSource(sourceId: string): void {
        const { [sourceId]: hidden, ...rest } = this.#hiddenSources.value;
        this.#hiddenSources.value = hidden ? rest : { ...rest, [sourceId]: true };
    }

    isTemplateVisible(sourceId: string, key: string): boolean {
        return !this.#hiddenTemplates.value[sourceId]?.includes(key);
    }

    toggleTemplate(sourceId: string, key: string): void {
        const hidden = this.#hiddenTemplates.value[sourceId] ?? [];

        this.#hiddenTemplates.value = {
            ...this.#hiddenTemplates.value,
            [sourceId]: hidden.includes(key)
                ? hidden.filter((item) => item !== key)
                : [...hidden, key],
        };
    }

    forgetSource(sourceId: string): void {
        const { [sourceId]: _source, ...sources } = this.#hiddenSources.value;
        const { [sourceId]: _templates, ...templates } =
            this.#hiddenTemplates.value;

        this.#hiddenSources.value = sources;
        this.#hiddenTemplates.value = templates;
    }

    /** The templates to draw, in panel order. */
    visibleTemplates(sources: StoredTemplateSource[]): VisibleTemplate[] {
        if (!this.all) return [];

        return sources.flatMap((source) => {
            if (!this.isSourceVisible(source.id)) return [];

            const templates = source.templateSet?.templates ?? [];
            const keys = templateKeys(templates);

            return templates.flatMap((template, index) =>
                this.isTemplateVisible(source.id, keys[index])
                    ? [{ key: `${source.id}\u0000${keys[index]}`, template }]
                    : [],
            );
        });
    }
}

export const visibility = new TemplateVisibility();
