import type { jsPDF } from "jspdf";

/**
 * School name + logo shown at the top of every exported PDF.
 * Set SCHOOL_NAME to the name that should print on reports.
 */
export const SCHOOL_NAME = "Opol Community College";

/** School address, printed on the HTE & intern list. */
export const SCHOOL_ADDRESS = "Opol, Misamis Oriental";

/** Course / section printed under the school name on exports. */
export type PdfScope = {
    course?: string | null;
    section?: string | null;
};

/** PNG data URL plus its pixel size, so the aspect ratio can be kept */
export type PdfLogoImage = { dataUrl: string; width: number; height: number };

export type PdfBranding = {
    schoolName: string;
    /** School logo (the default logo) */
    logo: PdfLogoImage | null;
    /** Department logo, set by the dean for the department. Null when none is set. */
    departmentLogo?: PdfLogoImage | null;
    /** Course and section this report is limited to (filter, or the user's own) */
    scope?: PdfScope | null;
};

/** "BSIT · BSIT 4A" style label, or "" when there is no scope. */
export function scopeText(scope?: PdfScope | null): string {
    return [scope?.course, scope?.section].filter(Boolean).join(" · ");
}

const MAX_LOGO_PX = 256; // keeps the PDF small

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        // Needed so the canvas isn't tainted when the logo comes from another origin
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Could not load logo"));
        img.src = src;
    });
}

/**
 * Loads one logo and converts it to a PNG data URL (jsPDF can't use webp directly).
 * Never throws: returns null if the logo can't be loaded.
 */
async function loadLogoImage(src?: string | null): Promise<PdfLogoImage | null> {
    if (!src) return null;

    try {
        const img = await loadImage(src);
        if (!img.naturalWidth || !img.naturalHeight) return null;

        const ratio = Math.min(1, MAX_LOGO_PX / Math.max(img.naturalWidth, img.naturalHeight));
        const width = Math.max(1, Math.round(img.naturalWidth * ratio));
        const height = Math.max(1, Math.round(img.naturalHeight * ratio));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;

        ctx.drawImage(img, 0, 0, width, height);
        return { dataUrl: canvas.toDataURL("image/png"), width, height };
    } catch {
        return null;
    }
}

/**
 * Loads the school logo and, when given, the department logo.
 * Never throws: if a logo can't be loaded, the PDF just prints without it.
 */
export async function loadPdfBranding(
    logoSrc?: string | null,
    schoolName: string = SCHOOL_NAME,
    scope: PdfScope | null = null,
    departmentLogoSrc?: string | null
): Promise<PdfBranding> {
    const [logo, departmentLogo] = await Promise.all([
        loadLogoImage(logoSrc),
        // No point printing the same image twice
        departmentLogoSrc && departmentLogoSrc !== logoSrc ? loadLogoImage(departmentLogoSrc) : Promise.resolve(null),
    ]);

    return { schoolName, scope, logo, departmentLogo };
}

/** Width in mm for a logo drawn at the given height, keeping its aspect ratio. */
export function logoWidthFor(logo: { width: number; height: number }, heightMm: number): number {
    return (logo.width / logo.height) * heightMm;
}

/**
 * Draws the school logo on the left and the department logo on the right of a
 * centered header title, close to the text.
 *
 * Call it on the current page after the title is drawn. Measure the widest title
 * line with `doc.getTextWidth(...)` (using the title's font and size) and pass it
 * as `titleWidth`.
 */
export function drawHeaderLogos(
    doc: jsPDF,
    branding: Pick<PdfBranding, "logo" | "departmentLogo">,
    opts: {
        /** Width in mm of the widest header title line */
        titleWidth: number;
        /** Top of the logo area, in mm */
        top: number;
        /** Largest logo size in mm (default 18) */
        box?: number;
        /** Space between a logo and the title text, in mm (default 6) */
        gap?: number;
        /** Horizontal center of the title (default: page center) */
        centerX?: number;
    }
) {
    const box = opts.box ?? 18;
    const gap = opts.gap ?? 6;
    const cx = opts.centerX ?? doc.internal.pageSize.getWidth() / 2;

    const place = (logo: PdfLogoImage | null | undefined, side: "left" | "right") => {
        if (!logo) return;
        const scale = Math.min(box / logo.width, box / logo.height);
        const w = logo.width * scale;
        const h = logo.height * scale;
        const x = side === "left" ? cx - opts.titleWidth / 2 - gap - w : cx + opts.titleWidth / 2 + gap;
        doc.addImage(logo.dataUrl, "PNG", x, opts.top + (box - h) / 2, w, h);
    };

    place(branding.logo, "left");
    place(branding.departmentLogo, "right");
}