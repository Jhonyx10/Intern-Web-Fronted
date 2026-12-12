import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { toastMutationError, toastMutationSuccess } from '@/lib/mutationToast'

export interface GeneralSettings {
    max_upload_size_kb: number
    allowed_file_types: string[]
    max_image_size_kb: number
    allowed_image_types: string[]
    max_task_photos_per_log: number
}

export function useGeneralSettings() {
    const { token } = useAuth()

    return useQuery<GeneralSettings>({
        queryKey: ['general-settings'],
        queryFn: async () => {
            const res = await apiRequest<{ data: GeneralSettings }>('/general-settings', { token })
            return res.data
        },
        enabled: Boolean(token),
        staleTime: 1000 * 60 * 5,
    })
}

export function useUpdateGeneralSettings() {
    const queryClient = useQueryClient()
    const { token } = useAuth()

    return useMutation({
        mutationFn: (input: Partial<GeneralSettings>) =>
            apiRequest<{ message: string; data: GeneralSettings }>('/general-settings', {
                method: 'PUT',
                body: input,
                token,
            }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['general-settings'] })
            toastMutationSuccess('System settings updated')
        },
        onError: (error) => toastMutationError(error, 'Failed to update system settings'),
    })
}