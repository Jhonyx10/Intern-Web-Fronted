import { useState, useMemo, useEffect } from "react";
import {
    Clock,
    Calendar,
    CalendarDays,
    CalendarX,
    Search,
    CheckCircle2,
    AlertCircle,
    Eye,
    Users,
    Timer,
    X,
    ChevronRight,
    Upload,
    Coffee,
    Hourglass,
    ListChecks,
    FileUp,
} from "lucide-react";
import {
    useAttendanceMonitoring,
    useAbsenceMonitoring,
    useUnreadAbsenceNotifications,
    useMarkNotificationRead,
    type AttendanceRecord,
} from "@/lib/queries/attendance";
import { TimeLogDetails } from "@/components/modal/attendance/TimeLogDetails";
import { AbsenceViewModal } from "@/components/modal/attendance/AbsenceViewModal";
import ImportAttendanceModal from "@/components/modal/imports/ImportAttendanceModal";
import { SessionBadge } from "@/components/SessionBadge";
import { useAuth } from "@/lib/auth";
import { useCurrentSchoolYear } from "@/lib/queries/school-year";
import type { AbsenceRecord } from "@/lib/queries/attendance";

/* ─────────────────────────── helpers ─────────────────────────── */

function fmtTime(isoOrTime: string | null) {
    if (!isoOrTime) return "—";
    if (isoOrTime.includes("T")) {
        return new Date(isoOrTime).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
        });
    }
    const [h, m] = isoOrTime.split(":");
    if (h !== undefined && m !== undefined) {
        const hour = parseInt(h, 10);
        const ampm = hour >= 12 ? "PM" : "AM";
        const formattedHour = hour % 12 || 12;
        return `${formattedHour}:${m} ${ampm}`;
    }
    return isoOrTime;
}

/** Shorter time for the history modal: "1:38 PM" instead of "01:38 PM". */
function fmtTimeShort(iso: string | null) {
    if (!iso) return "—";
    if (!iso.includes("T")) return fmtTime(iso);
    return new Date(iso).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
    });
}

function fmtDate(iso: string | null) {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

function fmtDuration(minutes: number | null) {
    if (minutes == null) return "—";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtWeekday(iso: string | null) {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString([], { weekday: "long" });
}

function minutesBetween(start: string | null, end: string | null) {
    if (!start || !end) return null;
    const diff = new Date(end).getTime() - new Date(start).getTime();
    if (Number.isNaN(diff)) return null;
    return Math.max(0, Math.round(diff / 60000));
}

function initials(name: string) {
    const parts = name.trim().split(/\s+/);
    return ((parts[0]?.[0] ?? "") + (parts[parts.length - 1]?.[0] ?? "")).toUpperCase();
}

// "By Student" ignores the Today / Week / Month filter and covers all recorded attendance.
const ALL_TIME_FROM = "2000-01-01";

/** Used in empty-state titles: "No attendance logged today". */
const RANGE_PHRASE: Record<"today" | "week" | "month" | "custom", string> = {
    today: "today",
    week: "this week",
    month: "this month",
    custom: "in this date range",
};

/* ─────────── date helpers for modal range filtering ─────────── */

type ModalTab = "today" | "week" | "month" | "last_month" | "custom";

function startOfDay(d: Date) {
    const c = new Date(d);
    c.setHours(0, 0, 0, 0);
    return c;
}

function endOfDay(d: Date) {
    const c = new Date(d);
    c.setHours(23, 59, 59, 999);
    return c;
}

function startOfWeek(d: Date) {
    const c = startOfDay(d);
    c.setDate(c.getDate() - c.getDay()); // Sunday
    return c;
}

function startOfMonth(d: Date) {
    const c = startOfDay(d);
    c.setDate(1);
    return c;
}

/** Local YYYY-MM-DD (avoids the UTC shift you get from toISOString). */
function toISODate(d: Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

/** Parse a YYYY-MM-DD input value as a local date. */
function parseISODate(s: string): Date | null {
    if (!s) return null;
    const [y, m, d] = s.split("-").map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
}

/** "YYYY-MM-DD" absence date → "Nov 17, 2026" without a timezone shift. */
function fmtAbsenceDate(s: string | null) {
    const d = s ? parseISODate(s.slice(0, 10)) : null;
    if (!d) return "—";
    return d.toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

function getBounds(
    tab: ModalTab,
    customFrom: string,
    customTo: string
): { from: Date | null; to: Date | null } {
    const now = new Date();
    switch (tab) {
        case "today":
            return { from: startOfDay(now), to: endOfDay(now) };
        case "week":
            return { from: startOfWeek(now), to: endOfDay(now) };
        case "month":
            return { from: startOfMonth(now), to: endOfDay(now) };
        case "last_month": {
            const from = startOfMonth(now);
            from.setMonth(from.getMonth() - 1);
            const to = new Date(now.getFullYear(), now.getMonth(), 0); // last day of prev month
            return { from, to: endOfDay(to) };
        }
        case "custom": {
            const f = parseISODate(customFrom);
            const t = parseISODate(customTo);
            return { from: f ? startOfDay(f) : null, to: t ? endOfDay(t) : null };
        }
    }
}

const TAB_LABELS: Record<ModalTab, string> = {
    today: "Today",
    week: "This Week",
    month: "This Month",
    last_month: "Last Month",
    custom: "Custom",
};

/* ───────────────── StudentAttendanceModal ───────────────── */

type StudentSummary = {
    student_id: number;
    student_name: string;
    student_number: string;
    course_code: string;
    section_code: string;
    sessions: number;
    days: number;
    days_set: Set<string>;
    total_minutes: number;
    last_seen: string | null;
};

interface StudentAttendanceModalProps {
    student: StudentSummary;
    /** Tab the modal opens on. Defaults to "month". */
    initialTab?: ModalTab;
    /** True while a record opened from this modal is on top — Esc then belongs to that modal. */
    paused?: boolean;
    onClose: () => void;
    onViewRecord: (id: number) => void;
}

function StudentAttendanceModal({
    student,
    initialTab = "month",
    paused = false,
    onClose,
    onViewRecord,
}: StudentAttendanceModalProps) {
    const { token } = useAuth();
    const [tab, setTab] = useState<ModalTab>(initialTab);

    // Custom range defaults: first of this month → today
    const [customFrom, setCustomFrom] = useState(() => toISODate(startOfMonth(new Date())));
    const [customTo, setCustomTo] = useState(() => toISODate(new Date()));

    const { from, to } = useMemo(
        () => getBounds(tab, customFrom, customTo),
        [tab, customFrom, customTo]
    );

    const invalidRange = tab === "custom" && from && to && from > to;

    // Esc closes the history modal (unless a record is open on top of it)
    useEffect(() => {
        if (paused) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [paused, onClose]);

    // The modal fetches its own data, so it is no longer limited by the
    // parent page's range (e.g. parent on "Today" can still show last month).
    const { data: fetched, isLoading, isError, refetch } = useAttendanceMonitoring(
        {
            range: "custom",
            search: student.student_number,
            date_from: from ? toISODate(from) : undefined,
            date_to: to ? toISODate(to) : undefined,
        },
        token
    );

    const filtered = useMemo(() => {
        if (invalidRange) return [];
        return (fetched ?? [])
            .filter((l) => l.student_id === student.student_id)
            .filter((l) => {
                const ref = l.time_in ?? l.time_out;
                if (!ref) return false;
                const t = new Date(ref);
                if (from && t < from) return false;
                if (to && t > to) return false;
                return true;
            })
            .sort((a, b) => {
                const ta = new Date(a.time_in ?? a.time_out ?? 0).getTime();
                const tb = new Date(b.time_in ?? b.time_out ?? 0).getTime();
                return tb - ta; // newest first
            });
    }, [fetched, student.student_id, from, to, invalidRange]);

    // Stats reflect the selected range, not the parent page's range
    const stats = useMemo(() => {
        const days = new Set<string>();
        let minutes = 0;
        for (const l of filtered) {
            if (l.time_in) days.add(toISODate(new Date(l.time_in)));
            minutes += l.duration_minutes ?? 0;
        }
        return {
            sessions: filtered.length,
            days: days.size,
            minutes,
            avg: days.size ? Math.round(minutes / days.size) : null,
        };
    }, [filtered]);

    const rangeSubtitle =
        tab === "custom"
            ? from && to
                ? `${fmtDate(from.toISOString())} – ${fmtDate(to.toISOString())}`
                : "the selected dates"
            : TAB_LABELS[tab].toLowerCase();

    const statItems = [
        { label: "Sessions", value: stats.sessions, icon: <ListChecks size={15} />, wrap: "bg-indigo-50 text-indigo-600" },
        { label: "Days present", value: stats.days, icon: <CalendarDays size={15} />, wrap: "bg-sky-50 text-sky-600" },
        { label: "Total hours", value: fmtDuration(stats.minutes), icon: <Clock size={15} />, wrap: "bg-emerald-50 text-emerald-600" },
        { label: "Avg per day", value: fmtDuration(stats.avg), icon: <Hourglass size={15} />, wrap: "bg-amber-50 text-amber-600" },
    ];

    return (
        /* Backdrop — z-40 so a record opened from here (TimeLogDetails, z-50) sits on top */
        <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            {/* Panel */}
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`Attendance history for ${student.student_name}`}
                className="relative flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-2xl"
            >
                {/* Header */}
                <div className="flex items-center gap-3 border-b border-[var(--color-line)] px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-sm font-bold text-white">
                        {initials(student.student_name)}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--color-accent)]">
                            Attendance history
                        </p>
                        <h2 className="truncate text-lg font-bold leading-tight text-[var(--color-ink)]">
                            {student.student_name}
                        </h2>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
                            <span className="font-mono">{student.student_number}</span>
                            <span className="text-slate-300">·</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                {student.course_code}
                            </span>
                            <span>{student.section_code}</span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                        <X size={17} />
                    </button>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 gap-3 border-b border-[var(--color-line)] bg-slate-50/60 px-4 py-3.5 sm:px-6 sm:py-4 md:grid-cols-4">
                    {statItems.map((s) => (
                        <div
                            key={s.label}
                            className="flex items-center gap-3 rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2.5"
                        >
                            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${s.wrap}`}>
                                {s.icon}
                            </span>
                            <div className="min-w-0">
                                <p className="text-base font-bold leading-tight tabular-nums text-[var(--color-ink)]">
                                    {isLoading ? <span className="inline-block h-4 w-8 animate-pulse rounded bg-slate-200" /> : s.value}
                                </p>
                                <p className="text-[11px] text-[var(--color-muted)]">{s.label}</p>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Range controls */}
                <div className="flex flex-wrap items-center gap-3 border-b border-[var(--color-line)] px-4 py-3 sm:px-6">
                    <div className="inline-flex flex-wrap rounded-lg border border-[var(--color-line)] bg-slate-50 p-0.5">
                        {(Object.keys(TAB_LABELS) as ModalTab[]).map((t) => (
                            <button
                                key={t}
                                type="button"
                                onClick={() => setTab(t)}
                                aria-pressed={tab === t}
                                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${tab === t
                                    ? "bg-white text-[var(--color-ink)] shadow-sm ring-1 ring-[var(--color-line)]"
                                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                                    }`}
                            >
                                {TAB_LABELS[t]}
                            </button>
                        ))}
                    </div>

                    {tab === "custom" && (
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 sm:py-1">
                                <Calendar size={13} className="shrink-0 text-[var(--color-muted)]" />
                                <input
                                    type="date"
                                    value={customFrom}
                                    max={customTo || undefined}
                                    onChange={(e) => setCustomFrom(e.target.value)}
                                    aria-label="From"
                                    className="bg-transparent text-xs text-[var(--color-ink)] outline-none"
                                />
                                <span className="text-slate-400">→</span>
                                <input
                                    type="date"
                                    value={customTo}
                                    min={customFrom || undefined}
                                    onChange={(e) => setCustomTo(e.target.value)}
                                    aria-label="To"
                                    className="bg-transparent text-xs text-[var(--color-ink)] outline-none"
                                />
                            </div>
                            {invalidRange && (
                                <span className="text-[11px] font-medium text-rose-600">
                                    Start date must be on or before the end date.
                                </span>
                            )}
                        </div>
                    )}

                    <span className="ml-auto text-xs font-medium text-[var(--color-muted)]">
                        {filtered.length} record{filtered.length !== 1 ? "s" : ""}
                    </span>
                </div>

                {/* Table */}
                <div className="min-h-0 flex-1 overflow-auto">
                    {isLoading ? (
                        <div className="divide-y divide-[var(--color-line)]">
                            {[0, 1, 2, 3].map((i) => (
                                <div key={i} className="flex items-center gap-6 px-6 py-4">
                                    <div className="h-8 w-28 animate-pulse rounded bg-slate-100" />
                                    <div className="h-8 w-24 animate-pulse rounded bg-slate-100" />
                                    <div className="h-4 flex-1 animate-pulse rounded bg-slate-100" />
                                    <div className="h-4 w-16 animate-pulse rounded bg-slate-100" />
                                </div>
                            ))}
                        </div>
                    ) : isError ? (
                        <div className="p-12 text-center">
                            <AlertCircle size={28} className="mx-auto mb-2 text-rose-500" />
                            <p className="text-xs font-medium text-slate-700">Failed to load attendance logs.</p>
                            <button
                                type="button"
                                onClick={() => refetch()}
                                className="mt-2 text-xs font-medium text-[var(--color-accent)] underline"
                            >
                                Try again
                            </button>
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
                                <Clock size={22} className="text-slate-400" />
                            </div>
                            <p className="text-sm font-semibold text-[var(--color-ink)]">
                                No attendance for {rangeSubtitle}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                                Try a broader range.
                            </p>
                            {tab !== "month" && tab !== "last_month" && (
                                <button
                                    type="button"
                                    onClick={() => setTab("month")}
                                    className="mt-3 rounded-lg border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] transition hover:bg-slate-50"
                                >
                                    Show this month
                                </button>
                            )}
                        </div>
                    ) : (
                        <table className="w-full min-w-[720px] text-left text-xs">
                            <thead className="sticky top-0 z-[1] border-b border-[var(--color-line)] bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                <tr>
                                    <th className="px-6 py-2.5">Date</th>
                                    <th className="px-4 py-2.5">Time in</th>
                                    <th className="px-4 py-2.5">Break</th>
                                    <th className="px-4 py-2.5">Time out</th>
                                    <th className="px-4 py-2.5 text-right">Duration</th>
                                    <th className="w-px px-6 py-2.5"><span className="sr-only">Action</span></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--color-line)] text-[var(--color-ink)]">
                                {filtered.map((log) => {
                                    const breakMins = minutesBetween(log.break_out, log.break_in);
                                    return (
                                        <tr
                                            key={log.id}
                                            onClick={() => onViewRecord(log.id)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    onViewRecord(log.id);
                                                }
                                            }}
                                            tabIndex={0}
                                            className="group cursor-pointer transition hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                                        >
                                            <td className="whitespace-nowrap px-6 py-3">
                                                <p className="font-semibold">{fmtDate(log.time_in)}</p>
                                                <p className="text-[11px] text-[var(--color-muted)]">{fmtWeekday(log.time_in)}</p>
                                            </td>
                                            <td className="whitespace-nowrap px-4 py-3">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-medium tabular-nums">{fmtTimeShort(log.time_in)}</span>
                                                    <SessionBadge value={log.session_period} />
                                                </div>
                                            </td>
                                            <td className="whitespace-nowrap px-4 py-3">
                                                {log.break_out ? (
                                                    <div>
                                                        <p className="tabular-nums">
                                                            {fmtTimeShort(log.break_out)} – {log.break_in ? fmtTimeShort(log.break_in) : "…"}
                                                        </p>
                                                        {breakMins !== null && (
                                                            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
                                                                <Coffee size={10} /> {fmtDuration(breakMins)}
                                                            </p>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-400">No break</span>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap px-4 py-3">
                                                {log.time_out ? (
                                                    <span className="font-medium tabular-nums">{fmtTimeShort(log.time_out)}</span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                                                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
                                                        In progress
                                                    </span>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap px-4 py-3 text-right">
                                                <span className={`font-semibold tabular-nums ${log.time_out ? "text-emerald-700" : "text-[var(--color-muted)]"}`}>
                                                    {fmtDuration(log.duration_minutes)}
                                                </span>
                                            </td>
                                            <td className="whitespace-nowrap px-6 py-3 text-right">
                                                <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white pl-2.5 pr-2 text-[11px] font-semibold text-[var(--color-ink)] shadow-2xs transition group-hover:border-[var(--color-accent)] group-hover:bg-[var(--color-accent)] group-hover:text-white">
                                                    View
                                                    <ChevronRight size={13} className="transition group-hover:translate-x-0.5" />
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
}

/* ─────────────────────────── Main Page ─────────────────────────── */

type ViewMode = "logs" | "summary" | "absences";

const VIEW_OPTIONS: { key: ViewMode; label: string }[] = [
    { key: "logs", label: "Logs" },
    { key: "summary", label: "By Student" },
    { key: "absences", label: "Absences" },
];

export default function AttendancePage() {
    const { token, user } = useAuth();
    const { data: currentSchoolYear } = useCurrentSchoolYear();
    const [range, setRange] = useState<"today" | "week" | "month" | "custom">("today");
    const [search, setSearch] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [selectedTimeLogId, setSelectedTimeLogId] = useState<number | null>(null);
    const [viewMode, setViewMode] = useState<ViewMode>("logs");
    const [selectedSummaryStudent, setSelectedSummaryStudent] = useState<StudentSummary | null>(null);
    const [selectedAbsence, setSelectedAbsence] = useState<AbsenceRecord | null>(null);
    const [isImportOpen, setIsImportOpen] = useState(false);

    const isCustomRange = range === "custom";
    const isAbsenceView = viewMode === "absences";

    const isCoordinator = (user?.role?.name ?? "").toLowerCase() === "coordinator";

    // Only coordinators import attendance, and only from the Logs tab
    const canImport = isCoordinator && viewMode === "logs";

    // Week / Month in the Logs view: show one row per student instead of one per log.
    const groupByStudent = viewMode === "logs" && (range === "week" || range === "month");
    // Both "By Student" and the grouped Logs view use the per-student table.
    const showStudentTable = viewMode === "summary" || groupByStudent;

    // "By Student" ignores the Today / Week / Month filter and fetches all
    // recorded attendance; "Logs" keeps using the selected range.
    const { data: logs, isLoading, isError, refetch } = useAttendanceMonitoring(
        viewMode === "summary"
            ? {
                range: "custom",
                search: search.trim() || undefined,
                date_from: ALL_TIME_FROM,
                date_to: toISODate(new Date()),
            }
            : {
                range,
                search: search.trim() || undefined,
                date_from: isCustomRange ? dateFrom || undefined : undefined,
                date_to: isCustomRange ? dateTo || undefined : undefined,
            },
        token,
        { enabled: !isAbsenceView }
    );

    // Absences use the same Today / Week / Month / Custom range as Logs.
    const {
        data: absences,
        isLoading: absencesLoading,
        isError: absencesError,
        refetch: refetchAbsences,
    } = useAbsenceMonitoring(
        {
            range,
            search: search.trim() || undefined,
            date_from: isCustomRange ? dateFrom || undefined : undefined,
            date_to: isCustomRange ? dateTo || undefined : undefined,
        },
        token,
        { enabled: isAbsenceView }
    );

    // Unread "absence filed" notifications, across all date ranges (drives the red badge)
    const { data: unreadAbsenceNotifs = [] } = useUnreadAbsenceNotifications(token);
    const markNotificationRead = useMarkNotificationRead(token);
    const unreadAbsences = unreadAbsenceNotifs.length;

    // absence id -> notification id, so opening a row can mark its notification read
    const unreadByAbsenceId = useMemo(
        () =>
            new Map<number, string>(
                unreadAbsenceNotifs.map((n) => [Number(n.data.absence_id), n.id])
            ),
        [unreadAbsenceNotifs]
    );

    const totalLogs = logs?.length ?? 0;
    const completedLogs = logs?.filter((l) => l.time_out !== null).length ?? 0;
    const inProgressLogs = logs?.filter((l) => l.time_in !== null && l.time_out === null).length ?? 0;

    const totalAbsences = absences?.length ?? 0;
    const filedAbsences = absences?.filter((a) => a.status === "justified").length ?? 0;
    const awaitingAbsences = absences?.filter((a) => a.status !== "justified").length ?? 0;

    const userRoleLabel = user?.role?.label ?? "User";

    // The table area follows whichever view is active
    const activeLoading = isAbsenceView ? absencesLoading : isLoading;
    const activeError = isAbsenceView ? absencesError : isError;
    const activeRefetch = isAbsenceView ? refetchAbsences : refetch;
    const activeEmpty = isAbsenceView
        ? !absences || absences.length === 0
        : !logs || logs.length === 0;

    // Per-student summary — one row per student, most recent session highlighted
    const studentSummary = useMemo<StudentSummary[]>(() => {
        const map = new Map<number, StudentSummary>();
        for (const l of logs ?? []) {
            const existing = map.get(l.student_id);
            const dateStr = l.time_in ? l.time_in.slice(0, 10) : null;
            if (existing) {
                existing.sessions += 1;
                existing.total_minutes += l.duration_minutes ?? 0;
                if (dateStr && !existing.days_set.has(dateStr)) {
                    existing.days_set.add(dateStr);
                    existing.days += 1;
                }
                if (l.time_in && (!existing.last_seen || l.time_in > existing.last_seen)) {
                    existing.last_seen = l.time_in;
                }
            } else {
                const entry: StudentSummary = {
                    student_id: l.student_id,
                    student_name: l.student_name,
                    student_number: l.student_number,
                    course_code: l.course_code,
                    section_code: l.section_code,
                    sessions: 1,
                    days: dateStr ? 1 : 0,
                    days_set: new Set(dateStr ? [dateStr] : []),
                    total_minutes: l.duration_minutes ?? 0,
                    last_seen: l.time_in ?? null,
                };
                map.set(l.student_id, entry);
            }
        }
        return Array.from(map.values()).sort((a, b) =>
            a.student_name.localeCompare(b.student_name)
        );
    }, [logs]);

    // Most recent log per student (for the summary row's "last session" preview)
    const latestLogByStudent = useMemo(() => {
        const m = new Map<number, AttendanceRecord>();
        for (const l of logs ?? []) {
            const existing = m.get(l.student_id);
            if (!existing || (l.time_in && (!existing.time_in || l.time_in > existing.time_in))) {
                m.set(l.student_id, l);
            }
        }
        return m;
    }, [logs]);

    // Summary cards change with the view
    const statCards = isAbsenceView
        ? [
            {
                label: "Total Absences",
                value: totalAbsences,
                valueClass: "text-[var(--color-ink)]",
                iconWrap: "bg-indigo-50 text-indigo-600",
                icon: <CalendarX size={20} />,
            },
            {
                label: "Awaiting Justification",
                value: awaitingAbsences,
                valueClass: "text-amber-700",
                iconWrap: "bg-amber-50 text-amber-600",
                icon: <Timer size={20} />,
            },
            {
                label: "Filed",
                value: filedAbsences,
                valueClass: "text-emerald-700",
                iconWrap: "bg-emerald-50 text-emerald-600",
                icon: <CheckCircle2 size={20} />,
            },
        ]
        : [
            {
                label: "Total Logs",
                value: totalLogs,
                valueClass: "text-[var(--color-ink)]",
                iconWrap: "bg-indigo-50 text-indigo-600",
                icon: <Users size={20} />,
            },
            {
                label: "In Progress",
                value: inProgressLogs,
                valueClass: "text-amber-700",
                iconWrap: "bg-amber-50 text-amber-600",
                icon: <Timer size={20} />,
            },
            {
                label: "Completed",
                value: completedLogs,
                valueClass: "text-emerald-700",
                iconWrap: "bg-emerald-50 text-emerald-600",
                icon: <CheckCircle2 size={20} />,
            },
        ];

    const tableTitle = isAbsenceView
        ? "Absence Requests"
        : viewMode === "summary"
            ? "Students — By Student"
            : groupByStudent
                ? `Students — ${range === "week" ? "This Week" : "This Month"}`
                : "Attendance Time Logs";

    const tableCount = isAbsenceView
        ? totalAbsences
        : showStudentTable
            ? studentSummary.length
            : totalLogs;

    return (
        <section className="space-y-6">
            {/* Top Banner */}
            <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-accent)]">
                            <Clock size={14} />
                            <span>{userRoleLabel} Portal</span>
                        </div>
                        {currentSchoolYear && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 shadow-2xs">
                                <CalendarDays size={12} className="text-amber-600" />
                                S.Y. {currentSchoolYear.name}
                                {currentSchoolYear.semester && (
                                    <span className="font-normal text-amber-700">· {currentSchoolYear.semester}</span>
                                )}
                            </span>
                        )}
                    </div>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--color-ink)]">
                        Interns Attendance Monitoring
                    </h1>
                    <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                        Track daily, weekly, and monthly attendance time logs, verification records, and absences.
                    </p>
                </div>

                {/* View Mode Toggle (top of page) */}
                <div className="flex max-w-full flex-wrap items-center self-start rounded-xl border border-[var(--color-line)] bg-white p-1 shadow-sm md:self-auto">
                    {VIEW_OPTIONS.map((o) => (
                        <button
                            key={o.key}
                            type="button"
                            onClick={() => setViewMode(o.key)}
                            aria-pressed={viewMode === o.key}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${viewMode === o.key
                                ? "bg-slate-700 text-white shadow-xs"
                                : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                                }`}
                        >
                            {o.label}
                            {o.key === "absences" && unreadAbsences > 0 && (
                                <span
                                    aria-label={`${unreadAbsences} new absence request${unreadAbsences !== 1 ? "s" : ""}`}
                                    className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1.5 py-px text-[10px] font-bold leading-4 text-white"
                                >
                                    {unreadAbsences > 99 ? "99+" : unreadAbsences}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            </header>

                    {/* Summary Stat Cards */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        {statCards.map((c) => (
                            <div
                                key={c.label}
                                className="flex items-center gap-4 rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-[var(--shadow-soft)]"
                            >
                                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${c.iconWrap}`}>
                                    {c.icon}
                                </div>
                                <div>
                                    <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                                        {c.label}
                                    </p>
                                    <p className={`text-xl font-bold ${c.valueClass}`}>{c.value}</p>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Table Container */}
                    <div className="rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)] overflow-hidden">
                        {/* Toolbar — row 1: title + primary action, row 2: filters + search */}
                        <div className="space-y-3 border-b border-[var(--color-line)] bg-slate-50/50 px-6 py-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-2">
                                    <h2 className="whitespace-nowrap text-base font-semibold text-[var(--color-ink)]">
                                        {tableTitle}
                                    </h2>
                                    <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                                        {tableCount}
                                    </span>
                                </div>

                                {/* Import attendance from the filled-in DTR CSV (coordinators, Logs tab) */}
                                {canImport && (
                                    <button
                                        type="button"
                                        onClick={() => setIsImportOpen(true)}
                                        title="Import paper DTRs from a CSV file"
                                        className="group inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl border border-[var(--color-line)] bg-white pl-1.5 pr-3.5 text-xs font-semibold text-[var(--color-ink)] shadow-sm transition hover:border-[var(--color-accent)]/40 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/30"
                                    >
                                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--color-accent)]/10 text-[var(--color-accent)] transition group-hover:bg-[var(--color-accent)] group-hover:text-white">
                                            <FileUp size={13} />
                                        </span>
                                        Import DTR (CSV)
                                    </button>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                                {/* Range filter applies to Logs and Absences, not By Student */}
                                {viewMode !== "summary" && (
                                    <div className="inline-flex max-w-full flex-wrap rounded-xl border border-[var(--color-line)] bg-slate-100/70 p-0.5">
                                        {(["today", "week", "month", "custom"] as const).map((r) => (
                                            <button
                                                key={r}
                                                type="button"
                                                onClick={() => setRange(r)}
                                                aria-pressed={range === r}
                                                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${range === r
                                                    ? "bg-white text-[var(--color-ink)] shadow-sm ring-1 ring-[var(--color-line)]"
                                                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                                                    }`}
                                            >
                                                {r === "today" ? "Today" : r === "week" ? "This Week" : r === "month" ? "This Month" : "Custom"}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {/* Custom Date Inputs if Range = Custom (Logs and Absences) */}
                                {isCustomRange && viewMode !== "summary" && (
                                    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs sm:py-0">
                                        <Calendar size={13} className="shrink-0 text-[var(--color-muted)]" />
                                        <input
                                            type="date"
                                            value={dateFrom}
                                            max={dateTo || undefined}
                                            onChange={(e) => setDateFrom(e.target.value)}
                                            className="bg-transparent text-xs text-[var(--color-ink)] outline-none"
                                            aria-label="Date From"
                                        />
                                        <span className="text-slate-400">→</span>
                                        <input
                                            type="date"
                                            value={dateTo}
                                            min={dateFrom || undefined}
                                            onChange={(e) => setDateTo(e.target.value)}
                                            className="bg-transparent text-xs text-[var(--color-ink)] outline-none"
                                            aria-label="Date To"
                                        />
                                    </div>
                                )}

                                {/* Search Input */}
                                <div className="relative w-full sm:ml-auto sm:w-64">
                                    <Search
                                        size={14}
                                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]"
                                    />
                                    <input
                                        type="text"
                                        placeholder="Search student or ID…"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        className="h-9 w-full rounded-xl border border-[var(--color-line)] bg-white pl-8 pr-8 text-xs outline-none transition focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/15"
                                    />
                                    {search && (
                                        <button
                                            type="button"
                                            onClick={() => setSearch("")}
                                            aria-label="Clear search"
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                        >
                                            <X size={13} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Table Content */}
                        {activeLoading ? (
                            <div className="p-12 text-center text-xs text-[var(--color-muted)] animate-pulse">
                                {isAbsenceView ? "Loading absence requests..." : "Loading attendance records..."}
                            </div>
                        ) : activeError ? (
                            <div className="p-12 text-center">
                                <AlertCircle size={28} className="mx-auto text-rose-500 mb-2" />
                                <p className="text-xs font-medium text-slate-700">
                                    {isAbsenceView ? "Failed to load absence requests." : "Failed to load attendance logs."}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => activeRefetch()}
                                    className="mt-2 text-xs text-[var(--color-accent)] underline font-medium"
                                >
                                    Try again
                                </button>
                            </div>
                        ) : activeEmpty ? (
                            <div className="flex flex-col items-center px-6 py-14 text-center">
                                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                                    {isAbsenceView ? <CalendarX size={26} /> : <Clock size={26} />}
                                </div>
                                <p className="text-sm font-semibold text-[var(--color-ink)]">
                                    {search.trim()
                                        ? `No matches for “${search.trim()}”`
                                        : isAbsenceView
                                            ? `No absence requests ${RANGE_PHRASE[range]}`
                                            : `No attendance logged ${RANGE_PHRASE[range]}`}
                                </p>
                                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--color-muted)]">
                                    {search.trim()
                                        ? "Check the spelling or student number, or clear the search."
                                        : isAbsenceView
                                            ? "Interns haven't filed any absences for this period."
                                            : canImport
                                                ? "If interns used paper DTRs for this period, you can import them from a CSV."
                                                : "Interns haven't punched in for this period yet."}
                                </p>

                                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                                    {search.trim() ? (
                                        <button
                                            type="button"
                                            onClick={() => setSearch("")}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-4 text-xs font-semibold text-[var(--color-ink)] shadow-sm transition hover:bg-slate-50"
                                        >
                                            <X size={13} /> Clear search
                                        </button>
                                    ) : (
                                        <>
                                            {canImport && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsImportOpen(true)}
                                                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-white shadow-sm transition hover:-translate-y-px hover:bg-[var(--color-accent-hover)] hover:shadow-md active:translate-y-0"
                                                >
                                                    <Upload size={14} /> Import from CSV
                                                </button>
                                            )}
                                            {range === "today" && (
                                                <button
                                                    type="button"
                                                    onClick={() => setRange("week")}
                                                    className="inline-flex h-9 items-center gap-1 rounded-xl border border-[var(--color-line)] bg-white px-4 text-xs font-semibold text-[var(--color-ink)] shadow-sm transition hover:bg-slate-50"
                                                >
                                                    View this week <ChevronRight size={13} />
                                                </button>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        ) : isAbsenceView ? (
                            /* ── Absences view ── */
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs text-[var(--color-muted)]">
                                    <thead className="bg-slate-50 text-[11px] uppercase font-semibold text-slate-600 border-b border-[var(--color-line)]">
                                        <tr>
                                            <th className="px-6 py-3">Student</th>
                                            <th className="px-6 py-3">Dept &amp; Section</th>
                                            <th className="px-6 py-3">Absent On</th>
                                            <th className="px-6 py-3">Reason</th>
                                            <th className="px-6 py-3">Proof</th>
                                            <th className="px-6 py-3">Status</th>
                                            <th className="px-6 py-3 text-center">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--color-line)] text-[var(--color-ink)]">
                                        {(absences ?? []).map((a) => (
                                            <tr key={a.id} className="transition hover:bg-slate-50/70">
                                                <td className="px-6 py-3.5">
                                                    <p className="font-semibold text-xs text-[var(--color-ink)]">
                                                        {a.student_name}
                                                    </p>
                                                    <p className="font-mono text-[11px] text-[var(--color-muted)]">
                                                        {a.student_number}
                                                    </p>
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                                            {a.course_code}
                                                        </span>
                                                        <span className="text-[11px] text-[var(--color-muted)]">
                                                            {a.section_code}
                                                        </span>
                                                    </div>
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap font-medium">
                                                    <span className="inline-flex items-center gap-2">
                                                        {fmtAbsenceDate(a.absence_date)}
                                                        {unreadByAbsenceId.has(a.id) && (
                                                            <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 ring-1 ring-inset ring-rose-600/20">
                                                                New
                                                            </span>
                                                        )}
                                                    </span>
                                                </td>

                                                <td className="max-w-[240px] truncate px-6 py-3.5 text-[var(--color-muted)]">
                                                    {a.reason || "—"}
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap text-[11px]">
                                                    {a.proof_url ? "Attached" : (
                                                        <span className="italic text-slate-400">None</span>
                                                    )}
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap">
                                                    <span
                                                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${a.status === "justified"
                                                            ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                                                            : "bg-amber-50 text-amber-700 ring-amber-600/20"
                                                            }`}
                                                    >
                                                        {a.status === "justified" ? "Filed" : "Awaiting"}
                                                    </span>
                                                </td>

                                                <td className="px-6 py-3.5 text-center whitespace-nowrap">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedAbsence(a);
                                                            const notificationId = unreadByAbsenceId.get(a.id);
                                                            if (notificationId) markNotificationRead.mutate(notificationId);
                                                        }}
                                                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-2xs transition hover:bg-slate-100 hover:text-[var(--color-accent)]"
                                                    >
                                                        <Eye size={13} />
                                                        View Record
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : showStudentTable ? (
                            /* ── By Student view (also used for Week / Month in Logs) ── */
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs text-[var(--color-muted)]">
                                    <thead className="bg-slate-50 text-[11px] uppercase font-semibold text-slate-600 border-b border-[var(--color-line)]">
                                        <tr>
                                            <th className="px-6 py-3">Student</th>
                                            <th className="px-6 py-3">Dept &amp; Section</th>
                                            <th className="px-6 py-3">
                                                {viewMode === "summary" ? "Days Present (All Time)" : "Days Present"}
                                            </th>
                                            <th className="px-6 py-3">Sessions</th>
                                            <th className="px-6 py-3">Total Hours</th>
                                            <th className="px-6 py-3">Last Session</th>
                                            <th className="px-6 py-3 text-center">Attendance</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--color-line)] text-[var(--color-ink)]">
                                        {studentSummary.length === 0 ? (
                                            <tr>
                                                <td colSpan={7} className="px-6 py-10 text-center text-xs text-[var(--color-muted)]">
                                                    No records found.
                                                </td>
                                            </tr>
                                        ) : studentSummary.map((s) => {
                                            const latest = latestLogByStudent.get(s.student_id);
                                            return (
                                                <tr key={s.student_id} className="transition hover:bg-slate-50/70">
                                                    <td className="px-6 py-3.5">
                                                        <p className="font-semibold text-xs text-[var(--color-ink)]">{s.student_name}</p>
                                                        <p className="font-mono text-[11px] text-[var(--color-muted)]">{s.student_number}</p>
                                                    </td>
                                                    <td className="px-6 py-3.5 whitespace-nowrap">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{s.course_code}</span>
                                                            <span className="text-[11px] text-[var(--color-muted)]">{s.section_code}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-3.5">
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                                                            {s.days} {s.days === 1 ? "day" : "days"}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-3.5 font-semibold text-[var(--color-ink)]">{s.sessions}</td>
                                                    <td className="px-6 py-3.5 font-semibold text-emerald-700">{fmtDuration(s.total_minutes)}</td>
                                                    <td className="px-6 py-3.5 whitespace-nowrap">
                                                        {latest ? (
                                                            <div>
                                                                <p className="font-medium text-[var(--color-ink)] text-[11px]">{fmtDate(latest.time_in)}</p>
                                                                <p className="text-[10px] text-[var(--color-muted)]">
                                                                    {fmtTime(latest.time_in)}
                                                                    {latest.time_out ? ` – ${fmtTime(latest.time_out)}` : (
                                                                        <span className="ml-1 text-amber-600 font-semibold">In Progress</span>
                                                                    )}
                                                                </p>
                                                            </div>
                                                        ) : "—"}
                                                    </td>
                                                    <td className="px-6 py-3.5 text-center whitespace-nowrap">
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedSummaryStudent(s)}
                                                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-accent)]/30 bg-[var(--color-accent)]/5 px-3 py-1 text-[11px] font-semibold text-[var(--color-accent)] transition hover:bg-[var(--color-accent)] hover:text-white"
                                                        >
                                                            <Eye size={12} />
                                                            View Attendance
                                                            <ChevronRight size={11} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            /* ── Logs view ── */
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs text-[var(--color-muted)]">
                                    <thead className="bg-slate-50 text-[11px] uppercase font-semibold text-slate-600 border-b border-[var(--color-line)]">
                                        <tr>
                                            <th className="px-6 py-3">Student</th>
                                            <th className="px-6 py-3">Dept &amp; Section</th>
                                            <th className="px-6 py-3">Date</th>
                                            <th className="px-6 py-3">Time In</th>
                                            <th className="px-6 py-3">Arrival</th>
                                            <th className="px-6 py-3">Break Out / In</th>
                                            <th className="px-6 py-3">Time Out</th>
                                            <th className="px-6 py-3">Duration</th>
                                            <th className="px-6 py-3 text-center">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--color-line)] text-[var(--color-ink)]">
                                        {(logs ?? []).map((record) => (
                                            <tr key={record.id} className="transition hover:bg-slate-50/70">
                                                <td className="px-6 py-3.5">
                                                    <p className="font-semibold text-xs text-[var(--color-ink)]">
                                                        {record.student_name}
                                                    </p>
                                                    <p className="font-mono text-[11px] text-[var(--color-muted)]">
                                                        {record.student_number}
                                                    </p>
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                                            {record.course_code}
                                                        </span>
                                                        <span className="text-[11px] text-[var(--color-muted)]">
                                                            {record.section_code}
                                                        </span>
                                                    </div>
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap font-medium">
                                                    {fmtDate(record.time_in)}
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap font-medium text-slate-800">
                                                    {fmtTime(record.time_in)}
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap">
                                                    <SessionBadge value={record.session_period} />
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap text-[11px]">
                                                    {record.break_out ? (
                                                        <span>
                                                            {fmtTime(record.break_out)} - {fmtTime(record.break_in)}
                                                        </span>
                                                    ) : (
                                                        <span className="italic text-slate-400">—</span>
                                                    )}
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap font-medium">
                                                    {record.time_out ? (
                                                        <span className="text-slate-800">{fmtTime(record.time_out)}</span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                                                            In Progress
                                                        </span>
                                                    )}
                                                </td>

                                                <td className="px-6 py-3.5 whitespace-nowrap font-semibold">
                                                    {fmtDuration(record.duration_minutes)}
                                                </td>

                                                <td className="px-6 py-3.5 text-center whitespace-nowrap">
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedTimeLogId(record.id)}
                                                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-2xs transition hover:bg-slate-100 hover:text-[var(--color-accent)]"
                                                    >
                                                        <Eye size={13} />
                                                        View Record
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

            {/* Student Attendance Detail Modal (z-40) — stays open behind a record you open from it */}
            {selectedSummaryStudent && (
                <StudentAttendanceModal
                    student={selectedSummaryStudent}
                    initialTab={groupByStudent ? range : "month"}
                    paused={selectedTimeLogId !== null}
                    onClose={() => setSelectedSummaryStudent(null)}
                    onViewRecord={(id) => setSelectedTimeLogId(id)}
                />
            )}

            {/* Time Log Details Modal (z-50) — closing it returns to the history modal */}
            <TimeLogDetails
                timeLogId={selectedTimeLogId}
                visible={Boolean(selectedTimeLogId)}
                onClose={() => setSelectedTimeLogId(null)}
            />

            {/* Absence Detail Modal (same one the supervisor page uses) */}
            <AbsenceViewModal
                absence={selectedAbsence}
                studentName={selectedAbsence?.student_name ?? ""}
                onClose={() => setSelectedAbsence(null)}
            />

            {/* Import attendance from CSV */}
            {canImport && (
                <ImportAttendanceModal
                    open={isImportOpen}
                    token={token}
                    onClose={() => setIsImportOpen(false)}
                    onImported={({ from, to }) => {
                        // The page opens on "Today", so jump to the dates that were just imported
                        setRange("custom");
                        setDateFrom(from);
                        setDateTo(to);
                    }}
                />
            )}
        </section>
    );
}