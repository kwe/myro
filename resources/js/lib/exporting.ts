export type ExportFormat = 'svg' | 'png' | 'pdf';

interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

// Room around the shapes, with extra above for frame titles, which sit outside their frame.
const MARGIN_X = 40;
const MARGIN_Y = 60;
// Browsers refuse to draw very large canvases, so big boards get a lower resolution instead of failing.
const MAX_CANVAS_SIDE = 8000;
const MAX_CANVAS_AREA = 40_000_000;

/** Downloads the board's shapes (not the grid, selection or cursors) as an SVG, PNG or PDF file. */
export async function exportBoard(svg: SVGSVGElement, box: Box, format: ExportFormat, name: string): Promise<void> {
    const { markup, width, height } = standaloneSvg(svg, box);
    const filename = `${slug(name)}.${format}`;

    if (format === 'svg') {
        download(new Blob([markup], { type: 'image/svg+xml' }), filename);
        return;
    }

    const scale = Math.min(
        format === 'pdf' ? 3 : 2,
        MAX_CANVAS_SIDE / Math.max(width, height),
        Math.sqrt(MAX_CANVAS_AREA / (width * height)),
    );
    const canvas = await rasterize(markup, width, height, scale);

    if (format === 'png') {
        download(await canvasBlob(canvas, 'image/png'), filename);
        return;
    }

    const jpeg = new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
    download(pdf(jpeg, canvas.width, canvas.height, width, height), filename);
}

/** A copy of the canvas that renders on its own: cropped to the shapes, with text as plain SVG text. */
function standaloneSvg(svg: SVGSVGElement, box: Box): { markup: string; width: number; height: number } {
    const width = Math.ceil(box.w + MARGIN_X * 2);
    const height = Math.ceil(box.h + MARGIN_Y * 2);
    const clone = svg.cloneNode(true) as SVGSVGElement;

    replaceHtmlText(svg, clone);
    clone.querySelectorAll('[data-export="skip"]').forEach((node) => node.remove());
    clone.querySelector('[data-layer="content"]')?.removeAttribute('transform');
    clone.removeAttribute('class');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('viewBox', `${box.x - MARGIN_X} ${box.y - MARGIN_Y} ${width} ${height}`);
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));

    return { markup: new XMLSerializer().serializeToString(clone), width, height };
}

/**
 * Labels are HTML inside <foreignObject>, which most SVG tools can't show and which Safari won't draw onto a canvas.
 * The browser has already wrapped that text into lines, so measure where each line landed and write it as SVG <text>.
 */
function replaceHtmlText(source: SVGSVGElement, clone: SVGSVGElement) {
    const originals = source.querySelectorAll('foreignObject');
    const copies = clone.querySelectorAll('foreignObject');

    originals.forEach((original, i) => {
        const copy = copies[i];

        // The replacement sits where the <foreignObject> was, so measure in its parent's coordinates.
        const toWorld = (original.parentNode as SVGGraphicsElement | null)?.getScreenCTM()?.inverse();

        if (!copy || !toWorld || original.closest('[data-export="skip"]')) {
            return;
        }

        // Labels hide whatever overflows their box, so clip the replacement text to the same box.
        const clipId = `export-label-${i}`;
        const clip = svgElement('clipPath', { id: clipId });
        clip.appendChild(
            svgElement('rect', {
                x: original.x.baseVal.value,
                y: original.y.baseVal.value,
                width: original.width.baseVal.value,
                height: original.height.baseVal.value,
            }),
        );
        const group = svgElement('g', { 'clip-path': `url(#${clipId})` });

        original.querySelectorAll('*').forEach((element) => {
            const style = getComputedStyle(element);
            const background = style.backgroundColor;
            const rect = element.getBoundingClientRect();

            // Connector labels sit on a small tinted badge so the line doesn't run through the text.
            if (background && !/rgba\(.*,\s*0\)|transparent/.test(background) && element.textContent?.trim()) {
                const [topLeft, bottomRight] = [
                    worldPoint(toWorld, rect.left, rect.top),
                    worldPoint(toWorld, rect.right, rect.bottom),
                ];
                const badge = svgElement('rect', {
                    x: topLeft.x,
                    y: topLeft.y,
                    width: bottomRight.x - topLeft.x,
                    height: bottomRight.y - topLeft.y,
                    rx: 4,
                    fill: background,
                });
                group.appendChild(badge);
            }
        });

        textNodes(original).forEach((node) => {
            const parent = node.parentElement;

            if (!parent) {
                return;
            }

            const style = getComputedStyle(parent);

            lines(node).forEach((line) => {
                const start = worldPoint(toWorld, line.left, line.top);
                const end = worldPoint(toWorld, line.left, line.bottom);
                const text = svgElement('text', {
                    x: start.x,
                    y: start.y + (end.y - start.y) * 0.8,
                    fill: style.color,
                    'font-family': style.fontFamily,
                    'font-size': style.fontSize,
                    'font-weight': style.fontWeight,
                    'font-style': style.fontStyle,
                    'xml:space': 'preserve',
                });
                text.textContent = line.text;
                group.appendChild(text);
            });
        });

        const wrapper = svgElement('g', {});
        wrapper.append(clip, group);
        copy.replaceWith(wrapper);
    });
}

function textNodes(root: Node): Text[] {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];

    while (walker.nextNode()) {
        const node = walker.currentNode as Text;

        if (node.data.trim()) {
            nodes.push(node);
        }
    }

    return nodes;
}

interface Line {
    text: string;
    left: number;
    top: number;
    bottom: number;
}

/** Splits a wrapped text node into the lines the browser drew, by watching where each character lands. */
function lines(node: Text): Line[] {
    const range = document.createRange();
    const result: Line[] = [];
    let current: Line | null = null;

    for (let i = 0; i < node.data.length; i++) {
        const character = node.data[i];
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];

        if (character === '\n' || !rect || rect.width === 0) {
            if (current && character !== '\n') {
                current.text += character;
            }
            continue;
        }

        if (!current || rect.top > current.top + (current.bottom - current.top) / 2) {
            current = { text: '', left: rect.left, top: rect.top, bottom: rect.bottom };
            result.push(current);

            if (!character.trim()) {
                continue;
            }
        }

        current.text += character;
    }

    return result.map((line) => ({ ...line, text: line.text.trimEnd() })).filter((line) => line.text.length > 0);
}

function worldPoint(matrix: DOMMatrix, x: number, y: number): { x: number; y: number } {
    const point = new DOMPoint(x, y).matrixTransform(matrix);

    return { x: round(point.x), y: round(point.y) };
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

function svgElement(name: string, attributes: Record<string, string | number>): SVGElement {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));

    return element;
}

async function rasterize(markup: string, width: number, height: number, scale: number): Promise<HTMLCanvasElement> {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));

    const context = canvas.getContext('2d');

    if (!context) {
        throw new Error('This browser cannot draw images.');
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    return canvas;
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
    return new Promise((resolve, reject) =>
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image.'))),
            type,
            quality,
        ),
    );
}

/** A one-page PDF showing a JPEG at the given page size in points. */
export function pdf(jpeg: Uint8Array, pixelWidth: number, pixelHeight: number, width: number, height: number): Blob {
    const encoder = new TextEncoder();
    const parts: Uint8Array[] = [];
    const offsets: number[] = [];
    let length = 0;

    const write = (chunk: string | Uint8Array) => {
        const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
        parts.push(bytes);
        length += bytes.length;
    };
    const object = (body: string, stream?: Uint8Array) => {
        offsets.push(length);
        write(`${offsets.length} 0 obj\n${body}\n`);

        if (stream) {
            write('stream\n');
            write(stream);
            write('\nendstream\n');
        }

        write('endobj\n');
    };

    const drawing = encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /Board Do Q`);

    write('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    object('<< /Type /Catalog /Pages 2 0 R >>');
    object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    object(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Board 4 0 R >> >> /Contents 5 0 R >>`,
    );
    object(
        `<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
        jpeg,
    );
    object(`<< /Length ${drawing.length} >>`, drawing);

    const xref = length;
    write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
    offsets.forEach((offset) => write(`${String(offset).padStart(10, '0')} 00000 n \n`));
    write(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

function download(blob: Blob, filename: string) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function slug(name: string): string {
    return (
        name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'myro-board'
    );
}
