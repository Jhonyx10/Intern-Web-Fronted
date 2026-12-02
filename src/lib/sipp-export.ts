import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { toast } from "@/components/Toaster";
import { SCHOOL_ADDRESS, SCHOOL_NAME } from "@/lib/pdf-branding";
import type { PdfResult } from "@/lib/pdf-result";
import type { ReportOptions } from "@/lib/queries/reports";

export type SippSigner = { name: string; title: string };

export type SippReportData = {
    academicYear: string;
    semester: string;
    degreeProgram: string;
    issues: string;
    solutions: string;
    recommendations: string;
    preparedBy: SippSigner[];
    certifiedBy: SippSigner;
};

/** "2025 - 2026" style label, based on today's date. Fallback when no school year is active. */
export function defaultAcademicYear(): string {
    const now = new Date();
    const y = now.getFullYear();
    return now.getMonth() >= 5 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

export function defaultSemester(): string {
    const m = new Date().getMonth();
    return m >= 7 ? "First Semester" : m >= 5 ? "Summer" : "Second Semester";
}

export function emptySippReport(): SippReportData {
    return {
        academicYear: defaultAcademicYear(),
        semester: defaultSemester(),
        degreeProgram: "",
        issues: "",
        solutions: "",
        recommendations: "",
        preparedBy: [
            { name: "", title: "OJT Coordinator" },
            { name: "", title: "OJT Coordinator" },
        ],
        certifiedBy: { name: "", title: "" },
    };
}

/**
 * Blank SIPP report prefilled from what the system already knows:
 *  - academic year  -> the current active school year
 *  - degree program -> the dean's course
 *  - prepared by    -> the coordinators handling the course's sections
 *  - certified by   -> the logged-in dean
 * Every field stays editable on the form.
 */
export function sippFromOptions(
    o?: Pick<ReportOptions, "school_year" | "course_name" | "dean_name" | "coordinators"> | null
): SippReportData {
    const base = emptySippReport();
    const coordinators = o?.coordinators ?? [];

    return {
        ...base,
        academicYear: o?.school_year?.trim() || base.academicYear,
        degreeProgram: o?.course_name ?? "",
        preparedBy: coordinators.length
            ? coordinators.map((name) => ({ name, title: "OJT Coordinator" }))
            : base.preparedBy,
        certifiedBy: { name: o?.dean_name ?? "", title: "Dean" },
    };
}

/** Draws text with an underline beneath it. */
function underlined(doc: jsPDF, text: string, x: number, y: number) {
    doc.text(text, x, y);
    const w = doc.getTextWidth(text);
    doc.setLineWidth(0.25);
    doc.line(x, y + 0.8, x + w, y + 0.8);
}

/** Printed name on a line, with the title under it. Leaves room above for a signature. */
function signer(doc: jsPDF, s: SippSigner, x: number, y: number) {
    const name = s.name.trim().toUpperCase();
    doc.setFont("times", "bold");
    doc.setFontSize(10.5);
    const lineW = Math.max(doc.getTextWidth(name), 65);
    doc.text(name, x, y);
    doc.setLineWidth(0.25);
    doc.line(x, y + 1, x + lineW, y + 1);

    if (s.title.trim()) {
        doc.setFont("times", "normal");
        doc.setFontSize(10);
        doc.text(s.title.trim(), x, y + 5);
    }
}

/** True when at least one of the three columns has text. */
export function sippHasContent(d: SippReportData): boolean {
    return [d.issues, d.solutions, d.recommendations].some((t) => t.trim());
}

/**
 * Draws the report onto the current page of `doc` (legal landscape).
 * Adds pages by itself if the table or signatures run long.
 * Used on its own, and as the front page of the HTE list.
 */
export function drawSippReport(doc: jsPDF, d: SippReportData, schoolName: string = SCHOOL_NAME) {
    const M = 14;
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const cx = pageW / 2;

    /* Title block */
    doc.setTextColor(0);
    doc.setFont("times", "bold");
    doc.setFontSize(12);
    doc.text("ANNUAL REPORT IN THE IMPLEMENTATION OF", cx, 15, { align: "center" });
    doc.setFont("times", "normal");
    doc.text("STUDENT INTERNSHIP PROGRAM IN THE PHILIPPINES (SIPP)", cx, 20.5, { align: "center" });

    // "AY " plain + "2025-2026 Second Semester" italic and underlined, centred together
    const ayLabel = "AY ";
    const ayValue = `${d.academicYear.trim()} ${d.semester.trim()}`.trim();
    doc.setFont("times", "normal");
    const labelW = doc.getTextWidth(ayLabel);
    doc.setFont("times", "italic");
    const valueW = doc.getTextWidth(ayValue);
    const ayX = cx - (labelW + valueW) / 2;
    doc.setFont("times", "normal");
    doc.text(ayLabel, ayX, 26);
    doc.setFont("times", "italic");
    underlined(doc, ayValue, ayX + labelW, 26);

    /* HEI / address / degree program */
    const info: [string, string][] = [
        ["HEI: ", schoolName.toUpperCase()],
        ["ADDRESS: ", SCHOOL_ADDRESS.toUpperCase()],
        ["DEGREE PROGRAM: ", d.degreeProgram.trim().toUpperCase()],
    ];
    doc.setFontSize(10.5);
    info.forEach(([label, value], i) => {
        const y = 35 + i * 5.5;
        doc.setFont("times", "bold");
        doc.text(label, M, y);
        const lw = doc.getTextWidth(label);
        doc.setFont("times", "normal");
        if (value) underlined(doc, value, M + lw, y);
    });

    /* Issues / solutions / recommendations */
    const colW = (pageW - M * 2) / 3;

    autoTable(doc, {
        startY: 52,
        head: [["Issues and Concerns Encountered", "Solutions", "Recommendations"]],
        body: [[d.issues.trim(), d.solutions.trim(), d.recommendations.trim()]],
        theme: "grid",
        styles: {
            font: "times",
            fontSize: 10.5,
            cellPadding: 3,
            lineColor: 0,
            lineWidth: 0.2,
            textColor: 0,
            valign: "top",
            overflow: "linebreak",
        },
        headStyles: { fillColor: 255, textColor: 0, fontStyle: "bold", halign: "center" },
        bodyStyles: { minCellHeight: 60 },
        columnStyles: {
            0: { cellWidth: colW },
            1: { cellWidth: colW },
            2: { cellWidth: colW },
        },
        margin: { left: M, right: M, bottom: 14 },
        didDrawPage: (data) => {
            doc.setFont("times", "normal");
            doc.setFontSize(8);
            doc.setTextColor(90);
            doc.text(`Page ${data.pageNumber}`, pageW - M, pageH - 7, { align: "right" });
            doc.setTextColor(0);
        },
    });

    /* Signatures: prepared by (left), certified correct (right) */
    const ROW_H = 22; // room for a handwritten signature above each printed name
    const needed = 8 + Math.max(d.preparedBy.length, 1) * ROW_H;

    let y = ((doc as any).lastAutoTable?.finalY ?? 60) + 10;
    if (y + needed > pageH - 12) {
        doc.addPage();
        y = 20;
    }

    doc.setTextColor(0);
    doc.setFont("times", "bold");
    doc.setFontSize(10.5);
    doc.text("PREPARED BY:", M, y);
    d.preparedBy.forEach((s, i) => signer(doc, s, M + 12, y + 14 + i * ROW_H));

    const rx = pageW - M - 90;
    doc.setFont("times", "bold");
    doc.setFontSize(10.5);
    doc.text("CERTIFIED CORRECT:", rx, y);
    signer(doc, d.certifiedBy, rx + 12, y + 14);

}

export function buildSippPDF(d: SippReportData, schoolName: string = SCHOOL_NAME): PdfResult | null {
    if (!sippHasContent(d)) {
        toast.error("Nothing to export. Fill in at least one column.");
        return null;
    }

    const doc = new jsPDF({ unit: "mm", format: "legal", orientation: "landscape" });
    drawSippReport(doc, d, schoolName);

    return {
        doc,
        fileName: `SIPP_Annual_Report_${d.academicYear.trim().replace(/\W+/g, "-") || "report"}.pdf`,
    };
}