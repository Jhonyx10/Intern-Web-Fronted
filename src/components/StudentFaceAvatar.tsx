import { useEffect, useState } from 'react'
import type { FaceStatus } from '@/lib/queries/students'

const DOT: Record<FaceStatus, { color: string; title: string } | null> = {
    none: null,
    pending: { color: 'bg-amber-500', title: 'Face awaiting review' },
    approved: { color: 'bg-emerald-500', title: 'Face validated' },
    rejected: { color: 'bg-rose-500', title: 'Face rejected' },
}

export default function StudentFaceAvatar({
    url,
    initials,
    status = 'none',
    size = 'sm',
}: {
    url?: string | null
    initials: string
    status?: FaceStatus
    size?: 'sm' | 'lg'
}) {
    const [failed, setFailed] = useState(false)
    useEffect(() => setFailed(false), [url])

    const box =
        size === 'sm'
            ? 'h-8 w-8 rounded-full text-[11px] font-semibold'
            : 'h-14 w-14 rounded-2xl text-xl font-bold sm:h-16 sm:w-16'
    const dot = DOT[status]

    return (
        <span className="relative inline-block shrink-0">
            <span
                className={`grid place-items-center overflow-hidden bg-[var(--color-accent-soft)] text-[var(--color-accent)] ${box}`}
            >
                {url && !failed ? (
                    <img
                        src={url}
                        alt=""
                        loading="lazy"
                        onError={() => setFailed(true)} // e.g. expired link: fall back to initials
                        className="h-full w-full object-cover"
                    />
                ) : (
                    initials
                )}
            </span>
            {dot && (
                <span
                    title={dot.title}
                    className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${dot.color}`}
                />
            )}
        </span>
    )
}