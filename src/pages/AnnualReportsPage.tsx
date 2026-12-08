import { useEffect, useMemo, useRef, useState } from "react";
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Check,
    FileSpreadsheet,
    FileText,
    History as HistoryIcon,
    Loader2,
    Lock,
    Trash2,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useReport, useReportOptions, type HteRow, type ReportFilters } from "@/lib/queries/reports";
import { saveAnnualReport, type AnnualReportRow } from "@/lib/queries/annual-reports";
import type { ExportTable } from "@/lib/table-export";
import { buildHtePDF, fmtHteDate, loadPdfLogo } from "@/lib/hte-export";
import { useTheme } from "@/context/ThemeContext";
import OCCLOGO from "@/assets/OCC logo.webp";
import { emptySippReport, sippFromOptions, sippHasContent, type SippReportData } from "@/lib/sipp-export";
import { toast } from "@/components/Toaster";
import type { PdfResult } from "@/lib/pdf-result";
import { usePdfPreview } from "@/components/modal/previews/PdfPreviewModal";
import {
    CsvPreviewModal,
    DataTable,
    StudentCell,
    fmtDate,
    outlineBtn,
    selectClass,
    solidBtn,
    toISODate,
    type Col,
} from "./ReportsCategoryPage";

/* ─────────────────────────── constants & types ─────────────────────────── */

type Mode = "current" | "history";
type Step = 1 | 2;
type ColumnKey = "issues" | "solutions" | "recommendations";
type ListResponse<T> = { data: T[]; columns?: { id: number | string; title: string }[] };

const NO_FILTERS: ReportFilters = {};

const COLUMNS: { key: ColumnKey; label: string; hint: string }[] = [
    {
        key: "issues",
        label: "Issues and concerns encountered",
        hint: "Write each issue as a short paragraph. Leave a blank line between paragraphs.",
    },
    {
        key: "solutions",
        label: "Solutions",
        hint: "What was done about the issues above.",
    },
    {
        key: "recommendations",
        label: "Recommendations",
        hint: "Start a line with \u2022 for bullets. Leave a blank line between items.",
    },
];

const fieldClass =
    "w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-xs text-[var(--color-ink)] outline-none transition focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)]";

const hteCols: Col<HteRow>[] = [
    { header: "No.", value: (r) => r.no },
    { header: "Partner Host Training Establishment (HTE)", value: (r) => r.company },
    {
        header: "Name of Student Intern",
        value: (r) => r.student_name,
        cell: (r) => <StudentCell name={r.student_name} number={r.student_number} />,
    },
    { header: "Program", value: (r) => r.program ?? "—" },
    { header: "Gender", value: (r) => r.gender || "—" },
    { header: "Start", value: (r) => fmtHteDate(r.start_date) || "—" },
    { header: "End", value: (r) => fmtHteDate(r.end_date) || "—" },
];

function isDeanUser(user: unknown, scopeType?: string | null): boolean {
    if (scopeType === "dean") return true;
    const role = (user as { role?: string | { name?: string; slug?: string } } | null)?.role;
    if (typeof role === "string") return role.toLowerCase() === "dean";
    const roleName = (role?.name ?? role?.slug ?? "").toLowerCase();
    return roleName === "dean";
}

/* ─────────────────────────── SIPP draft (kept across navigation) ─────────────────────────── */

type SippDraft = Pick<SippReportData, "issues" | "solutions" | "recommendations">;

function loadSippDraft(key: string): Partial<SippDraft> {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as Partial<SippDraft>) : {};
    } catch {
        return {};
    }
}

function saveSippDraft(key: string, d: SippDraft) {
    try {
        if (!d.issues.trim() && !d.solutions.trim() && !d.recommendations.trim()) {
            localStorage.removeItem(key);
        } else {
            localStorage.setItem(key, JSON.stringify(d));
        }
    } catch {
        // storage unavailable: the draft just won't survive navigation
    }
}

/* ─────────────────────────── small pieces ─────────────────────────── */

function Fact({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex min-w-0 items-center gap-2 rounded-xl border border-[var(--color-line)] bg-slate-50 px-3 py-1.5">
            <Lock size={11} className="shrink-0 text-slate-400" aria-hidden />
            <span className="shrink-0 text-[11px] font-medium text-[var(--color-muted)]">{label}</span>
            <span className="truncate text-xs font-semibold text-[var(--color-ink)]">{value || "—"}</span>
        </div>
    );
}

function Stepper({ step }: { step: Step }) {
    const items = [
        { n: 1, label: "SIPP annual report" },
        { n: 2, label: "HTE & intern list" },
    ];

    return (
        <ol className="flex flex-wrap items-center gap-3">
            {items.map((s, i) => {
                const done = step > s.n;
                const active = step === s.n;
                return (
                    <li key={s.n} className="flex items-center gap-3" aria-current={active ? "step" : undefined}>
                        <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${active
                                ? "bg-[var(--color-accent)] text-white"
                                : done
                                    ? "bg-emerald-500 text-white"
                                    : "bg-slate-200 text-slate-500"
                                }`}
                        >
                            {done ? <Check size={13} /> : s.n}
                        </span>
                        <span
                            className={`text-xs font-semibold ${active ? "text-[var(--color-ink)]" : "text-[var(--color-muted)]"}`}
                        >
                            {s.label}
                        </span>
                        {i < items.length - 1 && <span className="h-px w-8 bg-[var(--color-line)]" aria-hidden />}
                    </li>
                );
            })}
        </ol>
    );
}

function ModeToggle({
    mode,
    onChange,
    readOnly,
}: {
    mode: Mode;
    onChange: (m: Mode) => void;
    readOnly?: boolean;
}) {
    const options: { key: Mode; label: string }[] = readOnly
        ? [{ key: "history", label: "History" }]
        : [
            { key: "current", label: "This year" },
            { key: "history", label: "History" },
        ];

    return (
        <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-white p-1 shadow-sm" role="group" aria-label="View">
            {options.map((o) => (
                <button
                    key={o.key}
                    type="button"
                    aria-pressed={mode === o.key}
                    onClick={() => onChange(o.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${mode === o.key
                        ? "bg-[var(--color-accent)] text-white"
                        : "text-[var(--color-muted)] hover:bg-slate-100 hover:text-[var(--color-ink)]"
                        }`}
                >
                    {o.key === "history" && <HistoryIcon size={13} />}
                    {o.label}
                </button>
            ))}
        </div>
    );
}

/** The three text columns. Editable when onChange is given, plain text otherwise. */
function SippColumns({
    data,
    onChange,
}: {
    data: SippReportData;
    onChange?: (key: ColumnKey, value: string) => void;
}) {
    return (
        <div className="grid gap-4 lg:grid-cols-3">
            {COLUMNS.map((c) => (
                <div key={c.key}>
                    <span className="block text-xs font-semibold text-[var(--color-ink)]">{c.label}</span>
                    {onChange && <span className="mb-1.5 block text-[11px] text-[var(--color-muted)]">{c.hint}</span>}
                    {onChange ? (
                        <textarea
                            value={data[c.key]}
                            onChange={(e) => onChange(c.key, e.target.value)}
                            rows={14}
                            aria-label={c.label}
                            className={`${fieldClass} resize-y leading-relaxed`}
                        />
                    ) : (
                        <div className="mt-1.5 max-h-80 min-h-[6rem] overflow-auto whitespace-pre-wrap rounded-xl border border-[var(--color-line)] bg-slate-50 px-3 py-2 text-xs leading-relaxed text-[var(--color-ink)]">
                            {data[c.key]?.trim() ? data[c.key] : "—"}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}

/** Coordinators and dean, as they are on record. Nothing here can be edited. */
function Signatories({ data }: { data?: Partial<SippReportData> | null }) {
    const row = "flex items-center justify-between gap-3 rounded-xl border border-[var(--color-line)] bg-slate-50 px-3 py-2 text-xs";
    const prepared = Array.isArray(data?.preparedBy)
        ? data.preparedBy.filter((p) => p?.name?.trim())
        : [];
    const certifiedName = data?.certifiedBy?.name?.trim() ?? "";
    const certifiedTitle = data?.certifiedBy?.title ?? "";

    return (
        <div className="grid gap-6 lg:grid-cols-2">
            <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink)]">
                    <Lock size={11} className="text-slate-400" aria-hidden />
                    Prepared by
                </p>
                <ul className="space-y-1.5">
                    {prepared.length > 0 ? (
                        prepared.map((p, i) => (
                            <li key={i} className={row}>
                                <span className="font-semibold text-[var(--color-ink)]">{p.name}</span>
                                <span className="text-[var(--color-muted)]">{p.title}</span>
                            </li>
                        ))
                    ) : (
                        <li className={`${row} text-[var(--color-muted)]`}>
                            No coordinator on record. The PDF will have a blank signature line.
                        </li>
                    )}
                </ul>
            </div>

            <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink)]">
                    <Lock size={11} className="text-slate-400" aria-hidden />
                    Certified correct
                </p>
                <div className={row}>
                    {certifiedName ? (
                        <>
                            <span className="font-semibold text-[var(--color-ink)]">{certifiedName}</span>
                            <span className="text-[var(--color-muted)]">{certifiedTitle}</span>
                        </>
                    ) : (
                        <span className="text-[var(--color-muted)]">
                            No dean on record. The PDF will have a blank signature line.
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
}

function HteTable({
    rows,
    isLoading,
    isError,
    onRetry,
}: {
    rows: HteRow[];
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
}) {
    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 p-12 text-xs text-[var(--color-muted)]">
                <Loader2 size={16} className="animate-spin text-[var(--color-accent)]" />
                Loading the HTE list...
            </div>
        );
    }

    if (isError) {
        return (
            <div className="p-12 text-center">
                <AlertCircle size={28} className="mx-auto mb-2 text-rose-500" />
                <p className="text-xs font-medium text-slate-700">The HTE list could not be loaded.</p>
                <button type="button" onClick={onRetry} className="mt-2 text-xs font-medium text-[var(--color-accent)] underline">
                    Try again
                </button>
            </div>
        );
    }

    if (rows.length === 0) {
        return (
            <div className="p-12 text-center">
                <FileText size={32} className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-semibold text-[var(--color-ink)]">No placed interns yet</p>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                    Interns appear here once they have a company placement.
                </p>
            </div>
        );
    }

    return <DataTable cols={hteCols} rows={rows} />;
}

function hteTable(rows: HteRow[], subtitle: string): ExportTable {
    return {
        title: "HTE & intern list",
        subtitle,
        headers: hteCols.map((c) => c.header),
        rows: rows.map((r) => hteCols.map((c) => c.value(r))),
        fileName: `HTE_intern_list_${toISODate(new Date())}`,
    };
}

/** Every saved school year in one CSV: the HTE rows, tagged with their school year and semester. */
function historyTable(reports: AnnualReportRow[]): ExportTable {
    return {
        title: "Annual reports history",
        subtitle: "All saved school years",
        headers: ["School year", "Semester", ...hteCols.map((c) => c.header)],
        rows: reports.flatMap((r) =>
            r.hte_rows.map((row) => [
                r.school_year ?? "—",
                r.semester ?? "—",
                ...hteCols.map((c) => c.value(row)),
            ])
        ),
        fileName: `Annual_reports_history_${toISODate(new Date())}`,
    };
}

/* ─────────────────────────── page ─────────────────────────── */

export default function AnnualReportsPage() {
    const { token, user } = useAuth();
    const { show, modal } = usePdfPreview("Report preview");
    const { logoUrl: departmentLogoUrl } = useTheme();
    const { data: options } = useReportOptions(token, {});

    const isDean = isDeanUser(user, options?.scope_type);

    const [mode, setMode] = useState<Mode>("current");
    const [step, setStep] = useState<Step>(1);
    const [includeCover, setIncludeCover] = useState(true);
    const [csvPreview, setCsvPreview] = useState<ExportTable | null>(null);
    const [historyId, setHistoryId] = useState<number | "">("");

    const effectiveMode: Mode = isDean ? "history" : mode;

    /* ── values that come from the system (never typed) ── */

    const semesterFromSystem = (options as { semester?: string | null } | undefined)?.semester ?? null;
    const programFromSystem = options?.course_name ?? null;

    /* ── SIPP text (kept in localStorage so leaving the page loses nothing) ── */

    const draftKey = `sipp-draft:${(user as { id?: number | string } | null)?.id ?? "me"}`;
    const [sipp, setSipp] = useState<SippReportData>(() => ({
        ...emptySippReport(),
        ...loadSippDraft(draftKey),
    }));

    useEffect(() => {
        if (isDean) return;
        saveSippDraft(draftKey, {
            issues: sipp.issues,
            solutions: sipp.solutions,
            recommendations: sipp.recommendations,
        });
    }, [isDean, draftKey, sipp.issues, sipp.solutions, sipp.recommendations]);

    const seeded = useRef(false);
    useEffect(() => {
        if (!options || seeded.current) return;
        seeded.current = true;

        const fromSystem = sippFromOptions(options);
        setSipp((p) => ({
            ...fromSystem,
            degreeProgram: fromSystem.degreeProgram || p.degreeProgram,
            issues: p.issues,
            solutions: p.solutions,
            recommendations: p.recommendations,
        }));
    }, [options]);

    const schoolYear = options?.school_year ?? sipp.academicYear;
    const semester = semesterFromSystem ?? sipp.semester;

    const report = useMemo<SippReportData>(
        () => ({
            ...sipp,
            academicYear: schoolYear,
            semester,
            degreeProgram: programFromSystem || sipp.degreeProgram,
        }),
        [sipp, schoolYear, semester, programFromSystem]
    );

    const setText = (key: ColumnKey, value: string) => {
        if (isDean) return;
        setSipp((p) => ({ ...p, [key]: value }));
    };

    const clearSippText = () => {
        if (isDean) return;
        setSipp((p) => ({ ...p, issues: "", solutions: "", recommendations: "" }));
    };

    /* ── HTE list (this year) ── */

    const hte = useReport<ListResponse<unknown>>(
        "hte-list",
        NO_FILTERS,
        token,
        !isDean && effectiveMode === "current" && step === 2
    );
    const hteRows = (hte.data?.data ?? []) as HteRow[];

    /* ── History ── */

    const history = useReport<ListResponse<AnnualReportRow>>(
        "annual-history",
        NO_FILTERS,
        token,
        effectiveMode === "history"
    );
    const saved = (history.data?.data ?? []) as AnnualReportRow[];
    const selected = saved.find((r) => r.id === Number(historyId)) ?? saved[0];

    /* ── actions ── */

    function saveOnDownload(result: PdfResult | null, cover: SippReportData | null): PdfResult | null {
        if (!result || isDean) return result;

        const doc = result.doc as any;
        const original = doc.save.bind(doc);
        doc.save = (...args: unknown[]) => {
            const out = original(...args);
            saveAnnualReport(token, { sipp: cover, hte_rows: hteRows })
                .then(() => {
                    if (cover) clearSippText();
                })
                .catch(() => toast.error("The PDF was downloaded, but it could not be saved to history."));
            return out;
        };
        return result;
    }

    /** School logo (default) and the department logo the dean set for this department */
    async function loadLogos() {
        const [school, department] = await Promise.all([
            loadPdfLogo(OCCLOGO),
            departmentLogoUrl && departmentLogoUrl !== OCCLOGO
                ? loadPdfLogo(departmentLogoUrl)
                : Promise.resolve(null),
        ]);
        return { school, department };
    }

    async function printCurrent() {
        if (isDean) return;
        if (includeCover && !sippHasContent(report)) {
            toast.error("Fill in the SIPP annual report first, or untick the front page option.");
            return;
        }

        const cover = includeCover ? report : null;
        const logos = await loadLogos();
        const result = buildHtePDF(hteRows, { academicYear: schoolYear, semester }, undefined, cover, logos);
        show(saveOnDownload(result, cover));
    }

    async function printSaved(r: AnnualReportRow) {
        try {
            const str = (v: unknown) => (typeof v === "string" ? v : "");
            const raw: any = typeof r.sipp === "string" ? JSON.parse(r.sipp) : r.sipp;

            const sippData: SippReportData | null = raw
                ? {
                    ...emptySippReport(),
                    ...raw,
                    academicYear: str(r.school_year) || str(raw.academicYear),
                    semester: str(r.semester) || str(raw.semester),
                    degreeProgram: str(raw.degreeProgram) || programFromSystem || "",
                    issues: str(raw.issues),
                    solutions: str(raw.solutions),
                    recommendations: str(raw.recommendations),
                    preparedBy: Array.isArray(raw.preparedBy)
                        ? raw.preparedBy.map((p: any) => ({ name: str(p?.name), title: str(p?.title) }))
                        : [],
                    certifiedBy: {
                        name: str(raw.certifiedBy?.name),
                        title: str(raw.certifiedBy?.title),
                    },
                }
                : null;

            const cover = sippData && sippHasContent(sippData) ? sippData : null;

            const parsedRows: any = typeof r.hte_rows === "string" ? JSON.parse(r.hte_rows) : r.hte_rows;
            const rows = (Array.isArray(parsedRows) ? parsedRows : []).map(
                (x: any) =>
                    ({
                        ...x,
                        company: str(x.company),
                        student_name: str(x.student_name),
                        gender: str(x.gender),
                    }) as HteRow
            );

            const logos = await loadLogos();
            const result = buildHtePDF(
                rows,
                { academicYear: str(r.school_year), semester: str(r.semester) },
                undefined,
                cover,
                logos
            );

            if (result) show(result);
        } catch (err) {
            console.error("Could not build the saved report PDF", err);
            toast.error("This saved report could not be turned into a PDF.");
        }
    }

    /* ── render ── */

    return (
        <section className="space-y-6">
            <header>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-accent)]">
                    <FileSpreadsheet size={14} />
                    <span>{user?.role?.label ?? "User"} Portal</span>
                    {options?.scope && (
                        <span className="rounded-full bg-[var(--color-accent)]/10 px-2.5 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-[var(--color-accent)]">
                            {options.scope}
                        </span>
                    )}
                </div>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--color-ink)]">Annual Reports</h1>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                    {isDean
                        ? "View and export saved annual reports for your department."
                        : "Fill in the SIPP annual report, then print it together with the HTE list."}
                </p>
            </header>

            <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]">
                {/* Top bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] bg-slate-50/50 px-4 py-4 sm:px-6">
                    {effectiveMode === "current" ? (
                        <Stepper step={step} />
                    ) : (
                        <h2 className="text-sm font-semibold text-[var(--color-ink)]">Saved annual reports</h2>
                    )}
                    <ModeToggle mode={effectiveMode} onChange={setMode} readOnly={isDean} />
                </div>

                {/* ── This year · step 1: SIPP ── */}
                {effectiveMode === "current" && step === 1 && (
                    <>
                        <div className="space-y-6 p-4 sm:p-6">
                            <div className="flex flex-wrap items-center gap-2">
                                <Fact label="School year" value={schoolYear} />
                                <Fact label="Semester" value={semester} />
                                {programFromSystem ? (
                                    <Fact label="Program" value={programFromSystem} />
                                ) : (
                                    <input
                                        type="text"
                                        value={sipp.degreeProgram}
                                        onChange={(e) => setSipp((p) => ({ ...p, degreeProgram: e.target.value }))}
                                        placeholder="Degree program, e.g. Bachelor of Science in Information Technology"
                                        aria-label="Degree program"
                                        className={`${fieldClass} min-w-[260px] flex-1`}
                                    />
                                )}
                            </div>

                            <div>
                                <h2 className="text-base font-semibold text-[var(--color-ink)]">SIPP annual report</h2>
                                <p className="text-xs text-[var(--color-muted)]">
                                    Annual report in the implementation of the Student Internship Program in the Philippines
                                </p>
                            </div>

                            <SippColumns data={report} onChange={setText} />
                            <Signatories data={report} />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-line)] px-4 py-3 sm:px-6">
                            <button
                                type="button"
                                onClick={() => {
                                    if (window.confirm("Clear the issues, solutions and recommendations?")) clearSippText();
                                }}
                                disabled={!sipp.issues && !sipp.solutions && !sipp.recommendations}
                                className={outlineBtn}
                            >
                                <Trash2 size={13} />
                                Clear text
                            </button>
                            <button type="button" onClick={() => setStep(2)} className={solidBtn}>
                                Next: HTE list
                                <ArrowRight size={13} />
                            </button>
                        </div>
                    </>
                )}

                {/* ── This year · step 2: HTE list + print ── */}
                {effectiveMode === "current" && step === 2 && (
                    <>
                        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--color-line)] px-4 py-3 sm:px-6">
                            <Fact label="School year" value={schoolYear} />
                            <Fact label="Semester" value={semester} />
                            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-ink)]">
                                <input
                                    type="checkbox"
                                    checked={includeCover}
                                    onChange={(e) => setIncludeCover(e.target.checked)}
                                />
                                Include SIPP front page
                            </label>
                            <span className="ml-auto flex items-center gap-2 text-xs text-[var(--color-muted)]">
                                HTE & intern list
                                <span className="rounded-full bg-slate-200/70 px-2 py-0.5 font-semibold text-slate-700">
                                    {hteRows.length}
                                </span>
                            </span>
                        </div>

                        <HteTable
                            rows={hteRows}
                            isLoading={hte.isLoading}
                            isError={hte.isError}
                            onRetry={() => hte.refetch()}
                        />

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-line)] px-4 py-3 sm:px-6">
                            <button type="button" onClick={() => setStep(1)} className={outlineBtn}>
                                <ArrowLeft size={13} />
                                Back to SIPP
                            </button>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setCsvPreview(hteTable(hteRows, `${schoolYear} · ${semester}`))}
                                    disabled={hteRows.length === 0}
                                    className={outlineBtn}
                                >
                                    <FileSpreadsheet size={13} />
                                    CSV
                                </button>
                                <button
                                    type="button"
                                    onClick={printCurrent}
                                    disabled={hteRows.length === 0}
                                    className={solidBtn}
                                >
                                    <FileText size={13} />
                                    Print PDF
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {/* ── History ── */}
                {effectiveMode === "history" &&
                    (history.isLoading ? (
                        <div className="flex items-center justify-center gap-2 p-12 text-xs text-[var(--color-muted)]">
                            <Loader2 size={16} className="animate-spin text-[var(--color-accent)]" />
                            Loading saved reports...
                        </div>
                    ) : history.isError ? (
                        <div className="p-12 text-center">
                            <AlertCircle size={28} className="mx-auto mb-2 text-rose-500" />
                            <p className="text-xs font-medium text-slate-700">Saved reports could not be loaded.</p>
                            <button
                                type="button"
                                onClick={() => history.refetch()}
                                className="mt-2 text-xs font-medium text-[var(--color-accent)] underline"
                            >
                                Try again
                            </button>
                        </div>
                    ) : !selected ? (
                        <div className="p-12 text-center">
                            <HistoryIcon size={32} className="mx-auto mb-2 text-slate-300" />
                            <p className="text-sm font-semibold text-[var(--color-ink)]">No saved annual reports yet</p>
                            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                                A report is saved here when you download its PDF from the HTE step.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center gap-3 border-b border-[var(--color-line)] px-4 py-3 sm:px-6">
                                <select
                                    value={selected.id}
                                    onChange={(e) => setHistoryId(Number(e.target.value))}
                                    className={selectClass}
                                    aria-label="School year"
                                >
                                    {saved.map((r) => (
                                        <option key={r.id} value={r.id}>
                                            {r.school_year ?? "Unknown year"}
                                            {r.semester ? ` · ${r.semester}` : ""}
                                            {r.is_active ? " (current)" : ""}
                                        </option>
                                    ))}
                                </select>
                                <span className="text-xs text-[var(--color-muted)]">
                                    Saved {fmtDate(selected.saved_at)}
                                </span>
                                <div className="ml-auto flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setCsvPreview(historyTable(saved))}
                                        disabled={!saved.some((r) => r.hte_rows.length > 0)}
                                        title="Export every saved school year in one file"
                                        className={outlineBtn}
                                    >
                                        <FileSpreadsheet size={13} />
                                        All years CSV
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setCsvPreview(
                                                hteTable(
                                                    selected.hte_rows,
                                                    `${selected.school_year ?? ""}${selected.semester ? ` · ${selected.semester}` : ""}`
                                                )
                                            )
                                        }
                                        disabled={selected.hte_rows.length === 0}
                                        title="Export only the selected report"
                                        className={outlineBtn}
                                    >
                                        <FileSpreadsheet size={13} />
                                        CSV
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => printSaved(selected)}
                                        title="Export only the selected report"
                                        className={solidBtn}
                                    >
                                        <FileText size={13} />
                                        PDF
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-6 p-4 sm:p-6">
                                {selected.sipp && sippHasContent(selected.sipp) ? (
                                    <>
                                        <h2 className="text-base font-semibold text-[var(--color-ink)]">SIPP annual report</h2>
                                        <SippColumns data={selected.sipp} />
                                        <Signatories data={selected.sipp} />
                                    </>
                                ) : (
                                    <p className="rounded-xl border border-[var(--color-line)] bg-slate-50 px-3 py-2 text-xs text-[var(--color-muted)]">
                                        This report was saved without the SIPP front page.
                                    </p>
                                )}
                            </div>

                            <div className="border-t border-[var(--color-line)]">
                                <div className="flex items-center gap-2 px-4 py-3 sm:px-6">
                                    <h2 className="text-base font-semibold text-[var(--color-ink)]">HTE & intern list</h2>
                                    <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-xs font-semibold text-slate-700">
                                        {selected.hte_rows.length}
                                    </span>
                                </div>
                                {selected.hte_rows.length > 0 ? (
                                    <DataTable cols={hteCols} rows={selected.hte_rows} />
                                ) : (
                                    <p className="px-6 pb-6 text-xs text-[var(--color-muted)]">No interns were listed.</p>
                                )}
                            </div>
                        </>
                    ))}
            </div>

            {modal}
            <CsvPreviewModal table={csvPreview} onClose={() => setCsvPreview(null)} />
        </section>
    );
}