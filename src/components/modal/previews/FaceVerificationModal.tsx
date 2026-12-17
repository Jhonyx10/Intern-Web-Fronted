import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
    X,
    Loader2,
    ImageOff,
    ScanFace,
    Check,
    ShieldX,
    ZoomIn,
    AlertTriangle,
    Clock,
} from "lucide-react";
import { useReviewStudentFace, type FaceEnrollment } from "@/lib/queries/students";

/** Quick reasons so the coordinator rarely has to type. */
const REJECT_REASONS = [
    "Face not clearly visible",
    "Mask, sunglasses or cap",
    "Photo of a photo or screen",
    "Too dark or blurry",
    "Duplicate of another student",
];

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

export const FaceEnrollmentPreviewModal = ({
    profile,
    onClose,
}: {
    /** null = closed */
    profile: FaceEnrollment | null;
    onClose: () => void;
}) => {
    const review = useReviewStudentFace();

    const [rejecting, setRejecting] = useState(false);
    const [note, setNote] = useState("");
    const [zoom, setZoom] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);

    // Start clean for every profile
    useEffect(() => {
        setRejecting(false);
        setNote("");
        setZoom(false);
        setImgFailed(false);
        review.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profile?.id]);

    // Esc peels back one layer at a time: zoom → reject form → modal
    useEffect(() => {
        if (!profile) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            if (zoom) setZoom(false);
            else if (rejecting) {
                setRejecting(false);
                setNote("");
            } else onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [profile, onClose, zoom, rejecting]);

    const student = profile?.student;
    const dup = profile?.possible_duplicate ?? null;
    const studentId = student?.id ?? null;
    const showPhoto = Boolean(profile?.photo_url) && !imgFailed;

    const noteValid = note.trim().length >= 3;
    const pendingStatus = review.isPending
        ? (review.variables?.status ?? null)
        : null;

    const decide = (status: "approved" | "rejected") => {
        if (studentId === null) return;
        review.mutate(
            {
                id: studentId,
                status,
                remarks: status === "rejected" ? note.trim() : null,
            },
            { onSuccess: onClose }
        );
    };

    return (
        <AnimatePresence>
            {profile && (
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
                        aria-label="Verify enrolled face"
                        className="relative flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-paper,#FAF9F5)] shadow-2xl"
                    >
                        {/* Header */}
                        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--color-line)] px-6 py-4">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <h2
                                        className="truncate text-xl font-semibold text-[var(--color-ink)]"
                                        style={{ fontFamily: '"Source Serif 4", Georgia, serif' }}
                                    >
                                        {student?.name ?? "Unnamed student"}
                                    </h2>
                                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                        Not reviewed
                                    </span>
                                </div>
                                <p className="mt-1 text-xs text-[var(--color-muted)]">
                                    {[student?.student_number, student?.course, student?.section_code ?? student?.section]
                                        .filter(Boolean)
                                        .join(" · ") || "No section"}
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
                            <div className="grid grid-cols-1 gap-4 px-6 py-5 md:grid-cols-2">
                                {/* Enrolled face */}
                                <figure className="flex flex-col overflow-hidden rounded-lg border border-[var(--color-line)] bg-white/70">
                                    <figcaption className="flex min-h-[44px] items-center gap-2 border-b border-[var(--color-line)] px-3.5 py-2">
                                        <ScanFace size={14} className="text-[var(--color-muted)]" />
                                        <span className="text-sm font-semibold text-[var(--color-ink)]">
                                            Enrolled face
                                        </span>
                                        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
                                            <Clock size={11} /> {formatDateTime(profile.enrolled_at)}
                                        </span>
                                    </figcaption>

                                    <div className="relative flex aspect-[4/5] max-h-[50vh] w-full items-center justify-center bg-slate-100">
                                        {showPhoto ? (
                                            <button
                                                type="button"
                                                onClick={() => setZoom(true)}
                                                aria-label="Enlarge enrolled face"
                                                className="group relative h-full w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]"
                                            >
                                                <img
                                                    src={profile.photo_url!}
                                                    alt="Enrolled face"
                                                    onError={() => setImgFailed(true)}
                                                    className="h-full w-full object-contain"
                                                />
                                                <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-900/70 px-2 py-1 text-[11px] font-medium text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                                                    <ZoomIn size={12} /> Enlarge
                                                </span>
                                            </button>
                                        ) : (
                                            <div className="flex flex-col items-center gap-1.5 px-4 text-center text-[var(--color-muted)]">
                                                <ImageOff size={18} />
                                                <p className="text-xs">
                                                    {imgFailed
                                                        ? "Could not load this photo."
                                                        : "No enrollment photo on file."}
                                                </p>
                                            </div>
                                        )}
                                    </div>

                                    <p className="px-3.5 py-3 text-xs leading-relaxed text-[var(--color-muted)]">
                                        Check that the face is clear, front-facing and looks like a real person, not
                                        a photo of a photo or screen.
                                    </p>
                                </figure>

                                {/* Decision */}
                                <div className="flex flex-col gap-3">
                                    {dup ? (
                                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs text-amber-900">
                                            <p className="flex items-center gap-1.5 text-sm font-semibold">
                                                <AlertTriangle size={14} /> Possible duplicate
                                            </p>
                                            <p className="mt-1.5">
                                                This face is close to{" "}
                                                <Link
                                                    to={`/students/${dup.student_id}`}
                                                    className="font-semibold underline"
                                                >
                                                    {dup.name ?? "another student"}
                                                </Link>
                                                {dup.student_number ? ` (${dup.student_number})` : ""}.
                                            </p>
                                            <p className="mt-1 opacity-80">
                                                {[
                                                    dup.distance !== null &&
                                                    `${Math.round(dup.distance * 100)}% distance`,
                                                    dup.is_active === false && "inactive student",
                                                    dup.scope,
                                                ]
                                                    .filter(Boolean)
                                                    .join(" · ")}
                                            </p>
                                            <p className="mt-2 opacity-80">
                                                Lower distance means a closer match. Open their profile to compare
                                                before approving.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="rounded-lg border border-[var(--color-line)] bg-white/70 px-3.5 py-3 text-xs text-[var(--color-muted)]">
                                            No similar face was found among other students.
                                        </div>
                                    )}

                                    <div className="mt-auto space-y-2 rounded-lg border border-[var(--color-line)] bg-white/70 px-3.5 py-3">
                                        {rejecting ? (
                                            <>
                                                <p className="text-xs font-medium text-[var(--color-ink)]">
                                                    Why is this photo not accepted?
                                                </p>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {REJECT_REASONS.map((r) => (
                                                        <button
                                                            key={r}
                                                            type="button"
                                                            onClick={() => setNote(r)}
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
                                                    onChange={(e) => setNote(e.target.value)}
                                                    rows={2}
                                                    maxLength={500}
                                                    autoFocus
                                                    placeholder="Or describe what looks wrong…"
                                                    className="w-full resize-none rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
                                                />
                                                <div className="grid grid-cols-2 gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setRejecting(false);
                                                            setNote("");
                                                        }}
                                                        disabled={review.isPending}
                                                        className="h-10 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-[var(--color-muted)] transition hover:bg-slate-100 hover:text-[var(--color-ink)] disabled:opacity-50"
                                                    >
                                                        Cancel
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={review.isPending || !noteValid || studentId === null}
                                                        onClick={() => decide("rejected")}
                                                        className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                                                    >
                                                        {pendingStatus === "rejected" ? (
                                                            <Loader2 size={15} className="animate-spin" />
                                                        ) : (
                                                            <ShieldX size={15} />
                                                        )}
                                                        Reject
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <>
                                                <p className="text-xs font-medium text-[var(--color-ink)]">
                                                    Is this a valid enrollment photo?
                                                </p>
                                                <div className="grid grid-cols-2 gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setRejecting(true)}
                                                        disabled={review.isPending || studentId === null}
                                                        className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-line)] bg-white px-3 text-sm font-semibold text-rose-600 transition hover:border-rose-200 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-200 disabled:opacity-50"
                                                    >
                                                        <X size={15} /> Reject
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={review.isPending || studentId === null || !showPhoto}
                                                        onClick={() => decide("approved")}
                                                        className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-50"
                                                    >
                                                        {pendingStatus === "approved" ? (
                                                            <Loader2 size={15} className="animate-spin" />
                                                        ) : (
                                                            <Check size={15} />
                                                        )}
                                                        Approve
                                                    </button>
                                                </div>
                                            </>
                                        )}

                                        {review.isError && (
                                            <p className="flex items-center gap-1.5 text-xs text-rose-700">
                                                <AlertTriangle size={13} />
                                                {review.error instanceof Error
                                                    ? review.error.message
                                                    : "Could not save your decision. Try again."}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Zoomed photo */}
                        <AnimatePresence>
                            {zoom && profile.photo_url && (
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.12 }}
                                    onClick={() => setZoom(false)}
                                    className="absolute inset-0 z-10 flex cursor-zoom-out flex-col items-center justify-center gap-3 bg-slate-950/90 p-6"
                                >
                                    <img
                                        src={profile.photo_url}
                                        alt="Enrolled face"
                                        className="max-h-[80%] max-w-full rounded-md object-contain"
                                    />
                                    <p className="text-xs text-white/70">
                                        Enrolled face · click or press Esc to close
                                    </p>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};