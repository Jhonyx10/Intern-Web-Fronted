import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/lib/auth'
import { apiRequest } from '@/lib/api'
import { toastMutationError, toastMutationSuccess } from '@/lib/mutationToast'

export type SiteVisitStatus = 'scheduled' | 'completed' | 'cancelled'

/** Dean approval of a filed site visit. New filings start as "pending". */
export type SiteVisitApproval = 'pending' | 'approved' | 'rejected'

export type SiteVisitImage = {
    id: number
    site_visit_id: number
    file_path: string
    file_url: string | null
    original_filename: string | null
    file_size: number | null
    mime_type: string | null
    caption: string | null
}

export type SiteVisit = {
    id: number
    coordinator_user_id: number
    company_id: number
    school_year_id: number | null
    course_id: number | null
    visit_date: string // YYYY-MM-DD
    status: SiteVisitStatus
    approval_status: SiteVisitApproval
    approved_at?: string | null
    approval_remarks?: string | null
    approver?: { id: number; name: string } | null
    purpose: string | null
    report: string | null
    images_count?: number
    company?: { id: number; name: string; address: string | null } | null
    coordinator?: { id: number; name: string } | null
    school_year?: { id: number; name: string; semester: string | null } | null
    images?: SiteVisitImage[]
}

/** Coordinators can only edit a site visit after the dean approves it. */
export function isDeanApproved(visit: Pick<SiteVisit, 'approval_status'> | null | undefined) {
    return visit?.approval_status === 'approved'
}

export type SiteVisitFilters = {
    page: number
    search?: string
    status?: string
    approval_status?: string
    date_from?: string
    date_to?: string
}

type SiteVisitListResponse = {
    data: {
        data: SiteVisit[]
        current_page: number
        last_page: number
        total: number
    }
    summary: {
        total: number
        completed: number
        scheduled: number
        cancelled: number
        pending_approval: number
    }
}

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '')

// Multipart / delete requests (the shared apiRequest is JSON-oriented)
async function sendRequest(path: string, method: 'POST' | 'DELETE', token: string, body?: FormData | object) {
    const isJson = body !== undefined && !(body instanceof FormData)
    const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            ...(isJson ? { 'Content-Type': 'application/json' } : {}),
        },
        body: isJson ? JSON.stringify(body) : (body as FormData | undefined),
    })
    const json = await res.json().catch(() => null)

    if (!res.ok) {
        const firstError = json?.errors ? (Object.values(json.errors).flat()[0] as string | undefined) : undefined
        throw new Error(firstError || json?.message || 'Request failed')
    }
    return json
}

export function useSiteVisits(filters: SiteVisitFilters) {
    const { token } = useAuth()
    const qs = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== '' && value !== 'all') qs.set(key, String(value))
    })

    return useQuery({
        queryKey: ['site-visits', 'list', filters],
        queryFn: () => apiRequest<SiteVisitListResponse>(`/site-visits?${qs.toString()}`, { token: token! }),
        enabled: Boolean(token),
        select: (res) => ({
            rows: res.data.data,
            page: res.data.current_page,
            lastPage: res.data.last_page,
            total: res.data.total,
            summary: res.summary,
        }),
    })
}

export function useSiteVisit(id: number | null) {
    const { token } = useAuth()
    return useQuery({
        queryKey: ['site-visits', 'detail', id],
        queryFn: () => apiRequest<{ data: SiteVisit }>(`/site-visits/${id}`, { token: token! }),
        enabled: Boolean(token) && id !== null,
        select: (res) => res.data,
    })
}

// Companies the logged-in coordinator is allowed to log a visit for
export function useSiteVisitCompanies(enabled = true) {
    const { token } = useAuth()
    return useQuery({
        queryKey: ['site-visits', 'companies'],
        queryFn: () =>
            apiRequest<{ data: Array<{ id: number; name: string; address: string | null }> }>(
                '/site-visits/companies',
                { token: token! }
            ),
        enabled: Boolean(token) && enabled,
        select: (res) => res.data,
    })
}

export type SiteVisitInput = {
    id?: number
    company_id: string
    visit_date: string
    status: SiteVisitStatus
    purpose: string
    report: string
    images: File[]
    remove_image_ids: number[]
}

export function useSaveSiteVisit() {
    const { token } = useAuth()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (input: SiteVisitInput) => {
            const fd = new FormData()
            fd.append('company_id', input.company_id)
            fd.append('visit_date', input.visit_date)
            fd.append('status', input.status)
            fd.append('purpose', input.purpose)
            fd.append('report', input.report)
            input.images.forEach((file) => fd.append('images[]', file))
            input.remove_image_ids.forEach((id) => fd.append('remove_image_ids[]', String(id)))

            return sendRequest(input.id ? `/site-visits/${input.id}` : '/site-visits', 'POST', token!, fd)
        },
        onSuccess: (_data, input) => {
            void queryClient.invalidateQueries({ queryKey: ['site-visits'] })
            toastMutationSuccess(input.id ? 'Site visit updated' : 'Site visit filed')
        },
        onError: (error) => toastMutationError(error, 'Failed to save site visit'),
    })
}

export function useDeleteSiteVisit() {
    const { token } = useAuth()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (id: number) => sendRequest(`/site-visits/${id}`, 'DELETE', token!),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['site-visits'] })
            toastMutationSuccess('Site visit deleted')
        },
        onError: (error) => toastMutationError(error, 'Failed to delete site visit'),
    })
}

export type SiteVisitReviewInput = {
    id: number
    approval_status: 'approved' | 'rejected'
    remarks?: string
}

// Dean approves or rejects a filed site visit
export function useReviewSiteVisit() {
    const { token } = useAuth()
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ id, approval_status, remarks }: SiteVisitReviewInput) =>
            sendRequest(`/site-visits/${id}/approval`, 'POST', token!, {
                approval_status,
                remarks: remarks?.trim() || null,
            }),
        onSuccess: (_data, input) => {
            void queryClient.invalidateQueries({ queryKey: ['site-visits'] })
            toastMutationSuccess(input.approval_status === 'approved' ? 'Site visit approved' : 'Site visit rejected')
        },
        onError: (error) => toastMutationError(error, 'Failed to review site visit'),
    })
}