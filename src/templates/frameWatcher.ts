import type { Template } from "./types";
import { getEarliestFrameChange, getFrameIndex } from "./animation";
import { Timer } from "../lib/timers";

export interface KeyedTemplate {
    key: string;
    template: Template;
}

interface ObservedFrame {
    /** Changes when the template's animation settings change. */
    signature: string;
    frame: number;
}

function animationSignature(template: Template): string {
    return [
        template.frameCount ?? "",
        template.frameWidth ?? "",
        template.secondsPerFrame ?? "",
        template.startTimestamp ?? "",
    ].join(":");
}

/**
 * Calls `onFrameChange` when an animated template advances to a new frame.
 * Call `watch` whenever the template list changes.
 */
export class FrameWatcher {
    #observed = new Map<string, ObservedFrame>();
    #templates: KeyedTemplate[] = [];
    #timer = new Timer();

    constructor(
        private readonly onFrameChange: (
            template: Template,
            frameIndex: number,
        ) => void,
    ) {}

    watch(templates: KeyedTemplate[]): void {
        this.#templates = templates;
        // Not a frame check: a list change must not swallow a pending
        // notification, so known templates keep their last observed frame.
        this.#observe(false);
    }

    stop(): void {
        this.#timer.clear();
        this.#observed.clear();
    }

    #observe(notify: boolean): void {
        const nowSeconds = Date.now() / 1000;
        const activeKeys = new Set<string>();

        for (const { key, template } of this.#templates) {
            activeKeys.add(key);

            const signature = animationSignature(template);
            const frame = getFrameIndex(template, nowSeconds);
            const previous = this.#observed.get(key);
            const sameAnimation = previous?.signature === signature;

            if (sameAnimation && !notify) continue;

            if (sameAnimation && frame > previous.frame) {
                this.onFrameChange(template, frame);
            }

            this.#observed.set(key, { signature, frame });
        }

        for (const key of this.#observed.keys()) {
            if (!activeKeys.has(key)) this.#observed.delete(key);
        }

        const next = getEarliestFrameChange(
            this.#templates.map((item) => item.template),
            nowSeconds,
        );

        if (next === undefined) {
            this.#timer.clear();
        } else {
            this.#timer.at(next, () => this.#observe(true), 25);
        }
    }
}
