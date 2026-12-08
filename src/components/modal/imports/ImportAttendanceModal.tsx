import { useEffect, useState } from 'react'
import {
    Upload,
    X,
    AlertCircle,
    CheckCircle2,
    FileSpreadsheet,
    FileUp,
    Loader2,
    ShieldCheck,
    ChevronDown,
    Info,
} from 'lucide-react'
import { useImportAttendance } from '@/lib/queries/attendance'
import { useQueryClient } from '@tanstack/react-query'

// Keep in step with the server: MAX_FILES and PHP's default post_max_size (8M)
const MAX_FILES = 20
const MAX_TOTAL_BYTES = 7.5 * 1024 * 1024

type StatusKey = 'new' | 'replace' | 'unchanged' | 'protected'

const STATUS: Record<StatusKey, { label: string; hint: string; style: string; tile: string; dot: string }> = {
    new: {
        label: 'New',
        hint: 'Will be added',
        style: 'bg-emerald-100 text-emerald-800',
        tile: 'border-emerald-200 bg-emerald-50/60',
        dot: 'bg-emerald-500',
    },
    replace: {
        label: 'Will replace',
        hint: 'Overwrites an earlier import',
        style: 'bg-amber-100 text-amber-800',
        tile: 'border-amber-200 bg-amber-50/60',
        dot: 'bg-amber-500',
    },
    unchanged: {
        label: 'Unchanged',
        hint: 'Already saved, skipped',
        style: 'bg-slate-100 text-slate-600',
        tile: 'border-slate-200 bg-slate-50',
        dot: 'bg-slate-400',
    },
    protected: {
        label: 'Protected',
        hint: 'Recorded in the app, skipped',
        style: 'bg-rose-100 text-rose-800',
        tile: 'border-rose-200 bg-rose-50/60',
        dot: 'bg-rose-500',
    },
}

const STATUS_KEYS = Object.keys(STATUS) as StatusKey[]

// "2026-11-02 08:00" -> "08:00"
const timeOf = (v: string | null) => v?.slice(11) ?? '—'

const errorMessage = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback)

const fmtSize = (bytes: number) =>
    bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`

// Accepted by extension (browsers and WPS report odd MIME types for spreadsheets)
const isSheet = (f: File) => /\.(csv|xlsx)$/i.test(f.name)

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const skippedMessage = (count: number) =>
    `Skipped ${plural(count, 'file')} that ${count === 1 ? "isn't" : "aren't"} CSV or Excel (.xlsx).`

export default function ImportAttendanceModal({
    open,
    token,
    onImported,
    onClose,
}: {
    open: boolean
    token?: string | null
    /** Called after a successful import with the span of imported dates (YYYY-MM-DD) */
    onImported?: (range: { from: string; to: string }) => void
    onClose: () => void
}) {
    const { preview, commit } = useImportAttendance(token)
    const queryClient = useQueryClient()
    const [files, setFiles] = useState<File[]>([])
    const [limitError, setLimitError] = useState<string | null>(null)
    const [saved, setSaved] = useState<number | null>(null)
    // Holds the token that was ticked, so a new preview with different replacements unticks the box
    const [confirmedToken, setConfirmedToken] = useState('')
    const [dragging, setDragging] = useState(false)
    const [statusFilter, setStatusFilter] = useState<StatusKey | 'all'>('all')
    const [showFormats, setShowFormats] = useState(false)

    const result = preview.data ?? null
    const failure = limitError ?? (preview.isError
        ? errorMessage(preview.error, 'Could not read the files.')
        : commit.isError
            ? errorMessage(commit.error, 'Import failed. Nothing was saved.')
            : null)

    const reset = () => {
        setFiles([])
        setLimitError(null)
        setSaved(null)
        setConfirmedToken('')
        setStatusFilter('all')
        setDragging(false)
        preview.reset()
        commit.reset()
    }
    const close = () => {
        if (commit.isPending) return
        reset()
        onClose()
    }

    // Esc closes (but never mid-import)
    useEffect(() => {
        if (!open) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') close()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    })

    if (!open) return null

    // Any change to the list re-checks all files together (catches duplicates across files)
    const check = (next: File[]) => {
        setFiles(next)
        setLimitError(null)
        setConfirmedToken('')
        setStatusFilter('all')
        preview.reset()
        commit.reset()
        if (next.length) preview.mutate(next)
    }

    const addFiles = (picked: File[]) => {
        if (!picked.length) return
        const accepted = picked.filter(isSheet)
        const skipped = picked.length - accepted.length
        if (skipped > 0) {
            setLimitError(
                accepted.length
                    ? skippedMessage(skipped)
                    : 'Only .csv or .xlsx files can be imported.',
            )
            if (!accepted.length) return
        }
        // Picking a file with the same name replaces it, e.g. after fixing its rows
        const names = new Set(accepted.map((f) => f.name))
        const next = [...files.filter((f) => !names.has(f.name)), ...accepted]

        if (next.length > MAX_FILES) {
            setLimitError(`You can import up to ${MAX_FILES} files at a time.`)
            return
        }
        if (next.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL_BYTES) {
            setLimitError('These files are too large to upload together. Import them in smaller batches.')
            return
        }
        check(next)
        if (skipped > 0) setLimitError(skippedMessage(skipped))
    }

    const removeFile = (name: string) => check(files.filter((f) => f.name !== name))

    const countOf = (status: StatusKey) => result?.rows.filter((r) => r.status === status).length ?? 0
    const replaceCount = countOf('replace')
    const writeCount = countOf('new') + replaceCount
    const confirmed = replaceCount === 0 || confirmedToken === result?.replace_token
    const errorCount = result?.errors.length ?? 0

    const canSave = files.length > 0 && !!result && errorCount === 0 && writeCount > 0 && confirmed && saved === null

    const save = () =>
        commit.mutate(
            { files, replaceToken: replaceCount > 0 ? confirmedToken : undefined },
            {
                onSuccess: (d) => {
                    setSaved(d.saved)
                    queryClient.invalidateQueries({
                        predicate: (q) => q.queryKey[0] === 'students' || q.queryKey[0] === 'student',
                    })
                    onImported?.({ from: d.date_from, to: d.date_to })
                },
                // Saved logs may have changed, so check again and ask for confirmation again
                onError: () => {
                    setConfirmedToken('')
                    preview.mutate(files)
                },
            },
        )

    const totalBytes = files.reduce((s, f) => s + f.size, 0)
    const busy = commit.isPending
    const rows = result?.rows ?? []
    const visibleRows = statusFilter === 'all' ? rows : rows.filter((r) => r.status === statusFilter)

    // Tells the user exactly why Import is disabled
    const footerHint = !files.length
        ? 'Add at least one CSV or Excel file to start.'
        : preview.isPending
            ? 'Checking your files…'
            : !result
                ? failure ? 'Fix the problem above, then try again.' : ''
                : errorCount > 0
                    ? `Fix ${plural(errorCount, 'row error')} and choose the corrected file again.`
                    : writeCount === 0
                        ? 'Nothing new to import.'
                        : !confirmed
                            ? 'Confirm the replacements above to continue.'
                            : `${plural(writeCount, 'record')} will be saved.`

    const hintTone = canSave ? 'text-emerald-700' : errorCount > 0 || (!confirmed && result) ? 'text-amber-700' : 'text-[var(--color-muted)]'

    const onDrop = (e: React.DragEvent) => {
        e.preventDefault()
        setDragging(false)
        if (busy) return
        addFiles(Array.from(e.dataTransfer.files ?? []))
    }

    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Import attendance">
            <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-2xl">
                {/* Header */}
                <div className="flex items-center gap-3 border-b border-[var(--color-line)] px-6 py-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent)]/10 text-[var(--color-accent)]">
                        <FileUp size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-base font-semibold text-[var(--color-ink)]">Import attendance</h2>
                        <p className="text-xs text-[var(--color-muted)]">Bring paper DTRs into the system from CSV or Excel files</p>
                    </div>
                    <button
                        type="button"
                        onClick={close}
                        disabled={busy}
                        aria-label="Close"
                        className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
                    >
                        <X size={17} />
                    </button>
                </div>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                    {/* ── Success ── */}
                    {saved !== null ? (
                        <div className="flex flex-col items-center px-4 py-10 text-center">
                            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                                <CheckCircle2 size={28} />
                            </span>
                            <p className="text-lg font-semibold text-[var(--color-ink)]">
                                {plural(saved, 'attendance record')} imported
                            </p>
                            {commit.data && (
                                <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs font-medium">
                                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">Replaced: {commit.data.replaced}</span>
                                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">Unchanged: {commit.data.unchanged}</span>
                                    <span className="rounded-full bg-rose-100 px-2.5 py-1 text-rose-800">Protected: {commit.data.protected}</span>
                                </div>
                            )}
                            <p className="mt-3 text-xs text-[var(--color-muted)]">
                                The attendance list now shows the imported dates.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* ── How it works (full when empty, collapsible once files are added) ── */}
                            {files.length === 0 ? (
                                <ol className="grid gap-3 sm:grid-cols-3">
                                    {[
                                        {
                                            title: 'Fill in the DTR',
                                            body: (
                                                <>
                                                    Use the DTR template (.xlsx or .csv) with <b>Student Number</b> and <b>Period</b> (e.g. November 2026).
                                                </>
                                            ),
                                        },
                                        {
                                            title: 'Or use a simple sheet',
                                            body: (
                                                <>
                                                    Columns: <code className="rounded bg-slate-100 px-1 text-[11px]">student_number, date, time_in, time_out</code>
                                                </>
                                            ),
                                        },
                                        {
                                            title: 'Review, then import',
                                            body: <>You'll see every row first. Nothing is saved until you click Import.</>,
                                        },
                                    ].map((s, i) => (
                                        <li key={s.title} className="flex gap-3 rounded-xl border border-[var(--color-line)] bg-slate-50/60 p-3.5">
                                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-[11px] font-bold text-white">
                                                {i + 1}
                                            </span>
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-[var(--color-ink)]">{s.title}</p>
                                                <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-muted)]">{s.body}</p>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            ) : (
                                <div>
                                    <button
                                        type="button"
                                        onClick={() => setShowFormats((v) => !v)}
                                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                                    >
                                        <Info size={13} /> Accepted formats
                                        <ChevronDown size={13} className={`transition ${showFormats ? 'rotate-180' : ''}`} />
                                    </button>
                                    {showFormats && (
                                        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-[var(--color-muted)]">
                                            .csv or .xlsx files (the first sheet is read). Use the DTR template (with <b>Student Number</b> and <b>Period</b>) or a sheet with{' '}
                                            <b>student_number, date, time_in, time_out</b>. Students are matched by student number.
                                        </p>
                                    )}
                                </div>
                            )}

                            {/* ── Drop zone ── */}
                            <label
                                onDragOver={(e) => {
                                    e.preventDefault()
                                    if (!busy) setDragging(true)
                                }}
                                onDragLeave={() => setDragging(false)}
                                onDrop={onDrop}
                                className={`flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed text-center transition ${files.length ? 'gap-3 px-4 py-3.5' : 'flex-col gap-2 px-6 py-9'
                                    } ${busy
                                        ? 'cursor-not-allowed border-[var(--color-line)] opacity-50'
                                        : dragging
                                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                                            : 'border-[var(--color-line)] hover:border-[var(--color-accent)]/50 hover:bg-slate-50/70'
                                    }`}
                            >
                                <span
                                    className={`flex items-center justify-center rounded-full transition ${files.length ? 'h-8 w-8' : 'h-12 w-12'} ${dragging ? 'bg-[var(--color-accent)] text-white' : 'bg-[var(--color-accent)]/10 text-[var(--color-accent)]'
                                        }`}
                                >
                                    <Upload size={files.length ? 15 : 20} />
                                </span>
                                <div className={files.length ? 'text-left' : ''}>
                                    <p className="text-sm font-semibold text-[var(--color-ink)]">
                                        {dragging
                                            ? 'Drop to add'
                                            : files.length
                                                ? 'Add more files'
                                                : (
                                                    <>
                                                        Drop CSV or Excel files here or <span className="text-[var(--color-accent)] underline underline-offset-2">browse</span>
                                                    </>
                                                )}
                                    </p>
                                    <p className="text-xs text-[var(--color-muted)]">
                                        .csv or .xlsx · Up to {MAX_FILES} files · 7.5 MB total · same file name replaces the old one
                                    </p>
                                </div>
                                <input
                                    type="file"
                                    accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                    multiple
                                    disabled={busy}
                                    className="sr-only"
                                    onChange={(e) => {
                                        addFiles(Array.from(e.target.files ?? []))
                                        e.target.value = '' // lets the same file be picked again
                                    }}
                                />
                            </label>

                            {/* ── Selected files ── */}
                            {files.length > 0 && (
                                <div>
                                    <div className="mb-2 flex items-center justify-between text-xs text-[var(--color-muted)]">
                                        <span className="font-medium">
                                            {plural(files.length, 'file')} · {fmtSize(totalBytes)}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => check([])}
                                            disabled={busy}
                                            className="font-medium hover:text-rose-600 disabled:opacity-50"
                                        >
                                            Remove all
                                        </button>
                                    </div>
                                    <ul className="grid max-h-36 gap-2 overflow-y-auto sm:grid-cols-2">
                                        {files.map((f) => {
                                            const fileErrors = result?.errors.filter((e) => e.file === f.name).length ?? 0
                                            const fileRows = result?.rows.filter((r) => r.file === f.name).length ?? 0
                                            return (
                                                <li
                                                    key={f.name}
                                                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${fileErrors ? 'border-rose-200 bg-rose-50/50' : 'border-[var(--color-line)] bg-white'
                                                        }`}
                                                >
                                                    <FileSpreadsheet size={16} className={fileErrors ? 'shrink-0 text-rose-500' : 'shrink-0 text-emerald-600'} />
                                                    <div className="min-w-0 flex-1">
                                                        <p className="truncate text-xs font-medium text-[var(--color-ink)]" title={f.name}>
                                                            {f.name}
                                                        </p>
                                                        <p className="text-[11px] text-[var(--color-muted)]">
                                                            {fmtSize(f.size)}
                                                            {preview.isPending ? ' · checking…' : result ? ` · ${plural(fileRows, 'row')}` : ''}
                                                            {fileErrors > 0 && <span className="font-semibold text-rose-600"> · {plural(fileErrors, 'error')}</span>}
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeFile(f.name)}
                                                        disabled={busy}
                                                        aria-label={`Remove ${f.name}`}
                                                        className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                                                    >
                                                        <X size={14} />
                                                    </button>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                </div>
                            )}

                            {preview.isPending && (
                                <p className="flex items-center gap-2 text-sm text-[var(--color-muted)]">
                                    <Loader2 size={15} className="animate-spin" /> Checking {files.length === 1 ? 'file' : 'files'}…
                                </p>
                            )}

                            {failure && (
                                <p className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                                    <AlertCircle size={15} className="mt-0.5 shrink-0" /> {failure}
                                </p>
                            )}

                            {/* ── Preview ── */}
                            {result && (
                                <>
                                    {rows.length > 0 && (
                                        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                                            {STATUS_KEYS.map((key) => {
                                                const active = statusFilter === key
                                                return (
                                                    <button
                                                        key={key}
                                                        type="button"
                                                        onClick={() => setStatusFilter(active ? 'all' : key)}
                                                        aria-pressed={active}
                                                        className={`rounded-xl border px-3 py-2.5 text-left transition ${STATUS[key].tile} ${active ? 'ring-2 ring-[var(--color-accent)]/40' : 'hover:shadow-sm'
                                                            }`}
                                                    >
                                                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink)]">
                                                            <span className={`h-2 w-2 rounded-full ${STATUS[key].dot}`} />
                                                            {STATUS[key].label}
                                                        </p>
                                                        <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--color-ink)]">{countOf(key)}</p>
                                                        <p className="text-[11px] text-[var(--color-muted)]">{STATUS[key].hint}</p>
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    )}

                                    {errorCount > 0 && (
                                        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
                                            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-rose-800">
                                                <AlertCircle size={15} /> {plural(errorCount, 'row')} need fixing
                                            </p>
                                            <p className="mb-2 text-xs text-rose-700">
                                                Correct these in your spreadsheet, save it with the same name, and add it again.
                                            </p>
                                            <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-rose-800">
                                                {result.errors.map((e, i) => (
                                                    <li key={i} className="flex gap-2">
                                                        <span className="shrink-0 rounded bg-white/70 px-1.5 font-mono text-[11px]">
                                                            {e.file} · row {e.row}
                                                        </span>
                                                        <span>{e.message}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {replaceCount > 0 && (
                                        <label
                                            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition ${confirmed ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-amber-300 bg-amber-50 text-amber-900'
                                                }`}
                                        >
                                            <input
                                                type="checkbox"
                                                className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                                                checked={confirmed}
                                                disabled={busy}
                                                onChange={(e) => setConfirmedToken(e.target.checked ? result.replace_token : '')}
                                            />
                                            <span>
                                                <b>Overwrite {plural(replaceCount, 'earlier imported log')}.</b> I checked the rows marked{' '}
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.preventDefault()
                                                        setStatusFilter('replace')
                                                    }}
                                                    className="font-semibold underline underline-offset-2"
                                                >
                                                    Will replace
                                                </button>
                                                . The old values can't be restored from here.
                                            </span>
                                        </label>
                                    )}

                                    {rows.length > 0 && writeCount === 0 && (
                                        <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-[var(--color-muted)]">
                                            <ShieldCheck size={15} /> Nothing to import — every valid row is unchanged or protected.
                                        </p>
                                    )}

                                    {rows.length > 0 && (
                                        <div className="overflow-hidden rounded-xl border border-[var(--color-line)]">
                                            <div className="flex items-center justify-between border-b border-[var(--color-line)] bg-slate-50 px-3 py-2 text-xs">
                                                <span className="font-semibold text-[var(--color-ink)]">
                                                    {statusFilter === 'all'
                                                        ? `All rows (${rows.length})`
                                                        : `${STATUS[statusFilter].label} (${visibleRows.length})`}
                                                </span>
                                                {statusFilter !== 'all' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setStatusFilter('all')}
                                                        className="font-medium text-[var(--color-accent)] hover:underline"
                                                    >
                                                        Show all
                                                    </button>
                                                )}
                                            </div>
                                            <div className="max-h-72 overflow-auto">
                                                <table className="w-full text-left text-xs">
                                                    <thead className="sticky top-0 z-[1] bg-white text-[11px] uppercase tracking-wide text-slate-500 shadow-[0_1px_0_var(--color-line)]">
                                                        <tr>
                                                            {['Status', 'Student', 'Company', 'Date', 'In', 'Break', 'Out', 'Task'].map((h) => (
                                                                <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">
                                                                    {h}
                                                                </th>
                                                            ))}
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-[var(--color-line)] text-[var(--color-ink)]">
                                                        {visibleRows.length === 0 ? (
                                                            <tr>
                                                                <td colSpan={8} className="px-3 py-6 text-center text-[var(--color-muted)]">
                                                                    No rows with this status.
                                                                </td>
                                                            </tr>
                                                        ) : (
                                                            visibleRows.map((r) => (
                                                                <tr key={`${r.file}-${r.row}`} title={`${r.file}, row ${r.row}`} className="hover:bg-slate-50/70">
                                                                    <td className="min-w-[170px] px-3 py-2 align-top">
                                                                        <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS[r.status as StatusKey].style}`}>
                                                                            {STATUS[r.status as StatusKey].label}
                                                                        </span>
                                                                        {r.reason && <span className="mt-1 block text-[11px] text-[var(--color-muted)]">{r.reason}</span>}
                                                                        {r.existing && (r.status === 'replace' || r.status === 'protected') && (
                                                                            <span className="mt-1 block text-[11px] text-[var(--color-muted)]">
                                                                                Saved: {timeOf(r.existing.time_in)}–{timeOf(r.existing.time_out)}, break{' '}
                                                                                {timeOf(r.existing.break_out)}–{timeOf(r.existing.break_in)}
                                                                                {r.status === 'replace' && r.task_note !== null && r.task_note !== r.existing.task_note && (
                                                                                    <span className="block">Note: {r.existing.task_note ?? '(none)'}</span>
                                                                                )}
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-3 py-2 align-top">
                                                                        <p className="font-medium">{r.student_name}</p>
                                                                        <p className="font-mono text-[11px] text-[var(--color-muted)]">{r.student_number}</p>
                                                                    </td>
                                                                    <td className="px-3 py-2 align-top">{r.company_name}</td>
                                                                    <td className="whitespace-nowrap px-3 py-2 align-top">{r.date}</td>
                                                                    <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">{r.time_in}</td>
                                                                    <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">
                                                                        {r.break_out && r.break_in ? `${r.break_out}–${r.break_in}` : <span className="text-slate-400">—</span>}
                                                                    </td>
                                                                    <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">{r.time_out}</td>
                                                                    <td className="max-w-[200px] truncate px-3 py-2 align-top" title={r.task_note ?? ''}>
                                                                        {r.task_note ?? <span className="text-slate-400">—</span>}
                                                                    </td>
                                                                </tr>
                                                            ))
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="flex flex-col-reverse gap-3 border-t border-[var(--color-line)] bg-slate-50/60 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    {saved === null ? (
                        <p className={`text-xs font-medium ${hintTone}`}>{footerHint}</p>
                    ) : (
                        <span />
                    )}
                    <div className="flex justify-end gap-2">
                        {saved !== null ? (
                            <button
                                type="button"
                                onClick={close}
                                className="h-10 rounded-xl bg-[var(--color-accent)] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--color-accent-hover)]"
                            >
                                Done
                            </button>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={close}
                                    disabled={busy}
                                    className="h-10 rounded-xl px-4 text-sm font-semibold text-[var(--color-muted)] transition hover:bg-slate-100 hover:text-[var(--color-ink)] disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={!canSave || busy}
                                    onClick={save}
                                    className="inline-flex h-10 min-w-[150px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--color-accent)] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                                >
                                    {busy ? (
                                        <>
                                            <Loader2 size={15} className="animate-spin" /> Importing…
                                        </>
                                    ) : preview.isPending ? (
                                        <>
                                            <Loader2 size={15} className="animate-spin" /> Checking…
                                        </>
                                    ) : (
                                        <>
                                            <Upload size={15} />
                                            {writeCount > 0 ? `Import ${plural(writeCount, 'record')}` : 'Import'}
                                        </>
                                    )}
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}