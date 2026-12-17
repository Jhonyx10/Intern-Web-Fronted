import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
    AlertTriangle,
    ChevronLeft,
    ChevronRight,
    Clock,
    ImageOff,
    Loader2,
    ScanFace,
    UserCheck,
    Users,
    ZoomIn,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
    useFaceEnrollments,
    type FaceEnrollment,
    type FaceEnrollmentSummary,
} from "@/lib/queries/students";
import { FaceEnrollmentPreviewModal } from "@/components/modal/previews/FaceVerificationModal";

const PER_PAGE = 24;

function formatDateTime(value: string | null | undefined) {
    if (!value) return "—";
    return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(value));
}

export function FaceEnrollmentReviewPage() {
    const { user } = useAuth();
    const [page, setPage] = useState(1);
    const [flaggedOnly, setFlaggedOnly] = useState(false);
    const [selected, setSelected] = useState<FaceEnrollment | null>(null);

    const isCoordinator = user?.role?.name === "coordinator";

    const { data, isLoading, isError, error, refetch, isFetching } = useFaceEnrollments(
        page,
        { flagged: flaggedOnly, perPage: PER_PAGE },
        { enabled: isCoordinator }
    );

    // Only coordinators may see this page (the API enforces it too)
    if (user && !isCoordinator) return <Navigate to="/dashboard" replace />;

    const profiles = data?.data ?? [];

    // After approving the last card on a page, step back instead of showing an empty page
    if (data && profiles.length === 0 && page > 1 && !isFetching) {
        setPage(Math.max(1, Math.min(page - 1, data.last_page)));
    }

    return (
        <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1
                        className="text-xl font-semibold text-[var(--color-ink)]"
                        style={{ fontFamily: '"Source Serif 4", Georgia, serif' }}
                    >
                        Face enrollments to review
                    </h1>
                    <p className="mt-1 text-xs text-[var(--color-muted)]">
                        {data
                            ? `${data.total} pending in your sections`
                            : "Enrolled faces waiting for a decision"}
                    </p>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-sm font-medium text-[var(--color-ink)]">
                    <input
                        type="checkbox"
                        checked={flaggedOnly}
                        onChange={(e) => {
                            setFlaggedOnly(e.target.checked);
                            setPage(1);
                        }}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                    />
                    Possible duplicates only
                </label>
            </div>

            <SummaryCards summary={data?.summary} loading={isLoading} />

            {isLoading && (
                <div className="flex h-60 items-center justify-center">
                    <Loader2 className="animate-spin text-[var(--color-accent)]" size={28} />
                </div>
            )}

            {isError && (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-6 py-10 text-center">
                    <AlertTriangle size={20} className="text-rose-500" />
                    <p className="text-sm text-rose-700">
                        {error instanceof Error ? error.message : "Could not load enrolled faces."}
                    </p>
                    <button
                        onClick={() => refetch()}
                        className="text-xs font-medium text-[var(--color-ink)] underline"
                    >
                        Try again
                    </button>
                </div>
            )}

            {data && profiles.length === 0 && (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--color-line)] bg-white/50 px-6 py-16 text-center">
                    <ScanFace size={24} className="text-[var(--color-muted)]" />
                    <p className="text-sm font-medium text-[var(--color-ink)]">
                        {flaggedOnly ? "No possible duplicates" : "Nothing to review"}
                    </p>
                    <p className="max-w-sm text-xs text-[var(--color-muted)]">
                        {flaggedOnly
                            ? "None of the pending enrollments matched another student."
                            : "Newly enrolled faces from your sections will show up here."}
                    </p>
                </div>
            )}

            {profiles.length > 0 && (
                <div
                    className={`grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3 ${isFetching ? "opacity-70" : ""
                        }`}
                >
                    {profiles.map((p) => (
                        <ProfileCard key={p.id} profile={p} onOpen={() => setSelected(p)} />
                    ))}
                </div>
            )}

            {data && data.last_page > 1 && (
                <div className="flex items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-[var(--color-muted)]">
                        Page {data.current_page} of {data.last_page}
                    </p>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            disabled={page <= 1 || isFetching}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-3 text-sm font-medium text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                        >
                            <ChevronLeft size={14} /> Previous
                        </button>
                        <button
                            type="button"
                            disabled={page >= data.last_page || isFetching}
                            onClick={() => setPage((p) => p + 1)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-3 text-sm font-medium text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                        >
                            Next <ChevronRight size={14} />
                        </button>
                    </div>
                </div>
            )}

            <FaceEnrollmentPreviewModal profile={selected} onClose={() => setSelected(null)} />
        </section>
    );
}

function SummaryCards({
    summary,
    loading,
}: {
    summary: FaceEnrollmentSummary | undefined;
    loading: boolean;
}) {
    const show = (n: number | undefined) => (loading || n === undefined ? "—" : n.toLocaleString());

    const total = summary?.total ?? 0;
    const approved = summary?.approved ?? 0;
    const pending = summary?.pending ?? 0;
    // Students with no face yet, or whose face was rejected
    const notEnrolled = Math.max(0, total - approved - pending);
    const percent = total > 0 ? Math.round((approved / total) * 100) : 0;

    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
                    <Clock size={13} /> Pending review
                </div>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-900">
                    {show(summary?.pending)}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800/80">Faces waiting for your decision</p>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                    <UserCheck size={13} /> Approved
                </div>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-900">
                    {show(summary?.approved)}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-800/80">Students with an approved face</p>
            </div>

            <div className="rounded-lg border border-[var(--color-line)] bg-white/70 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-muted)]">
                    <Users size={13} /> Needed for approval
                </div>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--color-ink)]">
                    {show(summary?.total)}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${percent}%` }}
                    />
                </div>
                <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                    {loading || !summary
                        ? "Students who must have an approved face"
                        : `${percent}% approved · ${notEnrolled} not enrolled yet`}
                </p>
            </div>
        </div>
    );
}

function ProfileCard({
    profile,
    onOpen,
}: {
    profile: FaceEnrollment;
    onOpen: () => void;
}) {
    const { student, possible_duplicate: dup } = profile;
    const [imgFailed, setImgFailed] = useState(false);
    const showPhoto = profile.photo_url && !imgFailed;

    return (
        <article
            className={`flex flex-col overflow-hidden rounded-lg border bg-white/70 ${dup ? "border-amber-300" : "border-[var(--color-line)]"
                }`}
        >
            <div className="relative flex aspect-[4/5] max-h-[40vh] w-full items-center justify-center bg-slate-100">
                {showPhoto ? (
                    <button
                        type="button"
                        onClick={onOpen}
                        aria-label={`Review face of ${student.name ?? "student"}`}
                        className="group relative h-full w-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]"
                    >
                        <img
                            src={profile.photo_url!}
                            alt={student.name ?? "Enrolled face"}
                            loading="lazy"
                            onError={() => setImgFailed(true)}
                            className="h-full w-full object-contain"
                        />
                        <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-900/70 px-2 py-1 text-[11px] font-medium text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                            <ZoomIn size={12} /> Preview
                        </span>
                    </button>
                ) : (
                    <div className="flex flex-col items-center gap-1.5 px-4 text-center text-[var(--color-muted)]">
                        <ImageOff size={18} />
                        <p className="text-xs">
                            {imgFailed ? "Could not load this photo." : "No enrollment photo on file."}
                        </p>
                    </div>
                )}
            </div>

            <div className="flex flex-1 flex-col gap-3 px-3.5 py-3">
                <div className="min-w-0">
                    {student.id ? (
                        <Link
                            to={`/students/${student.id}`}
                            className="block truncate text-sm font-semibold text-[var(--color-ink)] hover:underline"
                        >
                            {student.name ?? "Unnamed student"}
                        </Link>
                    ) : (
                        <p className="truncate text-sm font-semibold text-[var(--color-ink)]">
                            {student.name ?? "Unnamed student"}
                        </p>
                    )}
                    <p className="mt-0.5 truncate text-xs text-[var(--color-muted)]">
                        {[student.student_number, student.course, student.section_code ?? student.section]
                            .filter(Boolean)
                            .join(" · ") || "No section"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                        Enrolled {formatDateTime(profile.enrolled_at)}
                    </p>
                </div>

                {dup && (
                    <div className="rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-xs text-amber-900">
                        <p className="flex items-center gap-1.5 font-semibold">
                            <AlertTriangle size={13} /> Looks like another student
                        </p>
                        <p className="mt-1">
                            {dup.name ?? "Unknown student"}
                            {dup.student_number ? ` (${dup.student_number})` : ""}
                        </p>
                        <p className="mt-0.5 opacity-80">
                            {[
                                dup.distance !== null && `${Math.round(dup.distance * 100)}% distance`,
                                dup.is_active === false && "inactive",
                                dup.scope,
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        </p>
                    </div>
                )}

                <button
                    type="button"
                    onClick={onOpen}
                    className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3 text-sm font-semibold text-white transition hover:bg-[var(--color-accent-hover)]"
                >
                    <ScanFace size={15} /> Verify face
                </button>
            </div>
        </article>
    );
}

export default FaceEnrollmentReviewPage;