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

export function buildHtePDF(
    rows: HteRow[],
    opts: { academicYear: string; semester: string },
    schoolName: string = SCHOOL_NAME,
    /** When given, the annual SIPP report is printed first and the HTE list follows it */
    cover: SippReportData | null = null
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
    doc.text(`AY ${opts.academicYear} ${opts.semester}`, cx, 29.5, { align: "center" });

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
            r.no,
            r.company.toUpperCase(),
            r.student_name,
            r.program ?? "",
            r.gender,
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
        margin: { left: M, right: M, bottom: 14 },
        didDrawPage: (data) => {
            const { width, height } = doc.internal.pageSize;
            doc.setFont("times", "normal");
            doc.setFontSize(8);
            doc.setTextColor(90);
            doc.text(`Page ${data.pageNumber}`, width - M, height - 7, { align: "right" });
            doc.setTextColor(0);
        },
    });

    return { doc, fileName: `HTE_and_Student_Interns_${opts.academicYear.replace(/\W+/g, "-")}.pdf` };
}