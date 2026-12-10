import type { Template } from "../templates/types";
import { getFrameIndex, getFrameWidth } from "../templates/animation";
import { getTemplatePixels } from "../pixels/templatePixels";
import { opaqueBounds, type Bounds } from "../pixels/bounds";

/** The board area covered by a template's current frame, over all layers. */
export async function templateBounds(
    template: Template,
): Promise<Bounds | undefined> {
    const frame = getFrameIndex(template, Date.now() / 1000);
    const layers = await Promise.all(
        template.sources.map((url) =>
            getTemplatePixels(url, frame, getFrameWidth(template)).catch(
                () => null,
            ),
        ),
    );

    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;

    for (const pixels of layers) {
        const bounds = pixels && opaqueBounds(pixels);
        if (!bounds) continue;

        left = Math.min(left, template.x + bounds.x);
        top = Math.min(top, template.y + bounds.y);
        right = Math.max(right, template.x + bounds.x + bounds.width);
        bottom = Math.max(bottom, template.y + bounds.y + bounds.height);
    }

    if (right < left) return undefined;

    return { x: left, y: top, width: right - left, height: bottom - top };
}
