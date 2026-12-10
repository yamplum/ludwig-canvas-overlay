import { forEachBoardPixel } from "./draw";
import type { RenderedTemplate, Size, TemplateProgress } from "./types";

export interface BoardComparison {
    /** 1 for each board pixel that differs from the template that owns it. */
    wrong: Uint8Array;
    /** Progress of each rendered template image, by its index. */
    perItem: TemplateProgress[];
}

/**
 * Compares the templates with the board. Each board pixel counts once, for
 * the template that owns it (see buildPixelOwnership).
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
            if (owners[boardIndex] !== itemIndex) return;

            progress.total++;

            const boardDataIndex = boardIndex * 4;

            if (
                templateData[dataIndex] === boardData[boardDataIndex] &&
                templateData[dataIndex + 1] === boardData[boardDataIndex + 1] &&
                templateData[dataIndex + 2] === boardData[boardDataIndex + 2]
            ) {
                progress.correct++;
            } else {
                wrong[boardIndex] = 1;
            }
        });
    });

    return { wrong, perItem };
}

export function sameMask(a: Uint8Array | undefined, b: Uint8Array): boolean {
    if (!a || a.length !== b.length) return false;

    for (let index = 0; index < a.length; index++) {
        if (a[index] !== b[index]) return false;
    }

    return true;
}
