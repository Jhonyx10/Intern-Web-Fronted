import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, ImageOff, Loader2, ScanFace, X, XCircle } from 'lucide-react'
import { useReviewStudentFace, type StudentFaceInfo } from '@/lib/queries/students'

const STATUS = {
    pending: { label: 'Awaiting review', style: 'bg-amber-50 text-amber-700 border-amber-200' },
    approved: { label: 'Validated', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    rejected: { label: 'Rejected', style: 'bg-rose-50 text-rose-700 border-rose-200' },
} as const

const fmt = (v?: string | null) =>
    v
        ? new Date(v).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        })
        : '--'

export function StudentFaceModal({
    open,
    onClose,
    studentId,
    studentName,
    face,
    canReview,
}: {
    open: boolean
    onClose: () => void
    studentId: number
    studentName: string
    face: StudentFaceInfo | null
    canReview: boolean
}) {
    const review = useReviewStudentFace()
    const [rejecting, setRejecting] = useState(false)
    const [remarks, setRemarks] = useState('')
    const [imgFailed, setImgFailed] = useState(false)
    const busy = review.isPending

    const reset = () => {
        setRejecting(false)
        setRemarks('')
    }
    const close = () => {
        if (busy) return
        reset()
        onClose()
    }

    useEffect(() => setImgFailed(false), [face?.url])

    // Esc closes (never mid-save)
    useEffect(() => {
        if (!open) return
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    })

    const submit = (status: 'approved' | 'rejected') =>
        review.mutate(
            { id: studentId, status, remarks: status === 'rejected' ? remarks.trim() : null },
            {
                onSuccess: () => {
                    reset()
                    onClose()
                },
            },
        )

    const status = face ? STATUS[face.review_status] : null

    return (
        <AnimatePresence>
            {open && (
                <motion.div
                    key="face-modal-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
                    onClick={close}
                >
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Enrolled face"
                        initial={{ opacity: 0, scale: 0.98, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98, y: 8 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        onClick={(e) => e.stopPropagation()}
                        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]"
                    >
                        {/* Header */}
                        <div className="flex items-center gap-3 border-b border-[var(--color-line)] px-5 py-4">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent)]/10 text-[var(--color-accent)]">
                                <ScanFace size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                                <h2 className="text-base font-semibold text-[var(--color-ink)]">Enrolled face</h2>
                                <p className="truncate text-xs text-[var(--color-muted)]">{studentName}</p>
                            </div>
                            <button
                                type="button"
                                onClick={close}
                                disabled={busy}
                                aria-label="Close"
                                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
                            {!face ? (
                                <div className="py-10 text-center">
                                    <ScanFace className="mx-auto mb-2 text-slate-300" size={34} />
                                    <p className="text-sm font-medium text-[var(--color-ink)]">No face enrolled</p>
                                    <p className="mt-1 text-xs text-[var(--color-muted)]">
                                        This intern hasn't enrolled a face yet.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <div className="mx-auto flex aspect-square w-full max-w-xs items-center justify-center overflow-hidden rounded-xl border border-[var(--color-line)] bg-slate-50">
                                        {face.url && !imgFailed ? (
                                            <img
                                                src={face.url}
                                                alt={`Enrolled face of ${studentName}`}
                                                onError={() => setImgFailed(true)}
                                                className="h-full w-full object-contain"
                                            />
                                        ) : (
                                            <div className="flex flex-col items-center gap-1.5 px-6 text-center text-xs text-[var(--color-muted)]">
                                                <ImageOff size={26} className="text-slate-300" />
                                                Image unavailable. Reload the page to get a fresh link.
                                            </div>
                                        )}
                                    </div>

                                    <dl className="space-y-2 text-xs">
                                        <div className="flex items-center justify-between">
                                            <dt className="text-[var(--color-muted)]">Status</dt>
                                            <dd>
                                                <span
                                                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${status!.style}`}
                                                >
                                                    {status!.label}
                                                </span>
                                            </dd>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <dt className="text-[var(--color-muted)]">Enrolled</dt>
                                            <dd className="font-medium text-[var(--color-ink)]">{fmt(face.enrolled_at)}</dd>
                                        </div>
                                        {face.reviewed_at && (
                                            <div className="flex items-center justify-between">
                                                <dt className="text-[var(--color-muted)]">Reviewed</dt>
                                                <dd className="text-right font-medium text-[var(--color-ink)]">
                                                    {fmt(face.reviewed_at)}
                                                    {face.reviewed_by ? ` · ${face.reviewed_by}` : ''}
                                                </dd>
                                            </div>
                                        )}
                                        {face.review_status === 'rejected' && face.review_remarks && (
                                            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                                                {face.review_remarks}
                                            </div>
                                        )}
                                    </dl>

                                    {canReview && rejecting && (
                                        <label className="flex flex-col gap-1.5 text-sm">
                                            <span className="font-medium text-[var(--color-ink)]">Reason for rejecting</span>
                                            <textarea
                                                value={remarks}
                                                onChange={(e) => setRemarks(e.target.value)}
                                                maxLength={1000}
                                                rows={3}
                                                autoFocus
                                                placeholder="e.g. Face is covered or the photo is too dark"
                                                className="resize-none rounded-xl border border-[var(--color-line)] px-3 py-2.5 text-sm outline-none transition focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                                            />
                                        </label>
                                    )}
                                </>
                            )}
                        </div>

                        {/* Footer */}
                        {face && canReview && face.review_status !== 'approved' && (
                            <div className="flex justify-end gap-2 border-t border-[var(--color-line)] bg-slate-50/60 px-5 py-3.5">
                                {rejecting ? (
                                    <>
                                        <button
                                            type="button"
                                            onClick={reset}
                                            disabled={busy}
                                            className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-2 text-xs font-semibold text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                                        >
                                            Back
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => submit('rejected')}
                                            disabled={busy || !remarks.trim()}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                            {busy ? <Loader2 size={13} className="animate-spin" /> : <XCircle size={13} />}
                                            Confirm rejection
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => setRejecting(true)}
                                            disabled={busy}
                                            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                                        >
                                            <XCircle size={13} /> Reject
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => submit('approved')}
                                            disabled={busy}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                            {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                                            Validate face
                                        </button>
                                    </>
                                )}
                            </div>
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}