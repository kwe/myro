const MEMBER_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

export function memberColor(id: number): string {
    return MEMBER_COLORS[Math.abs(id) % MEMBER_COLORS.length];
}

export function initials(name: string): string {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
}

const DARK = '#111827';
const LIGHT = '#ffffff';

function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;

        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * White on a `#rrggbb` fill when it meets the WCAG contrast `minimum` (4.5 for text, 3 for glyphs),
 * otherwise whichever of white or dark contrasts more.
 */
export function contrastText(fill: string, minimum = 4.5): typeof DARK | typeof LIGHT {
    const hex = /^#[0-9a-f]{3}$/i.test(fill)
        ? `#${fill
              .slice(1)
              .split('')
              .map((c) => c + c)
              .join('')}`
        : fill;

    if (!/^#[0-9a-f]{6}$/i.test(hex)) {
        return DARK;
    }

    const fillLuminance = luminance(hex);
    const onLight = 1.05 / (fillLuminance + 0.05);
    const onDark = (fillLuminance + 0.05) / (luminance(DARK) + 0.05);

    return onLight >= minimum || onLight > onDark ? LIGHT : DARK;
}
