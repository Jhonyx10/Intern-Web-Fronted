import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    X,
    Loader2,
    AlertCircle,
    ImageOff,
    ShieldX,
    UserCheck,
    ScanFace,
    Clock,
    Check,
    ZoomIn,
    Pencil,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useFaceReview, useSubmitFaceReview } from "@/lib/queries/timelogs";

const API_BASE = (
    import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000/api"
).replace(/\/$/, "");

type Session = "time_in" | "time_out";
type ReviewStatus = "verified" | "rejected" | null;

/** One punch as returned by TimeLogFaceReviewController@show (`punches.time_in` / `punches.time_out`). */
type PunchData = {
    id: number;
    session: Session;
    has_photo: boolean;
    face_match_score: number | null;
    review: {
        status: ReviewStatus;
        note: string | null;
        verified_by: string | null;
        verified_at: string | null;
    };
} | null;

type ZoomTarget = { url: string; title: string } | null;

/** Quick reasons so the coordinator rarely has to type. */
const REJECT_REASONS = [
    "Different person",
    "Face not visible",
    "Photo of a photo or screen",
    "Too dark or blurry",
];

/**
 * The photos live on a private disk, so an <img src> can't send the Bearer
 * token. Fetch the bytes with the token and show them through an object URL.
 */
function useAuthedImage(path: string | null) {
    const { token } = useAuth();
    const [state, setState] = useState<{
        url: string | null;
        loading: boolean;
        failed: boolean;
    }>({ url: null, loading: false, failed: false });

    useEffect(() => {
        if (!path || !token) {
            setState({ url: null, loading: false, failed: false });
            return;
        }

        let objectUrl: string | null = null;
        let cancelled = false;
        setState({ url: null, loading: true, failed: false });

        fetch(`${API_BASE}${path}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "image/*" },
        })
            .then((res) => {
                if (!res.ok) throw new Error(String(res.status));
                return res.blob();
            })
            .then((blob) => {
                if (cancelled) return;
                objectUrl = URL.createObjectURL(blob);
                setState({ url: objectUrl, loading: false, failed: false });
            })
            .catch(() => {
                if (!cancelled) setState({ url: null, loading: false, failed: true });
            });

        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [path, token]);

    return state;
}

/* ───────────── helpers ───────────── */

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

// The score is a distance, so lower is better
function describeMatchScore(raw: number | null | undefined) {
    if (raw === null || raw === undefined || Number.isNaN(raw)) return null;
    const percent = Math.round(raw * 100);
    if (percent <= 15)
        return { percent, label: "Strong match", tone: "emerald" as const };
    if (percent <= 35)
        return { percent, label: "Likely match", tone: "amber" as const };
    return { percent, label: "Weak match", tone: "rose" as const };
}

const TONE_TEXT = {
    emerald: "text-emerald-700",
    amber: "text-amber-700",
    rose: "text-rose-700",
};

const STATUS_BADGE: Record<
    "verified" | "rejected" | "pending",
    { label: string; cls: string }
> = {
    verified: { label: "Confirmed", cls: "bg-emerald-100 text-emerald-700" },
    rejected: { label: "Not the student", cls: "bg-rose-100 text-rose-700" },
    pending: { label: "Not reviewed", cls: "bg-slate-100 text-slate-600" },
};

/* ───────────── UI pieces ───────────── */

function ImageBox({
    title,
    path,
    missingText,
    onZoom,
}: {
    title: string;
    /** null = no photo was saved */
    path: string | null;
    missingText: string;
    onZoom: (target: ZoomTarget) => void;
}) {
    const { url, loading, failed } = useAuthedImage(path);

    return (
        <div className="relative flex aspect-[4/5] max-h-[40vh] w-full items-center justify-center bg-slate-100">
            {loading ? (
                <Loader2 size={18} className="animate-spin text-[var(--color-muted)]" />
            ) : url ? (
                <button
                    type="button"
                    onClick={() => onZoom({ url, title })}
                    className="group relative h-full w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]"
                    aria-label={`Enlarge ${title.toLowerCase()}`}
                >
                    <img src={url} alt={title} className="h-full w-full object-contain" />
                    <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-900/70 px-2 py-1 text-[11px] font-medium text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                        <ZoomIn size={12} /> Enlarge
                    </span>
                </button>
            ) : (
                <div className="flex flex-col items-center gap-1.5 px-4 text-center text-[var(--color-muted)]">
                    <ImageOff size={18} />
                    <p className="text-xs">
                        {failed ? "Could not load this photo." : missingText}
                    </p>
                </div>
            )}
        </div>
    );
}

/** Visual distance meter: green / amber / red zones with a marker. */
function MatchMeter({ score }: { score: number | null | undefined }) {
    const match = describeMatchScore(score);

    if (!match) {
        return (
            <p className="text-xs text-[var(--color-muted)]">No match score recorded</p>
        );
    }

    const SCALE = 60; // anything above 60% distance is pinned to the end
    const pos = (Math.min(match.percent, SCALE) / SCALE) * 100;

    return (
        <div className="space-y-1.5" title="Face distance — lower means a closer match">
            <div className="flex items-baseline justify-between text-xs">
                <span className={`font-semibold ${TONE_TEXT[match.tone]}`}>
                    {match.label}
                </span>
                <span className="tabular-nums text-[var(--color-muted)]">
                    {match.percent}% distance
                </span>
            </div>
            <div className="relative h-1.5 w-full">
                <div className="flex h-full w-full overflow-hidden rounded-full">
                    <div className="h-full bg-emerald-300" style={{ width: `${(15 / SCALE) * 100}%` }} />
                    <div className="h-full bg-amber-300" style={{ width: `${(20 / SCALE) * 100}%` }} />
                    <div className="h-full flex-1 bg-rose-300" />
                </div>
                <div
                    className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--color-ink)] ring-2 ring-white"
                    style={{ left: `${pos}%` }}
                />
            </div>
        </div>
    );
}

/** The enrolled (reference) face, shown beside each punch for comparison. */
function EnrolledCard({
    path,
    onZoom,
}: {
    path: string | null;
    onZoom: (target: ZoomTarget) => void;
}) {
    return (
        <figure className="flex flex-col overflow-hidden rounded-lg border border-[var(--color-line)] bg-white/70">
            <figcaption className="flex min-h-[44px] items-center gap-2 border-b border-[var(--color-line)] px-3.5 py-2">
                <ScanFace size={14} className="text-[var(--color-muted)]" />
                <span className="text-sm font-semibold text-[var(--color-ink)]">
                    Enrolled face
                </span>
                <span className="ml-auto text-[11px] text-[var(--color-muted)]">
                    Reference
                </span>
            </figcaption>
            <ImageBox
                title="Enrolled face"
                path={path}
                missingText="No enrollment photo on file."
                onZoom={onZoom}
            />
            <p className="px-3.5 py-3 text-xs leading-relaxed text-[var(--color-muted)]">
                Compare face shape, eyes, nose and hairline — not clothing or background.
            </p>
        </figure>
    );
}

/** One punch photo with its own match score, status and decision buttons. */
function PunchCard({
    title,
    timeLabel,
    path,
    punch,
    rejecting,
    note,
    onNote,
    onStartReject,
    onCancelReject,
    onVerify,
    onReject,
    pending,
    onZoom,
}: {
    title: string;
    timeLabel: string;
    path: string | null;
    punch: PunchData;
    rejecting: boolean;
    note: string;
    onNote: (v: string) => void;
    onStartReject: () => void;
    onCancelReject: () => void;
    onVerify: () => void;
    onReject: () => void;
    pending: boolean;
    onZoom: (target: ZoomTarget) => void;
}) {
    const status = punch?.review.status ?? null;
    const badge = STATUS_BADGE[status ?? "pending"];
    const canReview = Boolean(punch?.has_photo);

    // Once decided, hide the buttons behind a "Change" link
    const [editing, setEditing] = useState(false);
    useEffect(() => setEditing(false), [status]);

    const showDecision = canReview && (!status || editing || rejecting);
    const noteValid = note.trim().length >= 3;

    return (
        <figure className="flex flex-col overflow-hidden rounded-lg border border-[var(--color-line)] bg-white/70">
            <figcaption className="flex min-h-[44px] items-center justify-between gap-2 border-b border-[var(--color-line)] px-3.5 py-2">
                <span className="text-sm font-semibold text-[var(--color-ink)]">{title}</span>
                <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}
                >
                    {status === "verified" && <Check size={11} />}
                    {badge.label}
                </span>
            </figcaption>

            <ImageBox
                title={title}
                path={path}
                missingText={`No ${title.toLowerCase()} was saved for this log.`}
                onZoom={onZoom}
            />

            <div className="flex flex-1 flex-col gap-3 px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
                    <Clock size={12} />
                    <span>{timeLabel}</span>
                </div>

                {canReview && <MatchMeter score={punch?.face_match_score} />}

                {/* Existing decision (collapsed state) */}
                {status && !editing && !rejecting && (
                    <div
                        className={`rounded-md border px-2.5 py-2 text-xs ${status === "verified"
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                            : "border-rose-200 bg-rose-50/70 text-rose-800"
                            }`}
                    >
                        <div className="flex items-start justify-between gap-2">
                            <p className="flex items-center gap-1.5 font-semibold">
                                {status === "verified" ? <UserCheck size={13} /> : <ShieldX size={13} />}
                                {status === "verified" ? "Confirmed as the student" : "Marked as not the student"}
                            </p>
                            <button
                                type="button"
                                onClick={() => setEditing(true)}
                                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium opacity-80 transition hover:bg-white/70 hover:opacity-100"
                            >
                                <Pencil size={11} /> Change
                            </button>
                        </div>
                        {(punch?.review.verified_by || punch?.review.verified_at) && (
                            <p className="mt-0.5 opacity-80">
                                {[
                                    punch?.review.verified_by && `By ${punch.review.verified_by}`,
                                    punch?.review.verified_at && formatDateTime(punch.review.verified_at),
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </p>
                        )}
                        {punch?.review.note && (
                            <p className="mt-1 whitespace-pre-wrap">{punch.review.note}</p>
                        )}
                    </div>
                )}

                {!canReview && (
                    <p className="text-xs text-[var(--color-muted)]">
                        Nothing to review for this punch.
                    </p>
                )}

                {/* Decision area — pinned to the bottom so both cards line up */}
                {showDecision && (
                    <div className="mt-auto space-y-2 pt-1">
                        {rejecting ? (
                            <>
                                <p className="text-xs font-medium text-[var(--color-ink)]">
                                    Why isn't this the student?
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {REJECT_REASONS.map((r) => (
                                        <button
                                            key={r}
                                            type="button"
                                            onClick={() => onNote(r)}
                                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${note === r
                                                ? "border-rose-300 bg-rose-50 text-rose-700"
                                                : "border-[var(--color-line)] bg-white text-[var(--color-muted)] hover:border-rose-200 hover:text-rose-700"
                                                }`}
                                        >
                                            {r}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    value={note}
                                    onChange={(e) => onNote(e.target.value)}
                                    rows={2}
                                    maxLength={500}
                                    autoFocus
                                    placeholder="Or describe what looks wrong…"
                                    className="w-full resize-none rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={onCancelReject}
                                        disabled={pending}
                                        className="h-10 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-[var(--color-muted)] transition hover:bg-slate-100 hover:text-[var(--color-ink)] disabled:opacity-50"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        disabled={pending || !noteValid}
                                        onClick={onReject}
                                        className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {pending ? <Loader2 size={15} className="animate-spin" /> : <ShieldX size={15} />}
                                        Reject
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="text-xs font-medium text-[var(--color-ink)]">
                                    Is this the student?
                                </p>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={onStartReject}
                                        disabled={pending}
                                        className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-line)] bg-white px-3 text-sm font-semibold text-rose-600 transition hover:border-rose-200 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-200 disabled:opacity-50"
                                    >
                                        <X size={15} /> Not them
                                    </button>
                                    <button
                                        type="button"
                                        disabled={pending}
                                        onClick={onVerify}
                                        className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-50"
                                    >
                                        {pending ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                                        It's them
                                    </button>
                                </div>
                                {editing && (
                                    <button
                                        type="button"
                                        onClick={() => setEditing(false)}
                                        className="w-full text-center text-[11px] font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                                    >
                                        Keep current decision
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                )}
            </div>
        </figure>
    );
}

export const FaceVerificationModal = ({
    timeLogId,
    visible,
    onClose,
}: {
    timeLogId: number | null;
    visible: boolean;
    onClose: () => void;
}) => {
    const { data, isLoading, isError, error, refetch } = useFaceReview(timeLogId, visible);
    const submit = useSubmitFaceReview(timeLogId);

    // Only one punch can be in "reject" mode at a time
    const [rejectSession, setRejectSession] = useState<Session | null>(null);
    const [note, setNote] = useState("");
    const [zoom, setZoom] = useState<ZoomTarget>(null);

    const punchInId = data?.punches?.time_in?.id;
    const punchOutId = data?.punches?.time_out?.id;

    // Start clean for every time log, and when a punch photo is replaced
    useEffect(() => {
        setRejectSession(null);
        setNote("");
        setZoom(null);
    }, [timeLogId, visible, punchInId, punchOutId]);

    // Esc peels back one layer at a time: zoom → reject form → modal
    useEffect(() => {
        if (!visible) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            if (zoom) setZoom(null);
            else if (rejectSession) {
                setRejectSession(null);
                setNote("");
            } else onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [visible, onClose, zoom, rejectSession]);

    const punchIn: PunchData = data?.punches?.time_in ?? null;
    const punchOut: PunchData = data?.punches?.time_out ?? null;

    const pathFor = (type: "in" | "out", punch: PunchData) =>
        // The photo id in the URL makes a replaced photo load again
        timeLogId !== null && punch?.has_photo
            ? `/time-logs/${timeLogId}/photo/${type}?v=${punch.id}`
            : null;

    const enrolledPath =
        timeLogId !== null && data?.has_enrolled_photo
            ? `/time-logs/${timeLogId}/enrolled-photo`
            : null;

    const noPhotosAtAll =
        !data?.has_enrolled_photo && !punchIn?.has_photo && !punchOut?.has_photo;

    const pendingSession: Session | null = submit.isPending
        ? ((submit.variables as { session?: Session } | undefined)?.session ?? null)
        : null;

    const verify = (session: Session) => submit.mutate({ session, status: "verified" });

    const reject = (session: Session) =>
        submit.mutate(
            { session, status: "rejected", note: note.trim() },
            {
                onSuccess: () => {
                    setRejectSession(null);
                    setNote("");
                },
            }
        );

    const startReject = (session: Session) => {
        setRejectSession(session);
        setNote("");
    };
    const cancelReject = () => {
        setRejectSession(null);
        setNote("");
    };

    const reviewable = [punchIn, punchOut].filter((p) => p?.has_photo);
    const reviewed = reviewable.filter((p) => p?.review.status);
    const allDone = reviewable.length > 0 && reviewed.length === reviewable.length;

    const overall = data?.review_status as ReviewStatus | undefined;

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4"
                    onClick={onClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.98, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98, y: 8 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        onClick={(e) => e.stopPropagation()}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Face verification"
                        className="relative flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-paper,#FAF9F5)] shadow-2xl"
                    >
                        {/* Header */}
                        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--color-line)] px-6 py-4">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <h2
                                        className="truncate text-xl font-semibold text-[var(--color-ink)]"
                                        style={{ fontFamily: '"Source Serif 4", Georgia, serif' }}
                                    >
                                        {data ? data.student.name : "Face verification"}
                                    </h2>
                                    {data && (
                                        <span
                                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[overall ?? "pending"].cls}`}
                                        >
                                            {STATUS_BADGE[overall ?? "pending"].label}
                                        </span>
                                    )}
                                </div>
                                <p className="mt-1 text-xs text-[var(--color-muted)]">
                                    {data?.student.student_number
                                        ? `${data.student.student_number} · `
                                        : ""}
                                    Compare the enrolled face with each punch photo
                                </p>
                            </div>
                            <button
                                onClick={onClose}
                                aria-label="Close"
                                className="shrink-0 rounded-md p-1.5 text-[var(--color-muted)] transition hover:bg-slate-100 hover:text-[var(--color-ink)]"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="min-h-0 flex-1 overflow-y-auto">
                            {isLoading && (
                                <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
                                    <Loader2 size={20} className="animate-spin text-[var(--color-muted)]" />
                                    <p className="text-xs text-[var(--color-muted)]">Loading photos…</p>
                                </div>
                            )}

                            {isError && (
                                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                                    <AlertCircle size={20} className="text-rose-500" />
                                    <p className="text-xs text-[var(--color-muted)]">
                                        {error instanceof Error ? error.message : "Could not load the face photos."}
                                    </p>
                                    <button
                                        onClick={() => refetch()}
                                        className="text-xs font-medium text-[var(--color-ink)] underline"
                                    >
                                        Try again
                                    </button>
                                </div>
                            )}

                            {data && !isLoading && !isError && (
                                <div className="space-y-4 px-6 py-5">
                                    {noPhotosAtAll ? (
                                        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--color-line)] bg-white/50 px-6 py-10 text-center">
                                            <ScanFace size={22} className="text-[var(--color-muted)]" />
                                            <p className="text-sm font-medium text-[var(--color-ink)]">No photos to compare</p>
                                            <p className="max-w-sm text-xs leading-relaxed text-[var(--color-muted)]">
                                                This student has no enrollment photo, and no punch photo was
                                                saved for this log. Photos are only kept for punches made after
                                                this feature was added.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
                                            <EnrolledCard path={enrolledPath} onZoom={setZoom} />

                                            <PunchCard
                                                title="Time in photo"
                                                timeLabel={formatDateTime(data.time_in)}
                                                path={pathFor("in", punchIn)}
                                                punch={punchIn}
                                                rejecting={rejectSession === "time_in"}
                                                note={note}
                                                onNote={setNote}
                                                onStartReject={() => startReject("time_in")}
                                                onCancelReject={cancelReject}
                                                onVerify={() => verify("time_in")}
                                                onReject={() => reject("time_in")}
                                                pending={pendingSession === "time_in"}
                                                onZoom={setZoom}
                                            />

                                            <PunchCard
                                                title="Time out photo"
                                                timeLabel={data.time_out ? formatDateTime(data.time_out) : "Not timed out yet"}
                                                path={pathFor("out", punchOut)}
                                                punch={punchOut}
                                                rejecting={rejectSession === "time_out"}
                                                note={note}
                                                onNote={setNote}
                                                onStartReject={() => startReject("time_out")}
                                                onCancelReject={cancelReject}
                                                onVerify={() => verify("time_out")}
                                                onReject={() => reject("time_out")}
                                                pending={pendingSession === "time_out"}
                                                onZoom={setZoom}
                                            />
                                        </div>
                                    )}

                                    {submit.isError && (
                                        <div className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                                            <AlertCircle size={14} />
                                            {submit.error instanceof Error
                                                ? submit.error.message
                                                : "Could not save your decision. Try again."}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Footer: progress + done */}
                        {data && !isLoading && !isError && !noPhotosAtAll && (
                            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--color-line)] px-6 py-3">
                                <p className="text-xs text-[var(--color-muted)]">
                                    {reviewable.length === 0
                                        ? "No punch photos to review."
                                        : allDone
                                            ? "All punch photos reviewed."
                                            : `${reviewed.length} of ${reviewable.length} punch photo${reviewable.length > 1 ? "s" : ""} reviewed`}
                                </p>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className={`h-9 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition ${allDone
                                        ? "bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-hover)]"
                                        : "border border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-slate-50"
                                        }`}
                                >
                                    {allDone ? "Done" : "Close"}
                                </button>
                            </div>
                        )}

                        {/* Zoomed photo */}
                        <AnimatePresence>
                            {zoom && (
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.12 }}
                                    onClick={() => setZoom(null)}
                                    className="absolute inset-0 z-10 flex cursor-zoom-out flex-col items-center justify-center gap-3 bg-slate-950/90 p-6"
                                >
                                    <img src={zoom.url} alt={zoom.title} className="max-h-[80%] max-w-full rounded-md object-contain" />
                                    <p className="text-xs text-white/70">{zoom.title} · click or press Esc to close</p>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};