import React, { useEffect, useState } from 'react'
import { SlidersHorizontal, Loader2, Check, AlertCircle } from 'lucide-react'
import { useGeneralSettings, useUpdateGeneralSettings } from '@/lib/queries/generalSettings'

/* ── Options ─────────────────────────────────────────────────── */
const FILE_SIZE_OPTIONS = [1024, 2048, 5120, 10240, 20480, 51200] // KB
const IMAGE_SIZE_OPTIONS = [512, 1024, 2048, 5120, 10240] // KB
const PHOTO_COUNT_OPTIONS = [1, 3, 5, 10, 20]

// Full class names so Tailwind keeps them
const DOC_TYPES: Record<string, string> = {
    pdf: 'bg-rose-500',
    doc: 'bg-blue-500',
    docx: 'bg-blue-500',
    xls: 'bg-emerald-600',
    xlsx: 'bg-emerald-600',
    csv: 'bg-teal-600',
}
const IMAGE_TYPES = ['jpg', 'jpeg', 'png', 'webp', 'gif']

const formatSize = (kb: number) =>
    kb >= 1024 ? `${Number((kb / 1024).toFixed(1))} MB` : `${kb} KB`

const withCurrent = (options: number[], current: number) =>
    current && !options.includes(current) ? [...options, current].sort((a, b) => a - b) : options

/* ── Radio group (single choice) ─────────────────────────────── */
function RadioGroup<T extends number>({
    legend,
    hint,
    name,
    options,
    value,
    onChange,
    format,
}: {
    legend: string
    hint?: string
    name: string
    options: T[]
    value: T
    onChange: (v: T) => void
    format: (v: T) => string
}) {
    return (
        <fieldset>
            <legend className="mb-2 text-xs font-semibold text-[var(--color-ink)]">{legend}</legend>
            <div className="flex flex-wrap gap-2">
                {options.map((opt) => (
                    <label key={opt} className="cursor-pointer">
                        <input
                            type="radio"
                            name={name}
                            checked={value === opt}
                            onChange={() => onChange(opt)}
                            className="peer sr-only"
                        />
                        <span className="flex items-center gap-2 rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 text-xs font-semibold text-[var(--color-muted)] transition hover:bg-slate-50 peer-checked:border-[var(--color-accent)] peer-checked:bg-[var(--color-accent-soft)] peer-checked:text-[var(--color-accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--color-accent)]">
                            <span className="grid h-4 w-4 place-items-center rounded-full border-2 border-current">
                                {value === opt && <span className="h-2 w-2 rounded-full bg-current" />}
                            </span>
                            {format(opt)}
                        </span>
                    </label>
                ))}
            </div>
            {hint && <p className="mt-2 text-[11px] text-[var(--color-muted)]">{hint}</p>}
        </fieldset>
    )
}

/* ── Visual samples ──────────────────────────────────────────── */
function DocSample({ ext }: { ext: string }) {
    return (
        <div className="relative h-12 w-10 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white">
            <div className="absolute right-0 top-0 h-3 w-3 rounded-bl-md bg-slate-200" />
            <div className="absolute left-1.5 top-2 space-y-1">
                <div className="h-0.5 w-4 rounded bg-slate-200" />
                <div className="h-0.5 w-5 rounded bg-slate-200" />
                <div className="h-0.5 w-3 rounded bg-slate-200" />
            </div>
            <span className={`absolute inset-x-0 bottom-0 py-0.5 text-center text-[9px] font-bold uppercase text-white ${DOC_TYPES[ext] ?? 'bg-slate-500'}`}>
                {ext}
            </span>
        </div>
    )
}

function ImageSample({ ext }: { ext: string }) {
    return (
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-gradient-to-br from-sky-200 to-indigo-200">
            <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full" aria-hidden>
                <circle cx="35" cy="14" r="5" fill="#fde68a" />
                <path d="M0 40 L16 22 L28 34 L36 26 L48 40 V48 H0 Z" fill="#6366f1" opacity=".75" />
            </svg>
            <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center text-[9px] font-bold uppercase text-white">
                {ext}
            </span>
        </div>
    )
}

/* ── Type picker (multiple choice, with sample) ──────────────── */
function TypePicker({
    legend,
    hint,
    kind,
    catalog,
    selected,
    onToggle,
}: {
    legend: string
    hint: string
    kind: 'doc' | 'image'
    catalog: string[]
    selected: string[]
    onToggle: (ext: string) => void
}) {
    // Keep anything already saved that isn't in the catalog
    const all = [...catalog, ...selected.filter((e) => !catalog.includes(e))]

    return (
        <fieldset>
            <legend className="mb-2 text-xs font-semibold text-[var(--color-ink)]">{legend}</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {all.map((ext) => (
                    <label key={ext} className="relative cursor-pointer">
                        <input
                            type="checkbox"
                            checked={selected.includes(ext)}
                            onChange={() => onToggle(ext)}
                            className="peer sr-only"
                        />
                        <div className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-white p-3 transition hover:bg-slate-50 peer-checked:border-[var(--color-accent)] peer-checked:bg-[var(--color-accent-soft)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--color-accent)]">
                            {kind === 'doc' ? <DocSample ext={ext} /> : <ImageSample ext={ext} />}
                            <span className="text-xs font-bold uppercase text-[var(--color-ink)]">.{ext}</span>
                        </div>
                        <span className="absolute right-2 top-2 hidden h-5 w-5 place-items-center rounded-full bg-[var(--color-accent)] text-white peer-checked:grid">
                            <Check size={12} strokeWidth={3} />
                        </span>
                    </label>
                ))}
            </div>
            <p className="mt-2 text-[11px] text-[var(--color-muted)]">{hint}</p>
        </fieldset>
    )
}

/* ── Panel ───────────────────────────────────────────────────── */
export function GeneralSettingsPanel() {
    const { data, isLoading } = useGeneralSettings()
    const update = useUpdateGeneralSettings()

    const [maxUpload, setMaxUpload] = useState(5120)
    const [fileTypes, setFileTypes] = useState<string[]>([])
    const [maxImage, setMaxImage] = useState(2048)
    const [imageTypes, setImageTypes] = useState<string[]>([])
    const [maxPhotos, setMaxPhotos] = useState(5)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        if (!data) return
        setMaxUpload(data.max_upload_size_kb)
        setFileTypes(data.allowed_file_types)
        setMaxImage(data.max_image_size_kb)
        setImageTypes(data.allowed_image_types)
        setMaxPhotos(data.max_task_photos_per_log)
    }, [data])

    const toggle = (list: string[], ext: string) =>
        list.includes(ext) ? list.filter((e) => e !== ext) : [...list, ext]

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)

        if (!fileTypes.length || !imageTypes.length) {
            setError('Select at least one file type and one image type.')
            return
        }

        update.mutate({
            max_upload_size_kb: maxUpload,
            allowed_file_types: fileTypes,
            max_image_size_kb: maxImage,
            allowed_image_types: imageTypes,
            max_task_photos_per_log: maxPhotos,
        })
    }

    if (isLoading) {
        return (
            <div className="flex justify-center py-12">
                <Loader2 className="animate-spin text-[var(--color-muted)]" size={22} />
            </div>
        )
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="space-y-8 rounded-2xl border border-[var(--color-line)] bg-white p-6 shadow-[var(--shadow-soft)]"
        >
            <div className="flex items-center gap-3 border-b border-[var(--color-line)] pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                    <SlidersHorizontal size={20} />
                </div>
                <div>
                    <h3 className="text-base font-bold text-[var(--color-ink)]">Upload Limits</h3>
                    <p className="text-xs text-[var(--color-muted)]">
                        Applies to the web and mobile apps. Changes take effect on the next upload.
                    </p>
                </div>
            </div>

            {error && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                    <AlertCircle size={16} className="shrink-0 text-rose-600" />
                    <span>{error}</span>
                </div>
            )}

            <RadioGroup
                legend="Max file size"
                name="max_upload_size_kb"
                options={withCurrent(FILE_SIZE_OPTIONS, maxUpload)}
                value={maxUpload}
                onChange={setMaxUpload}
                format={formatSize}
                hint={`Files larger than ${formatSize(maxUpload)} are rejected.`}
            />

            <TypePicker
                legend="Allowed file types"
                hint="Tap a type to allow or block it."
                kind="doc"
                catalog={Object.keys(DOC_TYPES)}
                selected={fileTypes}
                onToggle={(ext) => setFileTypes((l) => toggle(l, ext))}
            />

            <div className="border-t border-[var(--color-line)] pt-8">
                <RadioGroup
                    legend="Max image size"
                    name="max_image_size_kb"
                    options={withCurrent(IMAGE_SIZE_OPTIONS, maxImage)}
                    value={maxImage}
                    onChange={setMaxImage}
                    format={formatSize}
                    hint={`Photos larger than ${formatSize(maxImage)} are rejected.`}
                />
            </div>

            <TypePicker
                legend="Allowed image types"
                hint="Tap a type to allow or block it."
                kind="image"
                catalog={IMAGE_TYPES}
                selected={imageTypes}
                onToggle={(ext) => setImageTypes((l) => toggle(l, ext))}
            />

            <div className="border-t border-[var(--color-line)] pt-8">
                <RadioGroup
                    legend="Max task photos per time log"
                    name="max_task_photos_per_log"
                    options={withCurrent(PHOTO_COUNT_OPTIONS, maxPhotos)}
                    value={maxPhotos}
                    onChange={setMaxPhotos}
                    format={(n) => `${n} photo${n === 1 ? '' : 's'}`}
                />
            </div>

            <div className="flex justify-end border-t border-[var(--color-line)] pt-4">
                <button
                    type="submit"
                    disabled={update.isPending}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-accent)] px-6 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
                >
                    {update.isPending ? (
                        <><Loader2 size={14} className="animate-spin" /> Saving...</>
                    ) : (
                        <><Check size={14} /> Save System Settings</>
                    )}
                </button>
            </div>
        </form>
    )
}

export default GeneralSettingsPanel