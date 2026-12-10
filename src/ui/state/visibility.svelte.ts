import type { StoredTemplateSource, Template } from "../../templates/types";

/** Identifies a template within the panel (by position in its source). */
export function templateKey(sourceId: string, index: number): string {
    return `${sourceId}:${index}`;
}

/**
 * Which templates are drawn. Not persisted: everything is visible again
 * after a reload.
 */
class TemplateVisibility {
    all = $state(true);
    #sources = $state<Record<string, boolean>>({});
    #templates = $state<Record<string, boolean>>({});

    toggleAll(): void {
        this.all = !this.all;
    }

    isSourceVisible(sourceId: string): boolean {
        return this.#sources[sourceId] !== false;
    }

    toggleSource(sourceId: string): void {
        this.#sources = {
            ...this.#sources,
            [sourceId]: !this.isSourceVisible(sourceId),
        };
    }

    isTemplateVisible(key: string): boolean {
        return this.#templates[key] !== false;
    }

    toggleTemplate(key: string): void {
        this.#templates = {
            ...this.#templates,
            [key]: !this.isTemplateVisible(key),
        };
    }

    forgetSource(sourceId: string): void {
        const { [sourceId]: _, ...rest } = this.#sources;
        this.#sources = rest;
    }

    /** The templates to draw, in panel order. */
    visibleTemplates(sources: StoredTemplateSource[]): Template[] {
        if (!this.all) return [];

        return sources.flatMap((source) => {
            if (!this.isSourceVisible(source.id)) return [];

            return (source.templateSet?.templates ?? []).filter((_, index) =>
                this.isTemplateVisible(templateKey(source.id, index)),
            );
        });
    }
}

export const visibility = new TemplateVisibility();
