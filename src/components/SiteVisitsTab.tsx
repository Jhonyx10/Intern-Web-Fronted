import { useEffect, useMemo, useState } from "react";
import {
    AlertCircle,
    Building2,
    Calendar,
    CalendarCheck,
    CalendarDays,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    ClipboardList,
    ExternalLink,
    Eye,
    FileText,
    ImagePlus,
    Images,
    Loader2,
    Maximize2,
    MapPin,
    Pencil,
    Plus,
    Search,
    ShieldCheck,
    Target,
    Trash2,
    User,
    X,
    XCircle,
} from "lucide-react";
import {
    useSiteVisits,
    useSiteVisit,
    useSiteVisitCompanies,
    useSaveSiteVisit,
    useDeleteSiteVisit,
    useReviewSiteVisit,
    isDeanApproved,
    type SiteVisit,
    type SiteVisitApproval,
    type SiteVisitStatus,
} from "@/lib/queries/site-visits";
import { useGeneralSettings, type GeneralSettings } from "@/lib/queries/generalSettings";

/* ─────────────────────────── helpers ─────────────────────────── */

const MIME_BY_EXT: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
};

/** Image limits from the general settings, with fallbacks when they are missing or empty. */
function imageLimits(rules?: GeneralSettings) {
    const exts = rules?.allowed_image_types?.length ? rules.allowed_image_types : ["jpg", "jpeg", "png"];
    const kb = rules?.max_image_size_kb && rules.max_image_size_kb > 0 ? rules.max_image_size_kb : 2048;
    const max =
        typeof rules?.max_task_photos_per_log === "number" && rules.max_task_photos_per_log >= 0
            ? rules.max_task_photos_per_log
            : 5;
    let mimes = Array.from(new Set(exts.map((e) => MIME_BY_EXT[e]).filter(Boolean)));
    if (!mimes.length) mimes = ["image/jpeg", "image/png"];

    return {
        max,
        maxBytes: kb * 1024,
        sizeLabel: kb >= 1024 ? `${Number((kb / 1024).toFixed(1))} MB` : `${kb} KB`,
        mimes,
        accept: mimes.join(","),
        typesLabel: exts.map((e) => e.toUpperCase()).join(", "),
    };
}
// Image limits come from the general settings (see imageLimits above)


const STATUS_META: Record<SiteVisitStatus, { label: string; cls: string }> = {
    scheduled: { label: "Scheduled", cls: "bg-sky-50 text-sky-700 ring-sky-600/20" },
    completed: { label: "Completed", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
    cancelled: { label: "Cancelled", cls: "bg-slate-100 text-slate-600 ring-slate-500/20" },
};

/** Thin accent strip at the top of the details modal, keyed by status. */
const STATUS_BAR: Record<SiteVisitStatus, string> = {
    scheduled: "bg-sky-500",
    completed: "bg-emerald-500",
    cancelled: "bg-slate-400",
};

const STATUS_OPTIONS: SiteVisitStatus[] = ["completed", "scheduled", "cancelled"];

const AWAITING_APPROVAL = "Waiting for dean approval";

const APPROVAL_META: Record<SiteVisitApproval, { label: string; cls: string }> = {
    pending: { label: "Pending approval", cls: "bg-amber-50 text-amber-700 ring-amber-600/20" },
    approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
    rejected: { label: "Rejected", cls: "bg-rose-50 text-rose-700 ring-rose-600/20" },
};

function ApprovalBadge({ status }: { status: SiteVisitApproval | null | undefined }) {
    const a = APPROVAL_META[status ?? "pending"] ?? APPROVAL_META.pending;
    return (
        <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${a.cls}`}>
            {a.label}
        </span>
    );
}

function StatusBadge({ status }: { status: SiteVisitStatus }) {
    const s = STATUS_META[status] ?? STATUS_META.completed;
    return (
        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${s.cls}`}>
            {s.label}
        </span>
    );
}

// "YYYY-MM-DD" → "Dec 2, 2026" without a timezone shift
function fmtVisitDate(value: string | null | undefined) {
    if (!value) return "—";
    const d = new Date(`${value.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

// "YYYY-MM-DD" → "Wednesday" (for the details modal)
function fmtVisitWeekday(value: string | null | undefined) {
    if (!value) return "";
    const d = new Date(`${value.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString([], { weekday: "long" });
}

function toLocalYmd(d: Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

const inputCls =
    "w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] outline-none transition placeholder:text-slate-400 focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/15";
const labelCls = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]";

/* ───────────────────────── details modal ───────────────────────── */

function MetaItem({
    icon,
    label,
    value,
    sub,
}: {
    icon: React.ReactNode;
    label: string;
    value: string;
    sub?: string;
}) {
    return (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                {icon}
            </span>
            <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">{label}</p>
                <p className="truncate text-sm font-semibold text-[var(--color-ink)]">{value}</p>
                {sub && <p className="truncate text-[11px] text-[var(--color-muted)]">{sub}</p>}
            </div>
        </div>
    );
}

function SectionHeading({ icon, children, aside }: { icon: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode }) {
    return (
        <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--color-ink)]">
                <span className="text-[var(--color-accent)]">{icon}</span>
                {children}
            </h3>
            {aside}
        </div>
    );
}

function SiteVisitDetailsModal({
    visitId,
    onClose,
    onEdit,
    canApprove = false,
}: {
    visitId: number | null;
    onClose: () => void;
    /** When provided (coordinators), shows an Edit button in the footer. */
    onEdit?: (id: number) => void;
    /** Deans: shows Approve / Reject for visits waiting for approval. */
    canApprove?: boolean;
}) {
    const { data: visit, isLoading, isError } = useSiteVisit(visitId);
    const review = useReviewSiteVisit();
    const [lightbox, setLightbox] = useState<number | null>(null);
    const [rejecting, setRejecting] = useState(false);
    const [remarks, setRemarks] = useState("");

    const images = visit?.images ?? [];

    // Start fresh whenever a different visit is opened
    useEffect(() => {
        setLightbox(null);
        setRejecting(false);
        setRemarks("");
    }, [visitId]);

    // Esc closes the lightbox first, then the modal; arrows flip through photos
    useEffect(() => {
        if (visitId === null) return;
        const onKey = (e: KeyboardEvent) => {
            if (lightbox !== null) {
                if (e.key === "Escape") setLightbox(null);
                else if (e.key === "ArrowLeft") setLightbox((i) => (i === null ? i : (i - 1 + images.length) % images.length));
                else if (e.key === "ArrowRight") setLightbox((i) => (i === null ? i : (i + 1) % images.length));
                return;
            }
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [visitId, lightbox, images.length, onClose]);

    if (visitId === null) return null;

    const active = lightbox !== null ? images[lightbox] : null;
    const schoolYearLabel = visit?.school_year ? `S.Y. ${visit.school_year.name}` : "—";
    const canEditVisit = isDeanApproved(visit);
    const showReview = canApprove && visit?.approval_status === "pending";

    function submitReview(approval_status: "approved" | "rejected") {
        if (!visit) return;
        review.mutate(
            { id: visit.id, approval_status, remarks },
            {
                onSuccess: () => {
                    setRejecting(false);
                    setRemarks("");
                },
            }
        );
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
            onClick={(e) => e.target === e.currentTarget && onClose()}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Site visit report"
                className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-2xl"
            >
                {/* Status accent strip */}
                <div className={`h-1 w-full shrink-0 ${visit ? STATUS_BAR[visit.status] ?? "bg-slate-300" : "bg-slate-200"}`} />

                {/* Header */}
                <div className="flex items-start gap-4 border-b border-[var(--color-line)] px-6 py-5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent)]/10 text-[var(--color-accent)]">
                        <Building2 size={22} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--color-accent)]">
                            Site visit report
                        </p>
                        {isLoading ? (
                            <div className="mt-1.5 space-y-2">
                                <div className="h-5 w-56 animate-pulse rounded bg-slate-100" />
                                <div className="h-3 w-72 animate-pulse rounded bg-slate-100" />
                            </div>
                        ) : (
                            <>
                                <h2 className="truncate text-xl font-bold leading-tight text-[var(--color-ink)]">
                                    {visit?.company?.name ?? "Site visit"}
                                </h2>
                                {visit?.company?.address && (
                                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[var(--color-muted)]">
                                        <MapPin size={12} className="shrink-0" />
                                        <span className="truncate">{visit.company.address}</span>
                                    </p>
                                )}
                            </>
                        )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        {visit && <ApprovalBadge status={visit.approval_status} />}
                        {visit && <StatusBadge status={visit.status} />}
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close"
                            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        >
                            <X size={17} />
                        </button>
                    </div>
                </div>

                {/* Body */}
                <div className="min-h-0 flex-1 overflow-auto bg-slate-50/50">
                    {isLoading ? (
                        <div className="space-y-4 p-6">
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {[0, 1, 2].map((i) => (
                                    <div key={i} className="h-[66px] animate-pulse rounded-xl bg-slate-100" />
                                ))}
                            </div>
                            <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
                        </div>
                    ) : isError || !visit ? (
                        <div className="flex flex-col items-center px-6 py-16 text-center">
                            <AlertCircle size={28} className="mb-2 text-rose-500" />
                            <p className="text-sm font-semibold text-[var(--color-ink)]">Couldn't load this site visit.</p>
                            <p className="mt-0.5 text-xs text-[var(--color-muted)]">Close this window and try again.</p>
                        </div>
                    ) : (
                        <div className="space-y-5 p-6">
                            {visit.approval_status !== "pending" && (visit.approval_remarks || visit.approver) && (
                                <div
                                    className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${visit.approval_status === "approved"
                                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-800"
                                        : "border-rose-200 bg-rose-50/60 text-rose-800"
                                        }`}
                                >
                                    {visit.approval_status === "approved" ? (
                                        <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                                    ) : (
                                        <XCircle size={16} className="mt-0.5 shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                        <p className="font-semibold">
                                            {visit.approval_status === "approved" ? "Approved" : "Rejected"}
                                            {visit.approver?.name && ` by ${visit.approver.name}`}
                                            {visit.approved_at && ` on ${fmtVisitDate(visit.approved_at)}`}
                                        </p>
                                        {visit.approval_remarks && (
                                            <p className="mt-0.5 whitespace-pre-wrap text-xs opacity-90">{visit.approval_remarks}</p>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Meta strip */}
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <MetaItem
                                    icon={<CalendarDays size={16} />}
                                    label="Visit date"
                                    value={fmtVisitDate(visit.visit_date)}
                                    sub={fmtVisitWeekday(visit.visit_date)}
                                />
                                <MetaItem
                                    icon={<User size={16} />}
                                    label="Coordinator"
                                    value={visit.coordinator?.name ?? "—"}
                                />
                                <MetaItem
                                    icon={<Calendar size={16} />}
                                    label="School year"
                                    value={schoolYearLabel}
                                    sub={visit.school_year?.semester ?? undefined}
                                />
                            </div>

                            <div className="grid gap-5 lg:grid-cols-5">
                                {/* Left: purpose + report */}
                                <div className="space-y-5 lg:col-span-3">
                                    <section>
                                        <SectionHeading icon={<Target size={14} />}>Purpose</SectionHeading>
                                        <p className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-3 text-sm text-[var(--color-ink)]">
                                            {visit.purpose || <span className="italic text-slate-400">No purpose stated.</span>}
                                        </p>
                                    </section>

                                    <section>
                                        <SectionHeading icon={<FileText size={14} />}>Report</SectionHeading>
                                        <div className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-3.5">
                                            {visit.report ? (
                                                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-ink)]">
                                                    {visit.report}
                                                </p>
                                            ) : (
                                                <p className="text-sm italic text-slate-400">No report written yet.</p>
                                            )}
                                        </div>
                                    </section>
                                </div>

                                {/* Right: evidence */}
                                <section className="lg:col-span-2">
                                    <SectionHeading
                                        icon={<Images size={14} />}
                                        aside={
                                            <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                                                {images.length}
                                            </span>
                                        }
                                    >
                                        Evidence
                                    </SectionHeading>

                                    {images.length > 0 ? (
                                        <div className="grid grid-cols-2 gap-2.5">
                                            {images.map((img, idx) => (
                                                <button
                                                    key={img.id}
                                                    type="button"
                                                    onClick={() => setLightbox(idx)}
                                                    title={img.original_filename ?? "View image"}
                                                    className={`group relative overflow-hidden rounded-xl border border-[var(--color-line)] bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/40 ${idx === 0 && images.length % 2 === 1 ? "col-span-2 aspect-[16/10]" : "aspect-square"}`}
                                                >
                                                    <img
                                                        src={img.file_url ?? ""}
                                                        alt={img.original_filename ?? "Site visit evidence"}
                                                        loading="lazy"
                                                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                                    />
                                                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100">
                                                        <Maximize2 size={18} />
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center rounded-xl border border-dashed border-[var(--color-line)] bg-white px-4 py-8 text-center">
                                            <Images size={22} className="mb-1.5 text-slate-300" />
                                            <p className="text-xs italic text-slate-400">No images uploaded.</p>
                                        </div>
                                    )}
                                </section>
                            </div>
                        </div>
                    )}
                </div>

                {/* Dean review: reject remarks */}
                {showReview && rejecting && (
                    <div className="border-t border-[var(--color-line)] bg-rose-50/40 px-6 py-3">
                        <label className={labelCls}>Reason for rejecting</label>
                        <textarea
                            value={remarks}
                            onChange={(e) => setRemarks(e.target.value)}
                            rows={2}
                            maxLength={500}
                            autoFocus
                            placeholder="Tell the coordinator what to change before filing again"
                            className={inputCls}
                        />
                    </div>
                )}

                {/* Footer */}
                <div className="flex items-center justify-end gap-2 border-t border-[var(--color-line)] bg-white px-6 py-3">
                    {showReview && !rejecting && (
                        <>
                            <button
                                type="button"
                                onClick={() => setRejecting(true)}
                                disabled={review.isPending}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                            >
                                <XCircle size={13} /> Reject
                            </button>
                            <button
                                type="button"
                                onClick={() => submitReview("approved")}
                                disabled={review.isPending}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                                {review.isPending ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                                Approve
                            </button>
                        </>
                    )}
                    {showReview && rejecting && (
                        <>
                            <button
                                type="button"
                                onClick={() => {
                                    setRejecting(false);
                                    setRemarks("");
                                }}
                                disabled={review.isPending}
                                className="inline-flex h-9 items-center rounded-xl border border-[var(--color-line)] bg-white px-4 text-xs font-semibold text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                            >
                                Back
                            </button>
                            <button
                                type="button"
                                onClick={() => submitReview("rejected")}
                                disabled={review.isPending}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                            >
                                {review.isPending && <Loader2 size={13} className="animate-spin" />}
                                Reject visit
                            </button>
                        </>
                    )}
                    {onEdit && visit && (
                        <button
                            type="button"
                            onClick={() => onEdit(visit.id)}
                            disabled={!canEditVisit}
                            title={canEditVisit ? undefined : AWAITING_APPROVAL}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-4 text-xs font-semibold text-[var(--color-ink)] transition hover:bg-slate-50 hover:text-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white disabled:hover:text-[var(--color-ink)]"
                        >
                            <Pencil size={13} /> Edit
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex h-9 items-center rounded-xl bg-slate-700 px-5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
                    >
                        Close
                    </button>
                </div>

                {/* Lightbox */}
                {active && lightbox !== null && (
                    <div
                        className="absolute inset-0 z-10 flex flex-col bg-slate-950/95"
                        onClick={(e) => e.target === e.currentTarget && setLightbox(null)}
                    >
                        <div className="flex items-center justify-between gap-3 px-5 py-3 text-white">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold">{active.original_filename ?? "Evidence photo"}</p>
                                <p className="text-[11px] text-white/60">
                                    {lightbox + 1} of {images.length}
                                </p>
                            </div>
                            <div className="flex items-center gap-1">
                                {active.file_url && (
                                    <a
                                        href={active.file_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                                    >
                                        <ExternalLink size={13} /> Open original
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setLightbox(null)}
                                    aria-label="Close photo"
                                    className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
                                >
                                    <X size={17} />
                                </button>
                            </div>
                        </div>

                        <div
                            className="relative flex min-h-0 flex-1 items-center justify-center px-14 pb-6"
                            onClick={(e) => e.target === e.currentTarget && setLightbox(null)}
                        >
                            <img
                                src={active.file_url ?? ""}
                                alt={active.original_filename ?? "Site visit evidence"}
                                className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
                            />
                            {images.length > 1 && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setLightbox((lightbox - 1 + images.length) % images.length)}
                                        aria-label="Previous photo"
                                        className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
                                    >
                                        <ChevronLeft size={20} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setLightbox((lightbox + 1) % images.length)}
                                        aria-label="Next photo"
                                        className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
                                    >
                                        <ChevronRight size={20} />
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

/* ────────────────────────── form modal ────────────────────────── */

function SiteVisitFormModal({
    open,
    visitId,
    onClose,
}: {
    open: boolean;
    visitId: number | null; // null = first filing (company, date, purpose only)
    onClose: () => void;
}) {
    const isEdit = visitId !== null;
    const { data: companies = [] } = useSiteVisitCompanies(open);
    const { data: detail, isLoading: loadingDetail } = useSiteVisit(open ? visitId : null);
    const save = useSaveSiteVisit();
    const { data: rules } = useGeneralSettings();
    const limits = imageLimits(rules);

    const [companyId, setCompanyId] = useState("");
    const [visitDate, setVisitDate] = useState(toLocalYmd(new Date()));
    const [status, setStatus] = useState<SiteVisitStatus>("scheduled");
    const [purpose, setPurpose] = useState("");
    const [report, setReport] = useState("");
    const [newFiles, setNewFiles] = useState<File[]>([]);
    const [removedIds, setRemovedIds] = useState<number[]>([]);
    const [error, setError] = useState<string | null>(null);

    // Reset on open (create) or fill from the loaded visit (edit)
    useEffect(() => {
        if (!open) return;
        setNewFiles([]);
        setRemovedIds([]);
        setError(null);

        if (!isEdit) {
            setCompanyId("");
            setVisitDate(toLocalYmd(new Date()));
            setStatus("scheduled");
            setPurpose("");
            setReport("");
        }
    }, [open, isEdit]);

    useEffect(() => {
        if (!open || !isEdit || !detail) return;
        setCompanyId(String(detail.company_id));
        setVisitDate(detail.visit_date.slice(0, 10));
        setStatus(detail.status);
        setPurpose(detail.purpose ?? "");
        setReport(detail.report ?? "");
    }, [open, isEdit, detail]);

    // Local previews for newly picked files (revoked when the list changes)
    const previews = useMemo(
        () => newFiles.map((f) => ({ file: f, url: URL.createObjectURL(f) })),
        [newFiles]
    );
    useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

    // Esc closes
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    if (!open) return null;

    // The dean approved the company, date and purpose, so the coordinator can't change them
    const detailsLocked = isEdit && isDeanApproved(detail);
    const lockedCls = `${inputCls} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-[var(--color-muted)]`;

    const keptExisting = (detail?.images ?? []).filter((img) => !removedIds.includes(img.id));
    const totalImages = keptExisting.length + newFiles.length;

    // Keep the current company selectable on edit even if it's no longer in the assigned list
    const companyOptions = [...companies];
    if (detail?.company && !companyOptions.some((c) => c.id === detail.company_id)) {
        companyOptions.unshift({ id: detail.company_id, name: detail.company.name, address: detail.company.address });
    }

    function addFiles(list: FileList | null) {
        if (!list) return;
        const accepted: File[] = [];
        let problem: string | null = null;

        for (const file of Array.from(list)) {
            if (!limits.mimes.includes(file.type)) {
                problem = `Only ${limits.typesLabel} images are allowed.`;
            } else if (file.size > limits.maxBytes) {
                problem = `"${file.name}" is larger than ${limits.sizeLabel}.`;
            } else if (totalImages + accepted.length >= limits.max) {
                problem = `A site visit can have at most ${limits.max} images.`;
            } else {
                accepted.push(file);
            }
        }

        setError(problem);
        if (accepted.length) setNewFiles((prev) => [...prev, ...accepted]);
    }

    function submit() {
        if (!companyId) return setError("Select the company you visited.");
        if (!visitDate) return setError("Select the visit date.");
        if (isEdit && status === "completed") {
            if (!report.trim()) return setError("Write the visit report before marking it completed.");
            if (visitDate > toLocalYmd(new Date())) {
                return setError(
                    detailsLocked
                        ? `You can mark this visit completed on or after ${fmtVisitDate(visitDate)}.`
                        : "A completed visit cannot be dated in the future."
                );
            }
        }

        setError(null);
        save.mutate(
            {
                id: visitId ?? undefined,
                company_id: companyId,
                visit_date: visitDate,
                // First filing is always a scheduled visit awaiting dean approval
                status: isEdit ? status : "scheduled",
                purpose: purpose.trim(),
                report: isEdit ? report.trim() : "",
                images: isEdit ? newFiles : [],
                remove_image_ids: isEdit ? removedIds : [],
            },
            { onSuccess: onClose }
        );
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
            onClick={(e) => e.target === e.currentTarget && onClose()}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={isEdit ? "Edit site visit" : "Add site visit"}
                className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-2xl"
            >
                <div className="flex items-start justify-between gap-4 border-b border-[var(--color-line)] px-6 py-4">
                    <div>
                        <h2 className="text-lg font-bold text-[var(--color-ink)]">
                            {isEdit ? "Edit site visit" : "Add site visit"}
                        </h2>
                        <p className="text-xs text-[var(--color-muted)]">
                            {isEdit
                                ? "Update your visit report and photo evidence."
                                : "File the visit first. You can add the report and photos once the dean approves it."}
                        </p>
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

                <div className="min-h-0 flex-1 space-y-4 overflow-auto px-6 py-5">
                    {isEdit && loadingDetail ? (
                        <div className="flex justify-center py-16">
                            <Loader2 className="animate-spin text-[var(--color-accent)]" size={22} />
                        </div>
                    ) : (
                        <>
                            <div>
                                <label className={labelCls}>Company *</label>
                                <select
                                    value={companyId}
                                    onChange={(e) => setCompanyId(e.target.value)}
                                    disabled={detailsLocked}
                                    className={lockedCls}
                                >
                                    <option value="">
                                        {companyOptions.length ? "Select a company" : "No assigned companies"}
                                    </option>
                                    {companyOptions.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className={`grid gap-4 ${isEdit ? "sm:grid-cols-2" : ""}`}>
                                <div>
                                    <label className={labelCls}>Visit date *</label>
                                    <input
                                        type="date"
                                        value={visitDate}
                                        onChange={(e) => setVisitDate(e.target.value)}
                                        disabled={detailsLocked}
                                        className={lockedCls}
                                    />
                                </div>
                                {isEdit && (
                                    <div>
                                        <label className={labelCls}>Status *</label>
                                        <select
                                            value={status}
                                            onChange={(e) => setStatus(e.target.value as SiteVisitStatus)}
                                            className={inputCls}
                                        >
                                            {STATUS_OPTIONS.map((s) => (
                                                <option key={s} value={s}>
                                                    {STATUS_META[s].label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className={labelCls}>Purpose</label>
                                <input
                                    value={purpose}
                                    onChange={(e) => setPurpose(e.target.value)}
                                    maxLength={255}
                                    placeholder="e.g. Monitoring of deployed interns"
                                    disabled={detailsLocked}
                                    className={lockedCls}
                                />
                                {detailsLocked && (
                                    <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                                        Approved by the dean. Company, visit date and purpose can't be changed.
                                    </p>
                                )}
                            </div>

                            {isEdit && (
                                <>
                                    <div>
                                        <label className={labelCls}>Report {status === "completed" && "*"}</label>
                                        <textarea
                                            value={report}
                                            onChange={(e) => setReport(e.target.value)}
                                            rows={6}
                                            maxLength={5000}
                                            placeholder="Findings, intern performance, concerns raised by the company, agreed actions…"
                                            className={inputCls}
                                        />
                                        <p className="mt-1 text-right text-[11px] text-[var(--color-muted)]">
                                            {report.length}/5000
                                        </p>
                                    </div>

                                    <div>
                                        <div className="mb-1 flex items-center justify-between">
                                            <label className={labelCls + " mb-0"}>Evidence photos</label>
                                            <span className="text-[11px] text-[var(--color-muted)]">
                                                {totalImages}/{limits.max} · {limits.typesLabel} · max {limits.sizeLabel} each
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                                            {keptExisting.map((img) => (
                                                <div
                                                    key={img.id}
                                                    className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--color-line)] bg-slate-100"
                                                >
                                                    <img src={img.file_url ?? ""} alt="" className="h-full w-full object-cover" />
                                                    <button
                                                        type="button"
                                                        onClick={() => setRemovedIds((prev) => [...prev, img.id])}
                                                        aria-label="Remove image"
                                                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition hover:bg-rose-600 group-hover:opacity-100 focus:opacity-100"
                                                    >
                                                        <X size={13} />
                                                    </button>
                                                </div>
                                            ))}

                                            {previews.map((p, idx) => (
                                                <div
                                                    key={p.url}
                                                    className="group relative aspect-square overflow-hidden rounded-xl border-2 border-dashed border-[var(--color-accent)]/40 bg-slate-100"
                                                >
                                                    <img src={p.url} alt="" className="h-full w-full object-cover" />
                                                    <span className="absolute bottom-1 left-1 rounded bg-[var(--color-accent)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                                                        New
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setNewFiles((prev) => prev.filter((_, i) => i !== idx))}
                                                        aria-label="Remove image"
                                                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition hover:bg-rose-600 group-hover:opacity-100 focus:opacity-100"
                                                    >
                                                        <X size={13} />
                                                    </button>
                                                </div>
                                            ))}

                                            {totalImages < limits.max && (
                                                <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[var(--color-line)] text-[var(--color-muted)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]">
                                                    <ImagePlus size={20} />
                                                    <span className="text-[11px] font-semibold">Add photos</span>
                                                    <input
                                                        type="file"
                                                        accept={limits.accept}
                                                        multiple
                                                        className="sr-only"
                                                        onChange={(e) => {
                                                            addFiles(e.target.files);
                                                            e.target.value = ""; // allow re-picking the same file
                                                        }}
                                                    />
                                                </label>
                                            )}
                                        </div>
                                    </div>
                                </>
                            )}

                            {error && (
                                <p className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                                    <AlertCircle size={14} className="mt-px shrink-0" /> {error}
                                </p>
                            )}
                        </>
                    )}
                </div>

                <div className="flex justify-end gap-2 border-t border-[var(--color-line)] bg-slate-50/60 px-6 py-3.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-2 text-sm font-semibold text-[var(--color-ink)] transition hover:bg-slate-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={save.isPending || (isEdit && loadingDetail)}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--color-accent-hover)] disabled:opacity-60"
                    >
                        {save.isPending && <Loader2 size={14} className="animate-spin" />}
                        {isEdit ? "Save changes" : "File site visit"}
                    </button>
                </div>
            </div>
        </div>
    );
}

/* ───────────────────────── delete modal ───────────────────────── */

function DeleteSiteVisitModal({
    visit,
    isDeleting,
    onCancel,
    onConfirm,
}: {
    visit: SiteVisit | null;
    isDeleting: boolean;
    onCancel: () => void;
    onConfirm: () => void;
}) {
    // Esc cancels (but not while the delete is running)
    useEffect(() => {
        if (!visit) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && !isDeleting && onCancel();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [visit, isDeleting, onCancel]);

    if (!visit) return null;

    const photos = visit.images_count ?? 0;

    return (
        <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
            onClick={(e) => e.target === e.currentTarget && !isDeleting && onCancel()}
        >
            <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-site-visit-title"
                className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-2xl"
            >
                <div className="flex gap-4 px-6 pb-4 pt-6">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                        <Trash2 size={20} />
                    </div>
                    <div className="min-w-0">
                        <h2 id="delete-site-visit-title" className="text-base font-bold text-[var(--color-ink)]">
                            Delete site visit?
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-[var(--color-muted)]">
                            This permanently removes your visit to{" "}
                            <span className="font-semibold text-[var(--color-ink)]">
                                {visit.company?.name ?? "this company"}
                            </span>{" "}
                            on {fmtVisitDate(visit.visit_date)}
                            {photos > 0 && `, along with its ${photos} photo${photos === 1 ? "" : "s"}`}. This can't be
                            undone.
                        </p>
                    </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-[var(--color-line)] bg-slate-50/60 px-6 py-3.5">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={isDeleting}
                        autoFocus
                        className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-2 text-sm font-semibold text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={isDeleting}
                        className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                    >
                        {isDeleting && <Loader2 size={14} className="animate-spin" />}
                        Delete site visit
                    </button>
                </div>
            </div>
        </div>
    );
}

/* ───────────────────────────── tab ───────────────────────────── */

export default function SiteVisitsTab({
    canManage,
    canApprove = false,
}: {
    canManage: boolean;
    /** Deans: can approve or reject filed site visits. */
    canApprove?: boolean;
}) {
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [status, setStatus] = useState<"all" | SiteVisitStatus>("all");
    const [approval, setApproval] = useState<"all" | SiteVisitApproval>("all");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");

    const [formOpen, setFormOpen] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [viewingId, setViewingId] = useState<number | null>(null);
    const [deletingVisit, setDeletingVisit] = useState<SiteVisit | null>(null);

    const del = useDeleteSiteVisit();

    useEffect(() => {
        const t = setTimeout(() => {
            setDebouncedSearch(search.trim());
            setPage(1);
        }, 350);
        return () => clearTimeout(t);
    }, [search]);

    const { data, isLoading, isError, isFetching, refetch } = useSiteVisits({
        page,
        search: debouncedSearch || undefined,
        status,
        approval_status: approval,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
    });

    const rows = data?.rows ?? [];
    const summary = data?.summary;
    const lastPage = data?.lastPage ?? 1;
    const hasFilters =
        Boolean(debouncedSearch) || status !== "all" || approval !== "all" || Boolean(dateFrom) || Boolean(dateTo);

    function resetFilters() {
        setSearch("");
        setStatus("all");
        setApproval("all");
        setDateFrom("");
        setDateTo("");
        setPage(1);
    }

    function openCreate() {
        setEditingId(null);
        setFormOpen(true);
    }

    function openEdit(visit: SiteVisit) {
        if (!isDeanApproved(visit)) return;
        setEditingId(visit.id);
        setFormOpen(true);
    }

    function handleDelete(visit: SiteVisit) {
        setDeletingVisit(visit);
    }

    function confirmDelete() {
        if (!deletingVisit) return;
        del.mutate(deletingVisit.id, { onSuccess: () => setDeletingVisit(null) });
    }

    const statCards = [
        { label: "Total Visits", value: summary?.total ?? 0, wrap: "bg-indigo-50 text-indigo-600", icon: <ClipboardList size={20} />, valueCls: "text-[var(--color-ink)]" },
        { label: "Completed", value: summary?.completed ?? 0, wrap: "bg-emerald-50 text-emerald-600", icon: <CheckCircle2 size={20} />, valueCls: "text-emerald-700" },
        { label: "Scheduled", value: summary?.scheduled ?? 0, wrap: "bg-sky-50 text-sky-600", icon: <CalendarCheck size={20} />, valueCls: "text-sky-700" },
        { label: "Pending Approval", value: summary?.pending_approval ?? 0, wrap: "bg-amber-50 text-amber-600", icon: <Clock size={20} />, valueCls: "text-amber-700" },
    ];

    return (
        <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {statCards.map((c) => (
                    <div
                        key={c.label}
                        className="flex items-center gap-4 rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-[var(--shadow-soft)]"
                    >
                        <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${c.wrap}`}>{c.icon}</div>
                        <div>
                            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                                {c.label}
                            </p>
                            <p className={`text-xl font-bold tabular-nums ${c.valueCls}`}>{c.value}</p>
                        </div>
                    </div>
                ))}
            </div>

            <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]">
                {/* Toolbar */}
                <div className="space-y-3 border-b border-[var(--color-line)] bg-slate-50/50 px-6 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <h2 className="text-base font-semibold text-[var(--color-ink)]">
                                {canManage ? "My Site Visits" : "Coordinator Site Visits"}
                            </h2>
                            <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                                {data?.total ?? 0}
                            </span>
                        </div>

                        {canManage && (
                            <button
                                type="button"
                                onClick={openCreate}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--color-accent-hover)] active:scale-[0.98]"
                            >
                                <Plus size={14} /> File site visit
                            </button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <select
                            value={status}
                            onChange={(e) => {
                                setStatus(e.target.value as "all" | SiteVisitStatus);
                                setPage(1);
                            }}
                            aria-label="Filter by status"
                            className="h-9 rounded-xl border border-[var(--color-line)] bg-white px-3 text-xs font-semibold text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
                        >
                            <option value="all">All statuses</option>
                            {STATUS_OPTIONS.map((s) => (
                                <option key={s} value={s}>
                                    {STATUS_META[s].label}
                                </option>
                            ))}
                        </select>

                        <select
                            value={approval}
                            onChange={(e) => {
                                setApproval(e.target.value as "all" | SiteVisitApproval);
                                setPage(1);
                            }}
                            aria-label="Filter by approval"
                            className="h-9 rounded-xl border border-[var(--color-line)] bg-white px-3 text-xs font-semibold text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
                        >
                            <option value="all">All approvals</option>
                            {(Object.keys(APPROVAL_META) as SiteVisitApproval[]).map((a) => (
                                <option key={a} value={a}>
                                    {APPROVAL_META[a].label}
                                </option>
                            ))}
                        </select>

                        <div className="flex h-9 items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 text-xs">
                            <Calendar size={13} className="shrink-0 text-[var(--color-muted)]" />
                            <input
                                type="date"
                                value={dateFrom}
                                max={dateTo || undefined}
                                onChange={(e) => {
                                    setDateFrom(e.target.value);
                                    setPage(1);
                                }}
                                aria-label="Date from"
                                className="bg-transparent text-xs text-[var(--color-ink)] outline-none"
                            />
                            <span className="text-slate-400">→</span>
                            <input
                                type="date"
                                value={dateTo}
                                min={dateFrom || undefined}
                                onChange={(e) => {
                                    setDateTo(e.target.value);
                                    setPage(1);
                                }}
                                aria-label="Date to"
                                className="bg-transparent text-xs text-[var(--color-ink)] outline-none"
                            />
                        </div>

                        {hasFilters && (
                            <button
                                type="button"
                                onClick={resetFilters}
                                className="inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-[var(--color-muted)] transition hover:bg-slate-100 hover:text-[var(--color-ink)]"
                            >
                                <X size={12} /> Reset
                            </button>
                        )}

                        <div className="relative w-full sm:ml-auto sm:w-64">
                            <Search
                                size={14}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]"
                            />
                            <input
                                type="text"
                                placeholder={canManage ? "Search company or report…" : "Search company, coordinator…"}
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

                {/* Content */}
                {isLoading ? (
                    <div className="animate-pulse p-12 text-center text-xs text-[var(--color-muted)]">
                        Loading site visits...
                    </div>
                ) : isError ? (
                    <div className="p-12 text-center">
                        <AlertCircle size={28} className="mx-auto mb-2 text-rose-500" />
                        <p className="text-xs font-medium text-slate-700">Failed to load site visits.</p>
                        <button
                            type="button"
                            onClick={() => refetch()}
                            className="mt-2 text-xs font-medium text-[var(--color-accent)] underline"
                        >
                            Try again
                        </button>
                    </div>
                ) : rows.length === 0 ? (
                    <div className="flex flex-col items-center px-6 py-14 text-center">
                        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                            <Building2 size={26} />
                        </div>
                        <p className="text-sm font-semibold text-[var(--color-ink)]">
                            {hasFilters ? "No site visits match your filters" : "No site visits filed yet"}
                        </p>
                        <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--color-muted)]">
                            {hasFilters
                                ? "Try a wider date range or clear the filters."
                                : canManage
                                    ? "File your first company visit. You can add the report and photos once the dean approves it."
                                    : "Visits filed by the coordinators in your course will appear here."}
                        </p>
                        <div className="mt-5 flex gap-2">
                            {hasFilters ? (
                                <button
                                    type="button"
                                    onClick={resetFilters}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-4 text-xs font-semibold text-[var(--color-ink)] shadow-sm transition hover:bg-slate-50"
                                >
                                    <X size={13} /> Clear filters
                                </button>
                            ) : (
                                canManage && (
                                    <button
                                        type="button"
                                        onClick={openCreate}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--color-accent-hover)]"
                                    >
                                        <Plus size={14} /> File site visit
                                    </button>
                                )
                            )}
                        </div>
                    </div>
                ) : (
                    <div className={`overflow-x-auto transition-opacity ${isFetching ? "opacity-70" : ""}`}>
                        <table className="w-full text-left text-xs text-[var(--color-muted)]">
                            <thead className="border-b border-[var(--color-line)] bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                                <tr>
                                    <th className="px-6 py-3">Date</th>
                                    <th className="px-6 py-3">Company</th>
                                    {!canManage && <th className="px-6 py-3">Coordinator</th>}
                                    <th className="px-6 py-3">Purpose</th>
                                    <th className="px-6 py-3">Status</th>
                                    <th className="px-6 py-3">Approval</th>
                                    <th className="px-6 py-3">Evidence</th>
                                    <th className="px-6 py-3 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--color-line)] text-[var(--color-ink)]">
                                {rows.map((v) => {
                                    const approved = isDeanApproved(v);
                                    return (
                                        <tr key={v.id} className="transition hover:bg-slate-50/70">
                                            <td className="whitespace-nowrap px-6 py-3.5 font-medium">
                                                {fmtVisitDate(v.visit_date)}
                                            </td>
                                            <td className="px-6 py-3.5">
                                                <p className="text-xs font-semibold text-[var(--color-ink)]">
                                                    {v.company?.name ?? "—"}
                                                </p>
                                                {v.school_year && (
                                                    <p className="text-[11px] text-[var(--color-muted)]">
                                                        S.Y. {v.school_year.name}
                                                    </p>
                                                )}
                                            </td>
                                            {!canManage && (
                                                <td className="whitespace-nowrap px-6 py-3.5 font-medium">
                                                    {v.coordinator?.name ?? "—"}
                                                </td>
                                            )}
                                            <td className="max-w-[220px] truncate px-6 py-3.5 text-[var(--color-muted)]">
                                                {v.purpose || "—"}
                                            </td>
                                            <td className="whitespace-nowrap px-6 py-3.5">
                                                <StatusBadge status={v.status} />
                                            </td>
                                            <td className="whitespace-nowrap px-6 py-3.5">
                                                <ApprovalBadge status={v.approval_status} />
                                            </td>
                                            <td className="whitespace-nowrap px-6 py-3.5 text-[11px]">
                                                <span className="inline-flex items-center gap-1">
                                                    <Images size={13} className="text-[var(--color-muted)]" />
                                                    {v.images_count ?? 0}
                                                </span>
                                            </td>
                                            <td className="whitespace-nowrap px-6 py-3.5 text-center">
                                                <div className="inline-flex items-center gap-1">
                                                    {canApprove && v.approval_status === "pending" ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewingId(v.id)}
                                                            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-amber-600"
                                                        >
                                                            <ShieldCheck size={13} /> Review
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewingId(v.id)}
                                                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-2xs transition hover:bg-slate-100 hover:text-[var(--color-accent)]"
                                                        >
                                                            <Eye size={13} /> View
                                                        </button>
                                                    )}
                                                    {canManage && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => openEdit(v)}
                                                                disabled={!approved}
                                                                aria-label="Edit site visit"
                                                                title={approved ? "Edit site visit" : AWAITING_APPROVAL}
                                                                className="rounded-lg p-1.5 text-[var(--color-muted)] transition hover:bg-slate-100 hover:text-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[var(--color-muted)]"
                                                            >
                                                                <Pencil size={14} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDelete(v)}
                                                                disabled={del.isPending}
                                                                aria-label="Delete site visit"
                                                                className="rounded-lg p-1.5 text-red-500 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {lastPage > 1 && (
                    <div className="flex items-center justify-between border-t border-[var(--color-line)] bg-white/50 px-6 py-3">
                        <span className="text-xs text-[var(--color-muted)]">
                            Page {data?.page ?? page} of {lastPage}
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={page === 1 || isFetching}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                className="flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                            >
                                <ChevronLeft size={14} /> Previous
                            </button>
                            <button
                                type="button"
                                disabled={page >= lastPage || isFetching}
                                onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                                className="flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                            >
                                Next <ChevronRight size={14} />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <SiteVisitDetailsModal
                visitId={viewingId}
                onClose={() => setViewingId(null)}
                canApprove={canApprove}
                onEdit={
                    canManage
                        ? (id) => {
                            setViewingId(null);
                            setEditingId(id);
                            setFormOpen(true);
                        }
                        : undefined
                }
            />

            {canManage && (
                <SiteVisitFormModal open={formOpen} visitId={editingId} onClose={() => setFormOpen(false)} />
            )}

            {canManage && (
                <DeleteSiteVisitModal
                    visit={deletingVisit}
                    isDeleting={del.isPending}
                    onCancel={() => setDeletingVisit(null)}
                    onConfirm={confirmDelete}
                />
            )}
        </>
    );
}