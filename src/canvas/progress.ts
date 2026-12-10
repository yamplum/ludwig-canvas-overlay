import { forEachBoardPixel } from "./draw";
import type { RenderedTemplate, Size, TemplateProgress } from "./types";

export interface BoardComparison {
    /** 1 for each board pixel that differs from the template that owns it. */
    wrong: Uint8Array;
    /** Progress of each rendered template image, by its index. */
    perItem: TemplateProgress[];
}

/**
 * Compares the templates with the board. Each template counts all of its
 * pixels, even where another template overlaps it; `wrong` follows the
 * template that owns each pixel (see buildPixelOwnership), which is the one
 * drawn there.
 */
export function compareWithBoard(
    rendered: RenderedTemplate[],
    owners: Int32Array,
    board: Size,
    boardPixels: ImageData,
): BoardComparison {
    const wrong = new Uint8Array(owners.length);
    const perItem = rendered.map(() => ({ correct: 0, total: 0 }));
    const boardData = boardPixels.data;

    rendered.forEach((item, itemIndex) => {
        const templateData = item.pixels.data;
        const progress = perItem[itemIndex];

        forEachBoardPixel(item, board, (boardX, boardY, dataIndex) => {
            const boardIndex = boardY * board.width + boardX;
            const boardDataIndex = boardIndex * 4;

            progress.total++;

            if (
                templateData[dataIndex] === boardData[boardDataIndex] &&
                templateData[dataIndex + 1] === boardData[boardDataIndex + 1] &&
                templateData[dataIndex + 2] === boardData[boardDataIndex + 2]
            ) {
                progress.correct++;
            } else if (owners[boardIndex] === itemIndex) {
                wrong[boardIndex] = 1;
            }
        });
    });

    return { wrong, perItem };
}

export function countMarked(mask: Uint8Array): number {
    let count = 0;
    for (const value of mask) count += value;
    return count;
}

export function sameMask(a: Uint8Array | undefined, b: Uint8Array): boolean {
    if (!a || a.length !== b.length) return false;

    for (let index = 0; index < a.length; index++) {
        if (a[index] !== b[index]) return false;
    }

    return true;
}
