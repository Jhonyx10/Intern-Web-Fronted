import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { apiRequest } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { toastMutationError, toastMutationSuccess } from '@/lib/mutationToast'
import { queryKeys } from '@/lib/query-keys'
import type { Student } from '@/types'

export type CreateStudentInput = {
  student_number: string
  first_name: string
  middle_name: string | null
  last_name: string
  email?: string | null
  contact_number?: string | null
  gender?: 'Male' | 'Female' | null
  section_id: number
  is_active: boolean
}

export type PaginatedStudents = {
  data: Student[]
  current_page: number
  last_page: number
  per_page: number
  total: number
}

export type ImportFailure = {
  row: number
  attribute: string
  errors: string[]
}

export type ImportStudentsResult = {
  imported: number
  re_enrolled: number
  failures: ImportFailure[]
}

export type StudentStatus = 'pending' | 'ongoing' | 'completed' | 'failed' | 'dropped'

export type StudentFilters = {
  unassigned?: boolean
  perPage?: number
  search?: string
  status?: StudentStatus
  placement?: 'assigned' | 'unassigned'
  company_id?: string
  course_id?: string
  school_year_id?: string
}

// ── Enrolled face ──
export type FaceStatus = 'none' | 'pending' | 'approved' | 'rejected'

export type StudentFaceInfo = {
  id: number
  url: string | null
  enrolled_at: string | null
  is_active: boolean
  review_status: Exclude<FaceStatus, 'none'>
  review_remarks: string | null
  reviewed_at: string | null
  reviewed_by: string | null
}

export type FaceReviewInput = {
  id: number // student id
  status: 'approved' | 'rejected'
  remarks?: string | null
}

// Anything that shows student lists or per-section / per-course student counts
// (students page, section details, course details, school year views).
function invalidateStudentRelated(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.students.all })
  void queryClient.invalidateQueries({ queryKey: queryKeys.sections.all })
  void queryClient.invalidateQueries({ queryKey: queryKeys.courses.all })
  void queryClient.invalidateQueries({ queryKey: queryKeys.schoolYears.all })
}

export async function fetchStudents(
  token: string,
  page: number = 1,
  filters?: StudentFilters,
): Promise<PaginatedStudents> {
  const params = new URLSearchParams({ page: String(page) })
  if (filters?.unassigned) params.set('unassigned', '1')
  if (filters?.perPage != null) params.set('per_page', String(filters.perPage))
  if (filters?.search) params.set('search', filters.search)
  if (filters?.status) params.set('status', filters.status)
  if (filters?.company_id) params.set('company_id', filters.company_id)
  if (filters?.course_id) params.set('course_id', filters.course_id)
  if (filters?.school_year_id) params.set('school_year_id', filters.school_year_id)
  if (filters?.status) params.set('status', filters.status)
  if (filters?.placement) params.set('placement', filters.placement)
  if (filters?.company_id) params.set('company_id', filters.company_id)

  const response = await apiRequest<{ data: PaginatedStudents }>(`/students?${params}`, { token })
  return response.data
}

export async function createStudent(token: string, body: CreateStudentInput): Promise<Student> {
  const response = await apiRequest<{ data: Student }>('/students', {
    method: 'POST',
    token,
    body,
  })
  return response.data
}

export function useStudents(
  page: number = 1,
  filters?: StudentFilters,
  options?: { enabled?: boolean },
) {
  const { token } = useAuth()

  return useQuery({
    queryKey: queryKeys.students.list(page, filters),
    queryFn: () => fetchStudents(token!, page, filters),
    enabled: Boolean(token) && (options?.enabled ?? true),
    placeholderData: keepPreviousData, // keeps old rows visible while a filter refetches
  })
}

export function useStudent(id: string | number | undefined) {
  const { token } = useAuth()

  return useQuery({
    queryKey: queryKeys.students.detail(Number(id)),
    queryFn: () =>
      apiRequest<{ data: Student }>(`/students/${id}`, { token }).then((res) => res.data),
    enabled: Boolean(token && id),
  })
}

export function useCreateStudent() {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (body: CreateStudentInput) => {
      if (!token) {
        throw new Error('Not authenticated.')
      }
      return createStudent(token, body)
    },
    onSuccess: (student) => {
      invalidateStudentRelated(queryClient)
      toastMutationSuccess(student.re_enrolled ? 'Student re-enrolled' : 'Student created')
    },
    onError: (error) => toastMutationError(error, 'Failed to create student'),
  })
}

export type UpdateStudentInput = Partial<CreateStudentInput>

export async function updateStudent(token: string, id: number, body: UpdateStudentInput): Promise<Student> {
  const response = await apiRequest<{ data: Student }>(`/students/${id}`, {
    method: 'PUT',
    token,
    body,
  })
  return response.data
}

export function useUpdateStudent() {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, ...body }: UpdateStudentInput & { id: number }) => {
      if (!token) {
        throw new Error('Not authenticated.')
      }
      return updateStudent(token, id, body)
    },
    onSuccess: (student) => {
      queryClient.setQueriesData<PaginatedStudents>({ queryKey: queryKeys.students.all }, (current) => {
        if (!current) return current
        return {
          ...current,
          data: current.data.map((s) => (s.id === student.id ? { ...s, ...student } : s)),
        }
      })
      // A student can be moved to another section, so counts elsewhere may change too
      invalidateStudentRelated(queryClient)
      toastMutationSuccess('Student updated')
    },
    onError: (error) => toastMutationError(error, 'Failed to update student'),
  })
}

export async function deleteStudent(token: string, id: number): Promise<void> {
  await apiRequest(`/students/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function useDeleteStudent() {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: number) => {
      if (!token) {
        throw new Error('Not authenticated.')
      }
      return deleteStudent(token, id)
    },
    onSuccess: (_data, id) => {
      queryClient.setQueriesData<PaginatedStudents>({ queryKey: queryKeys.students.all }, (current) => {
        if (!current) return current
        return {
          ...current,
          data: current.data.filter((s) => s.id !== id),
          total: Math.max(0, current.total - 1),
        }
      })
      invalidateStudentRelated(queryClient)
      toastMutationSuccess('Student deleted')
    },
    onError: (error) => toastMutationError(error, 'Failed to delete student'),
  })
}

export async function importStudents(
  token: string,
  sectionId: number | string,
  file: File
): Promise<ImportStudentsResult> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('section_id', sectionId.toString())

  const response = await fetch(`${import.meta.env.VITE_API_URL}/students/import`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    body: formData,
  })

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.message ?? 'Import failed.')
  }

  return response.json()
}

export function useImportStudents() {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ sectionId, file }: { sectionId: number | string; file: File }) => {
      if (!token) {
        throw new Error('Not authenticated.')
      }
      return importStudents(token, sectionId, file)
    },
    onSuccess: () => {
      invalidateStudentRelated(queryClient)
    },
  })
}

async function downloadTemplate(token: string | null) {
  if (!token) return

  const response = await fetch(`${import.meta.env.VITE_API_URL}/templates/students-import`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!response.ok) {
    throw new Error('Failed to download template.')
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'students-import-template.xlsx'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function useDownloadTemplate() {
  const { token } = useAuth()

  return useMutation({
    mutationFn: () => {
      if (!token) {
        throw new Error('Not authenticated.')
      }
      return downloadTemplate(token)
    },
  })
}

export type EnrollmentStatusInput = {
  id: number
  status: 'completed' | 'failed' | 'dropped'
  remarks?: string | null
}

export async function updateEnrollmentStatus(
  token: string,
  { id, ...body }: EnrollmentStatusInput,
): Promise<Student> {
  const response = await apiRequest<{ data: Student }>(`/students/${id}/enrollment-status`, {
    method: 'PATCH',
    token,
    body,
  })
  return response.data
}

export function useUpdateEnrollmentStatus() {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: EnrollmentStatusInput) => {
      if (!token) throw new Error('Not authenticated.')
      return updateEnrollmentStatus(token, input)
    },
    onSuccess: () => {
      invalidateStudentRelated(queryClient)
      toastMutationSuccess('Enrollment status updated')
    },
    onError: (error) => toastMutationError(error, 'Failed to update status'),
  })
}

export async function reviewStudentFace(
  token: string,
  { id, ...body }: FaceReviewInput,
): Promise<StudentFaceInfo> {
  const response = await apiRequest<{ data: StudentFaceInfo }>(`/students/${id}/face-review`, {
    method: 'PATCH',
    token,
    body,
  })
  return response.data
}

export function useReviewStudentFace() {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: FaceReviewInput) => {
      if (!token) throw new Error('Not authenticated.')
      return reviewStudentFace(token, input)
    },
    onSuccess: (_face, input) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.students.all }) // list + detail
      void queryClient.invalidateQueries({ queryKey: FACE_ENROLLMENTS_KEY }) // coordinator review queue
      toastMutationSuccess(input.status === 'approved' ? 'Face validated' : 'Face rejected')
    },
    onError: (error) => toastMutationError(error, 'Failed to save review'),
  })
}

export type AssignableStudent = {
  id: number
  student_number: string
  first_name: string
  middle_name: string | null
  last_name: string
  is_active: boolean
  section: string | null
}

export function useAssignableStudents(enabled: boolean) {
  const { token } = useAuth()

  return useQuery({
    queryKey: ['students', 'assignable'],
    queryFn: () =>
      apiRequest<{ data: AssignableStudent[]; meta: { hidden_count: number } }>(
        '/assignable-students',
        { token },
      ),
    enabled: Boolean(token) && enabled,
  })
}
// ── Face enrollments waiting for review (coordinator only) ──
// Kept out of `queryKeys.students.all` on purpose: useUpdateStudent patches every
// cached list under that key by student id, and these rows are face profiles.
export const FACE_ENROLLMENTS_KEY = ['face-enrollments'] as const

export type FaceEnrollmentDuplicate = {
  student_id: number
  name: string | null
  student_number: string | null
  is_active: boolean | null
  distance: number | null // face distance, lower means a closer match
  scope: string | null
}

export type FaceEnrollment = {
  id: number // face profile id
  student: {
    id: number | null
    name: string | null
    student_number: string | null
    section: string | null
    section_code: string | null
    course: string | null
  }
  enrolled_at: string | null
  review_status: string
  has_photo: boolean
  photo_url: string | null // signed URL, valid for 30 minutes
  possible_duplicate: FaceEnrollmentDuplicate | null
}

export type FaceEnrollmentSummary = {
  total: number // students who need an approved face
  approved: number // of those, with an approved face
  pending: number // of those, waiting for review
}

export type PaginatedFaceEnrollments = {
  data: FaceEnrollment[]
  total: number
  current_page: number
  last_page: number
  summary: FaceEnrollmentSummary
}

export type FaceEnrollmentFilters = {
  flagged?: boolean
  perPage?: number
}

export async function fetchFaceEnrollments(
  token: string,
  page: number = 1,
  filters?: FaceEnrollmentFilters,
): Promise<PaginatedFaceEnrollments> {
  const params = new URLSearchParams({ page: String(page) })
  if (filters?.flagged) params.set('flagged', '1')
  if (filters?.perPage != null) params.set('per_page', String(filters.perPage))

  return apiRequest<PaginatedFaceEnrollments>(`/face-enrollments?${params}`, { token })
}

export function useFaceEnrollments(
  page: number = 1,
  filters?: FaceEnrollmentFilters,
  options?: { enabled?: boolean },
) {
  const { token } = useAuth()

  return useQuery({
    queryKey: [...FACE_ENROLLMENTS_KEY, page, filters ?? {}],
    queryFn: () => fetchFaceEnrollments(token!, page, filters),
    enabled: Boolean(token) && (options?.enabled ?? true),
    placeholderData: keepPreviousData,
    // Photo links are signed for 30 minutes, so don't serve a very old list
    staleTime: 10 * 60 * 1000,
  })
}