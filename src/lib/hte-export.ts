import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "@/components/Toaster";
import { SCHOOL_ADDRESS, SCHOOL_NAME } from "@/lib/pdf-branding";
import type { HteRow } from "@/lib/queries/reports";
import type { PdfResult } from "@/lib/pdf-result";
import { drawSippReport, type SippReportData } from "@/lib/sipp-export";

/** "2026-01-28" -> "28-Jan-26" (same style as the official sheet) */
export function fmtHteDate(s: string | null): string {
    const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return "";
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][
        Number(m[2]) - 1
    ];
    return `${Number(m[3])}-${mon}-${m[1].slice(2)}`;
}

/** A logo that is already loaded and converted to PNG, ready for jsPDF */
export type PdfLogo = { dataUrl: string; width: number; height: number };

/** School logo (left corner) and department logo (right corner) */
export type PdfLogos = { school?: PdfLogo | null; department?: PdfLogo | null };

/**
 * Loads an image URL and converts it to PNG (jsPDF can't reliably embed webp).
 * Returns null when the image can't be loaded, so a missing logo never blocks the PDF.
 */
export async function loadPdfLogo(url: string | null | undefined): Promise<PdfLogo | null> {
    if (!url) return null;

    let objectUrl: string | null = null;
    try {
        const res = await fetch(url);
        if (!res.ok) return null;

        objectUrl = URL.createObjectURL(await res.blob());
        const img = new Image();
        img.src = objectUrl;
        await img.decode();

        if (!img.naturalWidth || !img.naturalHeight) return null;

        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;

        ctx.drawImage(img, 0, 0);
        return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
    } catch {
        return null;
    } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
}

/**
 * Puts the school logo on the left and the department logo on the right.
 * On pages that have a title, the logos sit right beside the widest title line
 * (`titled` maps page number -> title width in mm). Other pages, such as table
 * continuation pages, get them in the corners.
 */
function stampLogos(doc: jsPDF, logos: PdfLogos, margin: number, titled: Record<number, number>) {
    const BOX = 18; // mm, largest logo size
    const TOP = 9; // mm
    const GAP = 6; // mm between a logo and the title text
    const pageW = doc.internal.pageSize.getWidth();
    const cx = pageW / 2;
    const pages = doc.getNumberOfPages();

    const size = (logo: PdfLogo) => {
        const scale = Math.min(BOX / logo.width, BOX / logo.height);
        return { w: logo.width * scale, h: logo.height * scale };
    };

    const draw = (logo: PdfLogo, x: number, h: number) =>
        doc.addImage(logo.dataUrl, "PNG", x, TOP + (BOX - h) / 2, size(logo).w, h);

    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        const titleW = titled[i];

        if (logos.school) {
            const { w, h } = size(logos.school);
            const x = titleW ? cx - titleW / 2 - GAP - w : margin;
            draw(logos.school, x, h);
        }
        if (logos.department) {
            const { w, h } = size(logos.department);
            const x = titleW ? cx + titleW / 2 + GAP : pageW - margin - w;
            draw(logos.department, x, h);
        }
    }
    doc.setPage(pages);
}

export function buildHtePDF(
    rows: HteRow[],
    opts: { academicYear: string; semester: string },
    schoolName: string = SCHOOL_NAME,
    /** When given, the annual SIPP report is printed first and the HTE list follows it */
    cover: SippReportData | null = null,
    /** School logo (left) and department logo (right), printed on every page */
    logos: PdfLogos | null = null
): PdfResult | null {
    if (rows.length === 0) {
        toast.error("Nothing to export.");
        return null;
    }

    const doc = new jsPDF({ unit: "mm", format: "legal", orientation: "landscape" });

    // Front page: the annual report, then the HTE list starts on a fresh page
    if (cover) {
        drawSippReport(doc, cover, schoolName);
        doc.addPage();
    }

    // Page that carries the HTE title (page 1, or the page after the SIPP front page)
    const hteFirstPage = doc.getNumberOfPages();

    const M = 14;
    const pageW = doc.internal.pageSize.getWidth();
    const cx = pageW / 2;

    doc.setTextColor(0);
    doc.setFont("times", "bold");
    doc.setFontSize(11);
    doc.text("REPORT ON THE", cx, 14, { align: "center" });
    doc.text("LIST OF HOST TRAINING ESTABLISHMENTS (HTEs) AND STUDENT INTERNS PARTICIPATING IN THE", cx, 19, {
        align: "center",
    });
    doc.text("STUDENT INTERNSHIP PROGRAM IN THE PHILIPPINES (SIPP)", cx, 24, { align: "center" });

    doc.setFont("times", "normal");
    doc.setFontSize(10);
    doc.text(`AY ${opts.academicYear ?? ""} ${opts.semester ?? ""}`, cx, 29.5, { align: "center" });

    doc.setFont("times", "bold");
    doc.setFontSize(10.5);
    doc.text(`HEI: ${schoolName.toUpperCase()}`, M, 37);
    doc.text(`ADDRESS: ${SCHOOL_ADDRESS.toUpperCase()}`, M, 42);

    const head = [
        [
            { content: "NO.", rowSpan: 2 },
            { content: "PARTNER HOST TRAINING ESTABLISHMENTS (HTEs)", rowSpan: 2 },
            { content: "NAME OF STUDENTS INTERNS", rowSpan: 2 },
            { content: "PROGRAM", rowSpan: 2 },
            { content: "GENDER", rowSpan: 2 },
            { content: "DATES OF DURATION OF THE INTERNSHIP", colSpan: 2 },
        ],
        [{ content: "START" }, { content: "END" }],
    ];

    autoTable(doc, {
        startY: 46,
        head,
        body: rows.map((r) => [
            r.no ?? "",
            (r.company ?? "").toUpperCase(),
            r.student_name ?? "",
            r.program ?? "",
            r.gender ?? "",
            fmtHteDate(r.start_date),
            fmtHteDate(r.end_date),
        ]),
        theme: "grid",
        styles: {
            font: "times",
            fontSize: 9,
            cellPadding: 1.6,
            lineColor: 0,
            lineWidth: 0.2,
            textColor: 0,
            valign: "middle",
        },
        headStyles: { fillColor: 255, textColor: 0, fontStyle: "bold", halign: "center" },
        columnStyles: {
            0: { halign: "center", cellWidth: 12 },
            1: { cellWidth: 105 },
            2: { cellWidth: 85 },
            3: { halign: "center", cellWidth: 25 },
            4: { halign: "center", cellWidth: 25 },
            5: { halign: "center", cellWidth: 28 },
            6: { halign: "center", cellWidth: 28 },
        },
        margin: { top: 32, left: M, right: M, bottom: 14 },
        didDrawPage: (data) => {
            const { width, height } = doc.internal.pageSize;
            doc.setFont("times", "normal");
            doc.setFontSize(8);
            doc.setTextColor(90);
            doc.text(`Page ${data.pageNumber}`, width - M, height - 7, { align: "right" });
            doc.setTextColor(0);
        },
    });

    if (logos && (logos.school || logos.department)) {
        const titled: Record<number, number> = {};

        // HTE title: widest line, 11 pt bold
        doc.setFont("times", "bold");
        doc.setFontSize(11);
        titled[hteFirstPage] = doc.getTextWidth(
            "LIST OF HOST TRAINING ESTABLISHMENTS (HTEs) AND STUDENT INTERNS PARTICIPATING IN THE"
        );

        // SIPP front page title: widest line, 11 pt bold
        if (cover) {
            doc.setFontSize(11);
            titled[1] = doc.getTextWidth("STUDENT INTERNSHIP PROGRAM IN THE PHILIPPINES (SIPP)");
        }

        stampLogos(doc, logos, M, titled);
    }

    return { doc, fileName: `HTE_and_Student_Interns_${(opts.academicYear ?? "").replace(/\W+/g, "-")}.pdf` };
}