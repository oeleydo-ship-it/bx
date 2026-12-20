import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
).toString();

export interface WordLayoutBlock {
    xPt: number;
    yPt: number;
    widthPt: number;
    heightPt: number;
    align: 'left' | 'center' | 'right';
    fontFamily: string;
    fontSizePt: number;
    bold: boolean;
    italic: boolean;
    color: string;
    lineHeightPt: number;
    joinAsParagraph: boolean;
    lines: string[];
}

export interface WordLayoutPage {
    pageNumber: number;
    widthPt: number;
    heightPt: number;
    backgroundImage: string | null;
    blocks: WordLayoutBlock[];
}

export interface WordLayoutPayload {
    pages: WordLayoutPage[];
}

interface RawPdfSpan {
    str: string;
    xPt: number;
    yPt: number;
    wPt: number;
    hPt: number;
    xPx: number;
    yPx: number;
    wPx: number;
    hPx: number;
    fontSizePt: number;
    fontFamily: string;
    bold: boolean;
    italic: boolean;
    color: string;
}

interface GroupedLine {
    text: string;
    xPt: number;
    yPt: number;
    wPt: number;
    hPt: number;
    fontSizePt: number;
    fontFamily: string;
    bold: boolean;
    italic: boolean;
    color: string;
}

function resolveWordFontMeta(
    rawFontName: string,
    styleFontFamily?: string,
    hints?: { bold?: boolean; italic?: boolean }
): { fontFamily: string; bold: boolean; italic: boolean } {
    const cleaned = rawFontName.replace(/[A-Z]{6}\+/g, '');
    const combined = `${cleaned} ${styleFontFamily || ''}`.toLowerCase();

    let fontFamily = 'Calibri';
    if (
        combined.includes('courier') ||
        combined.includes('consolas') ||
        combined.includes('menlo') ||
        combined.includes('mono')
    ) {
        fontFamily = 'Courier New';
    } else if (combined.includes('cambria')) {
        fontFamily = 'Cambria';
    } else if (combined.includes('georgia')) {
        fontFamily = 'Georgia';
    } else if (
        combined.includes('times') ||
        combined.includes('garamond') ||
        (combined.includes('serif') && !combined.includes('sans'))
    ) {
        fontFamily = 'Times New Roman';
    } else if (combined.includes('segoe')) {
        fontFamily = 'Segoe UI';
    } else if (
        combined.includes('arial') ||
        combined.includes('helvetica') ||
        combined.includes('inter') ||
        combined.includes('roboto')
    ) {
        fontFamily = 'Arial';
    }

    const bold =
        Boolean(hints?.bold) ||
        combined.includes('bold') ||
        combined.includes('black') ||
        combined.includes('heavy') ||
        combined.includes('semibold') ||
        combined.includes('demi') ||
        combined.includes('extrabold') ||
        /[-,_](bd|b)(?=$|[-,_.\s]|mt|ps)/i.test(cleaned) ||
        /\b(600|700|800|900)\b/.test(combined);

    const italic =
        Boolean(hints?.italic) ||
        combined.includes('italic') ||
        combined.includes('oblique') ||
        /[-,_](it|i|bi)(?=$|[-,_.\s]|mt|ps)/i.test(cleaned);

    return { fontFamily, bold, italic };
}

function rgbToHex(r: number, g: number, b: number): string {
    const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

/**
 * Sample true foreground text RGB color by contrasting pixels inside the glyph bounding box
 * against the local perimeter background pixels on the rendered page canvas.
 */
function sampleSpanTextColor(
    imgData: ImageData,
    xPx: number,
    yPx: number,
    wPx: number,
    hPx: number
): string {
    const { data, width: cw, height: ch } = imgData;
    const x0 = Math.max(1, Math.floor(xPx));
    const y0 = Math.max(1, Math.floor(yPx));
    const x1 = Math.min(cw - 2, Math.ceil(xPx + wPx));
    const y1 = Math.min(ch - 2, Math.ceil(yPx + hPx));

    if (x1 <= x0 || y1 <= y0) {
        return '111827';
    }

    // 1. Estimate local background color from perimeter pixels immediately outside the text box
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    let bgCount = 0;
    const stepX = Math.max(1, Math.floor((x1 - x0) / 14));

    for (let x = x0; x <= x1; x += stepX) {
        const topIdx = (Math.max(0, y0 - 2) * cw + x) * 4;
        const botIdx = (Math.min(ch - 1, y1 + 2) * cw + x) * 4;
        bgR += data[topIdx] + data[botIdx];
        bgG += data[topIdx + 1] + data[botIdx + 1];
        bgB += data[topIdx + 2] + data[botIdx + 2];
        bgCount += 2;
    }

    if (bgCount === 0) {
        return '111827';
    }

    bgR /= bgCount;
    bgG /= bgCount;
    bgB /= bgCount;

    // 2. Collect interior pixels with strongest contrast against local background (glyph strokes)
    const candidates: { dist: number; r: number; g: number; b: number }[] = [];
    const innerStepX = Math.max(1, Math.floor((x1 - x0) / 28));
    const innerStepY = Math.max(1, Math.floor((y1 - y0) / 10));

    for (let y = y0; y <= y1; y += innerStepY) {
        for (let x = x0; x <= x1; x += innerStepX) {
            const idx = (y * cw + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
            if (dist >= 45) {
                candidates.push({ dist, r, g, b });
            }
        }
    }

    if (candidates.length === 0) {
        // Low contrast fallback: choose white on dark background, dark slate on light background
        const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
        return bgLuma < 120 ? 'FFFFFF' : '111827';
    }

    candidates.sort((a, b) => b.dist - a.dist);
    const takeCount = Math.max(1, Math.ceil(candidates.length * 0.35));
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;

    for (let i = 0; i < takeCount; i++) {
        sumR += candidates[i].r;
        sumG += candidates[i].g;
        sumB += candidates[i].b;
    }

    return rgbToHex(sumR / takeCount, sumG / takeCount, sumB / takeCount);
}

/**
 * Wrap CanvasRenderingContext2D so canvas font draw operations (fillText / strokeText) are skipped,
 * preserving all raster images, vector backgrounds, cards, gradients, borders, and shapes.
 */
function createTextSuppressedContext(ctx: CanvasRenderingContext2D): CanvasRenderingContext2D {
    return new Proxy(ctx, {
        get(target, prop, receiver) {
            if (prop === 'fillText' || prop === 'strokeText') {
                return () => {};
            }
            const value = Reflect.get(target, prop, receiver);
            return typeof value === 'function' ? value.bind(target) : value;
        },
        set(target, prop, value) {
            return Reflect.set(target, prop, value);
        },
    });
}

/**
 * Clean up any residual path-outlined glyph strokes inside known text span boxes on the background
 * canvas by smoothly interpolating perimeter background colors where perimeter variance is low.
 */
function healResidualTextPixels(
    bgCtx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    spans: RawPdfSpan[]
): void {
    if (spans.length === 0) return;

    const imgData = bgCtx.getImageData(0, 0, cw, ch);
    const { data } = imgData;
    let modified = false;

    for (const sp of spans) {
        const pad = 2;
        const x0 = Math.max(1, Math.floor(sp.xPx - pad));
        const y0 = Math.max(1, Math.floor(sp.yPx - pad));
        const x1 = Math.min(cw - 2, Math.ceil(sp.xPx + sp.wPx + pad));
        const y1 = Math.min(ch - 2, Math.ceil(sp.yPx + sp.hPx + pad));

        if (x1 <= x0 || y1 <= y0 || y1 - y0 > 180) continue;

        const topY = Math.max(0, y0 - 1);
        const botY = Math.min(ch - 1, y1 + 1);
        const hSpan = Math.max(1, y1 - y0);

        for (let x = x0; x <= x1; x++) {
            const topIdx = (topY * cw + x) * 4;
            const botIdx = (botY * cw + x) * 4;

            const tr = data[topIdx];
            const tg = data[topIdx + 1];
            const tb = data[topIdx + 2];
            const br = data[botIdx];
            const bg = data[botIdx + 1];
            const bb = data[botIdx + 2];

            // Skip columns crossing sharp photo/border edges so vector borders & photos stay untouched
            if (Math.abs(tr - br) + Math.abs(tg - bg) + Math.abs(tb - bb) > 75) {
                continue;
            }

            for (let y = y0; y <= y1; y++) {
                const t = (y - y0) / hSpan;
                const expR = tr + (br - tr) * t;
                const expG = tg + (bg - tg) * t;
                const expB = tb + (bb - tb) * t;

                const idx = (y * cw + x) * 4;
                const diff =
                    Math.abs(data[idx] - expR) +
                    Math.abs(data[idx + 1] - expG) +
                    Math.abs(data[idx + 2] - expB);

                if (diff > 28) {
                    data[idx] = Math.round(expR);
                    data[idx + 1] = Math.round(expG);
                    data[idx + 2] = Math.round(expB);
                    modified = true;
                }
            }
        }
    }

    if (modified) {
        bgCtx.putImageData(imgData, 0, 0);
    }
}

function canvasHasNonWhiteVisuals(ctx: CanvasRenderingContext2D, cw: number, ch: number): boolean {
    const { data } = ctx.getImageData(0, 0, cw, ch);
    const step = Math.max(1, Math.floor((cw * ch) / 18000));
    let nonWhite = 0;
    let totalSampled = 0;

    for (let pixel = 0; pixel < cw * ch; pixel += step) {
        const idx = pixel * 4;
        totalSampled++;
        if (data[idx] < 248 || data[idx + 1] < 248 || data[idx + 2] < 248) {
            nonWhite++;
        }
    }

    return totalSampled > 0 && nonWhite / totalSampled > 0.0015;
}

function groupSpansIntoBlocks(spans: RawPdfSpan[], pageWidthPt: number): WordLayoutBlock[] {
    if (spans.length === 0) return [];

    // 1. Sort spans top-to-bottom, left-to-right
    const sorted = [...spans].sort((a, b) =>
        Math.abs(a.yPt - b.yPt) <= Math.max(2.5, Math.min(a.fontSizePt, b.fontSizePt) * 0.3)
            ? a.xPt - b.xPt
            : a.yPt - b.yPt
    );

    // 2. Group same-baseline spans into lines without merging across distinct columns/cards
    const lines: GroupedLine[] = [];

    for (const sp of sorted) {
        const last = lines[lines.length - 1];
        const maxInlineGap = Math.max(sp.fontSizePt * 1.65, 18);

        const sameLine =
            last &&
            Math.abs(last.yPt - sp.yPt) <= Math.max(3.0, last.fontSizePt * 0.38) &&
            Math.abs(last.fontSizePt - sp.fontSizePt) <= 1.2 &&
            last.fontFamily === sp.fontFamily &&
            last.bold === sp.bold &&
            last.italic === sp.italic &&
            last.color === sp.color &&
            sp.xPt >= last.xPt - 4 &&
            sp.xPt - (last.xPt + last.wPt) <= maxInlineGap;

        if (sameLine && last) {
            const gap = sp.xPt - (last.xPt + last.wPt);
            const needsSpace =
                !last.text.endsWith(' ') && !sp.str.startsWith(' ') && gap > sp.fontSizePt * 0.14;
            last.text += (needsSpace ? ' ' : '') + sp.str;
            const rightEdge = Math.max(last.xPt + last.wPt, sp.xPt + sp.wPt);
            last.wPt = rightEdge - last.xPt;
            last.hPt = Math.max(last.hPt, sp.hPt);
            last.yPt = Math.min(last.yPt, sp.yPt);
        } else {
            lines.push({
                text: sp.str,
                xPt: sp.xPt,
                yPt: sp.yPt,
                wPt: sp.wPt,
                hPt: sp.hPt,
                fontSizePt: sp.fontSizePt,
                fontFamily: sp.fontFamily,
                bold: sp.bold,
                italic: sp.italic,
                color: sp.color,
            });
        }
    }

    // 3. Group consecutive paragraph lines within the same column/card into cohesive editable blocks
    const blocks: WordLayoutBlock[] = [];

    for (const line of lines) {
        const prev = blocks[blocks.length - 1];
        if (prev) {
            const prevBottom = prev.yPt + prev.heightPt;
            const verticalGap = line.yPt - prevBottom;
            const sameTypography =
                prev.fontFamily === line.fontFamily &&
                Math.abs(prev.fontSizePt - line.fontSizePt) <= 0.8 &&
                prev.bold === line.bold &&
                prev.italic === line.italic &&
                prev.color === line.color;

            const leftAlignedMatch = Math.abs(prev.xPt - line.xPt) <= 4.5;
            const prevCenter = prev.xPt + prev.widthPt / 2;
            const lineCenter = line.xPt + line.wPt / 2;
            const centerAlignedMatch =
                Math.abs(prevCenter - lineCenter) <= 6.0 &&
                Math.abs(prev.widthPt - line.wPt) <= pageWidthPt * 0.45;

            const isBulletStart = /^[•·\-–—*]|\d+[.)]\s/.test(line.text.trim());

            if (
                sameTypography &&
                !isBulletStart &&
                verticalGap >= -2.5 &&
                verticalGap <= line.fontSizePt * 0.85 &&
                (leftAlignedMatch || centerAlignedMatch)
            ) {
                const nextLeft = Math.min(prev.xPt, line.xPt);
                const nextRight = Math.max(prev.xPt + prev.widthPt, line.xPt + line.wPt);
                const totalLines = prev.lines.length + 1;
                prev.xPt = nextLeft;
                prev.widthPt = nextRight - nextLeft;
                prev.heightPt = line.yPt + line.hPt - prev.yPt;
                prev.lines.push(line.text);
                prev.lineHeightPt = Math.max(
                    prev.fontSizePt * 1.12,
                    Math.round((prev.heightPt / totalLines) * 10) / 10
                );
                if (!leftAlignedMatch && centerAlignedMatch) {
                    prev.align = 'center';
                }
                prev.joinAsParagraph = prev.widthPt > prev.fontSizePt * 14;
                continue;
            }
        }

        // Detect page-centered standalone titles/headings
        const pageCenter = pageWidthPt / 2;
        const lineCenter = line.xPt + line.wPt / 2;
        const isPageCentered =
            line.wPt < pageWidthPt * 0.82 &&
            line.xPt > 28 &&
            Math.abs(lineCenter - pageCenter) <= 8;

        blocks.push({
            xPt: Math.round(line.xPt * 100) / 100,
            yPt: Math.round(line.yPt * 100) / 100,
            widthPt: Math.round(line.wPt * 100) / 100,
            heightPt: Math.round(line.hPt * 100) / 100,
            align: isPageCentered ? 'center' : 'left',
            fontFamily: line.fontFamily,
            fontSizePt: line.fontSizePt,
            bold: line.bold,
            italic: line.italic,
            color: line.color,
            lineHeightPt: Math.round(line.fontSizePt * 1.2 * 10) / 10,
            joinAsParagraph: false,
            lines: [line.text],
        });
    }

    return blocks;
}

/**
 * Extract exact PDF visual design, clean text-free background graphics/images,
 * and positioned editable typography blocks for 1:1 Word (.docx) conversion.
 */
export async function extractPdfDesignForWord({
    file,
    documentId,
    maxPages = 40,
    onProgress,
}: {
    file?: File | null;
    documentId?: string;
    maxPages?: number;
    onProgress?: (statusText: string) => void;
}): Promise<WordLayoutPayload> {
    let data: ArrayBuffer;

    onProgress?.('Loading PDF source...');
    if (file) {
        data = await file.arrayBuffer();
    } else if (documentId) {
        const res = await fetch(`/app/documents/items/${documentId}/preview`, {
            headers: { Accept: 'application/pdf' },
        });
        if (!res.ok) {
            throw new Error('Unable to read selected PDF document.');
        }
        data = await res.arrayBuffer();
    } else {
        throw new Error('No PDF source selected.');
    }

    const task = pdfjsLib.getDocument({ data, fontExtraProperties: true });
    try {
        const pdfDoc = await task.promise;
        if (pdfDoc.numPages > maxPages) {
            throw new Error('Use server conversion for the complete document.');
        }
        return await extractPages(pdfDoc, onProgress);
    } finally {
        await task.destroy();
    }
}

async function extractPages(
    pdfDoc: pdfjsLib.PDFDocumentProxy,
    onProgress?: (statusText: string) => void
): Promise<WordLayoutPayload> {
    const totalPages = pdfDoc.numPages;
    const pages: WordLayoutPage[] = [];

    for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
        onProgress?.(`Analyzing page ${pageNo} of ${totalPages} (design, images & typography)...`);

        const page = await pdfDoc.getPage(pageNo);
        const baseViewport = page.getViewport({ scale: 1.0 });
        const widthPt = Math.round(baseViewport.width * 100) / 100;
        const heightPt = Math.round(baseViewport.height * 100) / 100;

        const maxDim = Math.max(widthPt, heightPt, 1);
        const targetMaxPx = totalPages > 6 ? 1280 : totalPages > 2 ? 1550 : 1850;
        const jpegQuality = totalPages > 6 ? 0.74 : 0.84;
        const renderScale = Math.min(2.0, Math.max(1.15, targetMaxPx / maxDim));
        const renderViewport = page.getViewport({ scale: renderScale });
        const cw = Math.max(1, Math.round(renderViewport.width));
        const ch = Math.max(1, Math.round(renderViewport.height));

        // 1. Render full page to sample exact foreground glyph colors
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = cw;
        fullCanvas.height = ch;
        const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
        if (!fullCtx) {
            throw new Error('Canvas 2D context unavailable.');
        }
        fullCtx.fillStyle = '#FFFFFF';
        fullCtx.fillRect(0, 0, cw, ch);
        await page.render({ canvasContext: fullCtx, viewport: renderViewport, canvas: fullCanvas }).promise;

        const fullImgData = fullCtx.getImageData(0, 0, cw, ch);

        // 2. Extract positioned text spans with exact font metrics and sampled colors
        const textContent = await page.getTextContent();
        const styles = (textContent.styles || {}) as Record<string, { fontFamily?: string }>;
        const rawSpans: RawPdfSpan[] = [];

        for (const item of textContent.items as any[]) {
            if (!item.str || !String(item.str).trim()) continue;

            const tx = pdfjsLib.Util.transform(renderViewport.transform, item.transform);
            const fontHeightPx =
                Math.hypot(tx[2], tx[3]) ||
                Math.hypot(tx[0], tx[1]) ||
                (Math.hypot(item.transform[2], item.transform[3]) || 10) * renderScale;
            const fontSizePt = Math.max(
                5.5,
                Math.min(84, Math.round((fontHeightPx / renderScale) * 10) / 10)
            );
            const itemWidthPx = Math.max(4, (item.width || 0) * renderScale);

            const xPx = tx[4];
            const yPx = tx[5] - fontHeightPx * 0.86;
            const wPx = itemWidthPx;
            const hPx = fontHeightPx * 1.12;

            let realFontName = String(item.fontName || '');
            let objBold = false;
            let objItalic = false;

            try {
                if (item.fontName && page.commonObjs.has(item.fontName)) {
                    const fontObj = page.commonObjs.get(item.fontName) as any;
                    if (fontObj) {
                        if (typeof fontObj.name === 'string' && fontObj.name) {
                            realFontName = `${fontObj.name} ${realFontName}`;
                        }
                        if (fontObj.bold || fontObj.black) objBold = true;
                        if (fontObj.italic) objItalic = true;
                    }
                }
            } catch {
                // Keep item.fontName fallback
            }

            const fontMeta = resolveWordFontMeta(realFontName, styles[item.fontName]?.fontFamily, {
                bold: objBold,
                italic: objItalic,
            });

            const sampledHex = sampleSpanTextColor(fullImgData, xPx, yPx, wPx, hPx);

            rawSpans.push({
                str: String(item.str),
                xPt: xPx / renderScale,
                yPt: yPx / renderScale,
                wPt: wPx / renderScale,
                hPt: hPx / renderScale,
                xPx,
                yPx,
                wPx,
                hPx,
                fontSizePt,
                fontFamily: fontMeta.fontFamily,
                bold: fontMeta.bold,
                italic: fontMeta.italic,
                color: sampledHex,
            });
        }

        const blocks = groupSpansIntoBlocks(rawSpans, widthPt);

        // 3. Render clean visual design & embedded images layer without text glyphs
        let backgroundImage: string | null = null;

        if (blocks.length === 0) {
            // Scanned or pure-graphic page: preserve full rendered visual page
            if (canvasHasNonWhiteVisuals(fullCtx, cw, ch)) {
                backgroundImage = fullCanvas.toDataURL('image/jpeg', jpegQuality);
            }
        } else {
            const bgCanvas = document.createElement('canvas');
            bgCanvas.width = cw;
            bgCanvas.height = ch;
            const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });

            if (bgCtx) {
                bgCtx.fillStyle = '#FFFFFF';
                bgCtx.fillRect(0, 0, cw, ch);
                const proxyCtx = createTextSuppressedContext(bgCtx);
                await page.render({
                    canvasContext: proxyCtx,
                    viewport: renderViewport,
                    canvas: bgCanvas,
                }).promise;

                healResidualTextPixels(bgCtx, cw, ch, rawSpans);

                if (canvasHasNonWhiteVisuals(bgCtx, cw, ch)) {
                    backgroundImage = bgCanvas.toDataURL('image/jpeg', jpegQuality);
                }
            }
        }

        pages.push({
            pageNumber: pageNo,
            widthPt,
            heightPt,
            backgroundImage,
            blocks,
        });
    }

    onProgress?.('Building Word (.docx) package...');
    return { pages };
}
