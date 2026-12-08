import { useState, useMemo, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Building2,
  Clock,
  FileText,
  Calendar,
  User,
  UserX,
  Mail,
  Phone,
  MapPin,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Briefcase,
  ExternalLink,
  FileCheck,
  ClipboardCheck,
  Star,
    Map,
  X,
  ScanFace,
} from "lucide-react";
import {
  useStudent,
  useUpdateEnrollmentStatus,
  type StudentFaceInfo,
} from "@/lib/queries/students";
import StudentFaceAvatar from "@/components/StudentFaceAvatar";
import { StudentFaceModal } from "@/components/modal/previews/StudentFaceModal";
import {
  exportDTRAsCSV,
  exportDTRAsPDF,
  formatDuration,
  groupByMonth,
  buildRows,
  MONTHS,
} from "@/lib/exportDtr";
import type {
  CompanySchedule,
  TimeLog,
  StudentDocument,
  ItemType,
  GeofenceExcursion,
} from "@/types";
import {
  buildWeeklyReportPdf,
  downloadPdfBlob,
} from "@/lib/weeklyReportPdf";
import {
  buildWeeklyReportRows,
  buildWeeklyReportWeeks,
  getFirstLogDate,
  getLatestLogDate,
} from "@/lib/WeeklyReportRows";
import ExportWeeklyReportModal, {
  type WeeklyReportExportInput,
} from "@/components/modal/exports/ExportWeeklyReportModal";
import WeeklyReportPreviewModal from "@/components/modal/previews/WeeklyReportPreviewModal";
import { useTheme } from "@/context/ThemeContext";
import OCCLOGO from "@/assets/OCC logo.webp";
import { DocumentPreviewModal } from "@/components/modal/previews/DocumentPreviewModal";
import { TimeLogDetails } from "@/components/modal/attendance/TimeLogDetails";
import { GeofenceExcursionDetailsModal } from "@/components/modal/previews/GeofenceExcursionDetailsModal";
import { ExportDTRModal } from "@/components/modal/exports/ExportDtrModal";
import { TimeLogToolbar } from "@/components/TimeLogToolbar";
import { SessionBadge } from "@/components/SessionBadge";
import { useUpdateDocumentStatus } from "@/lib/queries/documents";
import { toastMutationError, toastMutationSuccess } from "@/lib/mutationToast";
import { useAuth } from "@/lib/auth";
// --- Shapes matching the actual /students/{id} payload ---
// Note: `options` comes back as a raw JSON string, not a parsed object --
// same field name as EvaluationItemOption in your types.ts, different
// wire format. Parse it with parseItemOptions() before use.
interface EvaluationTemplateItemResponse {
  id: number;
  evaluation_template_id: number;
  sort_order: number;
  item_type: ItemType;
  label: string;
  options: string | null;
  is_required: boolean;
  created_at: string;
  updated_at: string;
}

interface EvaluationTemplateResponse {
  id: number;
  created_by_user_id: number;
  title: string;
  description: string | null;
  is_active: boolean | number;
  created_at: string;
  updated_at: string;
  items: EvaluationTemplateItemResponse[];
}

type EvaluationResponseValue = string | number | string[] | null;

interface OjtEvaluation {
  id: number;
  course_id: number;
  evaluation_template_id: number;
  student_id: number;
  evaluator_id: number | null;
  responses: Record<string, EvaluationResponseValue> | [];
  computed_score: number | string | null;
  status: "pending" | "submitted";
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  template: EvaluationTemplateResponse;
}

function parseItemOptions(
  raw: string | null
): {
  min?: number;
  max?: number;
  choices?: string[];
  placeholder?: string;
} | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getResponseFor(
  evaluation: OjtEvaluation,
  itemId: number
): EvaluationResponseValue {
  const responses = evaluation.responses;
  if (Array.isArray(responses)) return null; // empty array = no responses yet
  return responses[String(itemId)] ?? null;
}

function formatTime12Hour(timeStr?: string | null): string {
  if (!timeStr) return "--";
  if (/am|pm/i.test(timeStr)) return timeStr;

  const match = timeStr.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (match) {
    let hours = parseInt(match[1], 10);
    const minutes = match[2];
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${ampm}`;
  }

  try {
    const date = new Date(
      timeStr.includes("T") ? timeStr : `1970-01-01T${timeStr}`
    );
    if (!isNaN(date.getTime())) {
      return date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
    }
  } catch {
    // fallback
  }

  return timeStr;
}

function formatDateReadable(dateStr?: string | null): string {
  if (!dateStr) return "--";
  try {
    const date = new Date(dateStr);
    if (!isNaN(date.getTime())) {
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
  } catch {
    // fallback
  }
  return dateStr;
}

function formatWeekday(value?: string | null): string {
  if (!value) return "--";
  const date = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  if (isNaN(date.getTime())) return "--";
  return date.toLocaleDateString("en-US", { weekday: "long" });
}

// Handles both ISO strings and MySQL "YYYY-MM-DD HH:mm:ss" (Safari-safe).
function formatDateTime(value?: string | null): string {
  if (!value) return "--";
  const date = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  if (isNaN(date.getTime())) return "--";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatSeconds(seconds?: number | null): string {
  if (seconds == null) return "--";
  const total = Math.round(Number(seconds));
  if (isNaN(total)) return "--";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function verificationLabel(method?: string | null): string {
  if (!method) return "Facial Match";
  if (method === "auto_closed_missed_punch_out") return "Auto-closed";
  return method.replace(/_/g, " ");
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// "YYYY-MM-DD" in local time. Handles ISO strings and MySQL "YYYY-MM-DD HH:mm:ss".
function logDateKey(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  return isNaN(d.getTime()) ? null : toDateKey(d);
}

// Short date label used where a time log is referenced (excursions tab / modal)
function logDateLabel(log?: TimeLog | null): string | undefined {
  if (!log) return undefined;
  return new Date(log.time_in).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function StudentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCoordinator = user?.role?.name === "coordinator";
  const canReviewFace =
    user?.role?.name === "coordinator" || user?.role?.name === "super_admin";
  const { data: student, isLoading, isError } = useStudent(id);
  const [activeTab, setActiveTab] = useState<
    "overview" | "company" | "timelogs" | "reports" | "evaluations" | "geo_excursions"
  >("overview");
  const [docFilter, setDocFilter] = useState<"requirements" | "reports">("requirements");
  const updateStatus = useUpdateDocumentStatus();

  // â”€â”€ Enrollment status (mark as failed) â”€â”€
  const updateEnrollmentStatus = useUpdateEnrollmentStatus();
  const [failDialogOpen, setFailDialogOpen] = useState(false);
  const [faceOpen, setFaceOpen] = useState(false);
  const [failRemarks, setFailRemarks] = useState("");

  const [previewDoc, setPreviewDoc] = useState<{
    id: number;
    title: string;
    filename?: string;
    fileSize?: number;
    mimeType?: string;
    notes?: string | null;
    status?: string;
    rejectionReason?: string | null;
    reviewedAt?: string | null;
    reviewedByName?: string | null;
  } | null>(null);
  const [viewingTimeLogId, setViewingTimeLogId] = useState<number | null>(
    null
  );
  const [viewingExcursion, setViewingExcursion] = useState<GeofenceExcursion | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [weeklyExporting, setWeeklyExporting] = useState(false);

  // Generated weekly report, shown in the preview modal before downloading.
  const [weeklyPreview, setWeeklyPreview] = useState<{
    blob: Blob;
    url: string;
    fileName: string;
  } | null>(null);
  const [timeLogView, setTimeLogView] = useState<"normal" | "dtr">("normal");
  const [dtrMonthKey, setDtrMonthKey] = useState<string | null>(null);
  // Time log date range filter ("YYYY-MM-DD", empty = no limit)
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const [timeLogPage, setTimeLogPage] = useState(1);
  const TIME_LOG_PAGE_SIZE = 15;
  const { logoUrl } = useTheme();

  // Free the preview's object URL whenever it is replaced, closed, or the page unmounts.
  useEffect(() => {
    if (!weeklyPreview) return;
    return () => URL.revokeObjectURL(weeklyPreview.url);
  }, [weeklyPreview]);

  const fullName = useMemo(() => {
    if (!student) return "";
    return [student.first_name, student.middle_name, student.last_name]
      .filter(Boolean)
      .join(" ");
  }, [student]);

  // Active run (status = enrolled). Null once the student has been marked
  // failed / dropped / completed.
  const currentEnrollment = student?.current_enrollment ?? null;

  // Enrolled face summary (signed image URL + review state), or null if none
  const face: StudentFaceInfo | null = (student as any)?.face ?? null;

  // How the most recent run ended, shown as a badge when there is no active run.
  const endedStatus = useMemo(() => {
    if (currentEnrollment) return null;
    const list = student?.enrollments ?? [];
    if (list.length === 0) return null;
    const last = [...list].sort((a, b) => a.id - b.id)[list.length - 1];
    return last.status !== "enrolled" ? last.status : null;
  }, [student, currentEnrollment]);

  function closeFailDialog() {
    if (updateEnrollmentStatus.isPending) return;
    setFailDialogOpen(false);
    setFailRemarks("");
  }

  function handleMarkAsFailed() {
    if (!student) return;
    updateEnrollmentStatus.mutate(
      {
        id: student.id,
        status: "failed",
        remarks: failRemarks.trim() || null,
      },
      {
        onSuccess: () => {
          setFailDialogOpen(false);
          setFailRemarks("");
        },
      }
    );
  }

  // Calculate total hours rendered from time logs
  const totalMinutes = useMemo(() => {
    if (!student?.time_logs) return 0;
    return student.time_logs.reduce(
      (acc, log) => acc + (log.duration_minutes ?? 0),
      0
    );
  }, [student]);

  const requiredHours = student?.section?.course?.required_hours ?? 486;
  const progressPercent = Math.min(
    100,
    Math.round((totalMinutes / 60 / requiredHours) * 100)
  );

  const assignedCompany = student?.companies?.[0];
  const companySchedules: CompanySchedule[] = assignedCompany?.schedules ?? [];
  const timeLogs: TimeLog[] = student?.time_logs ?? [];
  const documents: StudentDocument[] = student?.documents ?? [];
  const isRecurringDoc = (d: StudentDocument) => {
    const r = (d.document_requirement as any)?.recurrence;
    return !!r && r !== "none";
  };

  // Requirements = only the one-time requirements currently assigned to the
  // course (same list the Documents page uses). Falls back to all one-time
  // docs if the API didn't send the list.
  const onboardingIds: number[] | null =
    (student as any)?.onboarding_requirement_ids ?? null;

  const requirementDocs = documents.filter((d) => {
    if (isRecurringDoc(d)) return false;
    if (!onboardingIds) return true;
    const reqId =
      (d as any).document_requirement_id ?? d.document_requirement?.id;
    return onboardingIds.includes(Number(reqId));
  });
  const reportDocs = documents.filter(isRecurringDoc);
  const visibleDocuments = docFilter === "requirements" ? requirementDocs : reportDocs;
  const evaluations: OjtEvaluation[] = (student as any)?.ojt_evaluations ?? [];
  const excursions: GeofenceExcursion[] = student?.geofence_excursions ?? [];
  const [viewingEvaluation, setViewingEvaluation] =
    useState<OjtEvaluation | null>(null);

  const submittedEvaluations = evaluations.filter(
    (e) => e.status === "submitted" && e.computed_score != null
  );
  const avgScore = submittedEvaluations.length
    ? submittedEvaluations.reduce(
      (acc, e) => acc + Number(e.computed_score ?? 0),
      0
    ) / submittedEvaluations.length
    : null;

  const supervisor = companySchedules[0]?.creator;

  // The supervisor this student is assigned to. Prefers the explicit
  // assignment from the API; falls back to whoever created the work schedule.
  const assignedSupervisor = (student as any)?.supervisor ?? supervisor ?? null;
  const supervisorName: string | undefined = assignedSupervisor?.user?.name;
  const supervisorTitle: string | undefined = assignedSupervisor?.position_title;

  // â”€â”€ Time log date range filter â”€â”€
  // If the dates were entered in the wrong order, swap them instead of showing nothing
  const [rangeStart, rangeEnd] =
    rangeFrom && rangeTo && rangeFrom > rangeTo
      ? [rangeTo, rangeFrom]
      : [rangeFrom, rangeTo];
  const hasRange = Boolean(rangeStart || rangeEnd);

  const filteredTimeLogs = useMemo(() => {
    if (!rangeStart && !rangeEnd) return timeLogs;
    return timeLogs.filter((log) => {
      const key = logDateKey(log.time_in);
      if (!key) return false;
      if (rangeStart && key < rangeStart) return false;
      if (rangeEnd && key > rangeEnd) return false;
      return true;
    });
  }, [timeLogs, rangeStart, rangeEnd]);

  // Reset page when filter or view changes
  useEffect(() => {
    setTimeLogPage(1);
  }, [rangeFrom, rangeTo, timeLogView]);

  const pagedTimeLogs = useMemo(() => {
    const start = (timeLogPage - 1) * TIME_LOG_PAGE_SIZE;
    return filteredTimeLogs.slice(start, start + TIME_LOG_PAGE_SIZE);
  }, [filteredTimeLogs, timeLogPage]);

  const timeLogTotalPages = Math.max(1, Math.ceil(filteredTimeLogs.length / TIME_LOG_PAGE_SIZE));

  const filteredMinutes = useMemo(
    () =>
      filteredTimeLogs.reduce((acc, log) => acc + (log.duration_minutes ?? 0), 0),
    [filteredTimeLogs]
  );

  // â”€â”€ DTR view data (same row-building logic as the PDF export) â”€â”€
  const dtrByMonth = useMemo(() => groupByMonth(filteredTimeLogs), [filteredTimeLogs]);
  const dtrMonthKeys = useMemo(
    () => [...dtrByMonth.keys()].sort().reverse(),
    [dtrByMonth]
  );
  const activeDtrKey =
    dtrMonthKey && dtrByMonth.has(dtrMonthKey)
      ? dtrMonthKey
      : dtrMonthKeys[0] ?? null;

  const dtr = useMemo(() => {
    if (!activeDtrKey) return null;
    const [year, month] = activeDtrKey.split("-").map(Number);
    const requiredMinutes =
      (Number(student?.ojt_schedule?.hours_per_day) || 8) * 60;
    const built = buildRows(dtrByMonth.get(activeDtrKey) ?? [], requiredMinutes);
    return {
      year,
      month,
      daysInMonth: new Date(year, month, 0).getDate(),
      ...built,
    };
  }, [activeDtrKey, dtrByMonth, student]);

  const firstLog = getFirstLogDate(timeLogs);
  const latestLog = getLatestLogDate(timeLogs);
  const exportFrom = hasRange ? rangeStart || (firstLog ? toDateKey(firstLog) : "") : "";
  const exportTo = hasRange ? rangeEnd || (latestLog ? toDateKey(latestLog) : "") : "";

  function applyRangePreset(preset: "this_month" | "last_month" | "last_30" | "all") {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();

    if (preset === "all") {
      setRangeFrom("");
      setRangeTo("");
    } else if (preset === "this_month") {
      setRangeFrom(toDateKey(new Date(y, m, 1)));
      setRangeTo(toDateKey(new Date(y, m + 1, 0)));
    } else if (preset === "last_month") {
      setRangeFrom(toDateKey(new Date(y, m - 1, 1)));
      setRangeTo(toDateKey(new Date(y, m, 0)));
    } else {
      setRangeFrom(toDateKey(new Date(y, m, now.getDate() - 29)));
      setRangeTo(toDateKey(now));
    }
  }

  // Step 1: build the PDF and show it in the preview modal (no download yet).
  async function handleExportWeekly(input: WeeklyReportExportInput) {
    setWeeklyExporting(true);
    try {
      const weeks = input.range
        ? buildWeeklyReportWeeks(
          timeLogs,
          input.range.from,
          input.range.to,
          getFirstLogDate(timeLogs)
        )
        : [{ weekNo: input.weekNo, rows: buildWeeklyReportRows(timeLogs, input.weekDate) }];

      if (weeks.length === 0) {
        toastMutationError(
          new Error("No time logs fall within the selected dates."),
          "Nothing to export"
        );
        return;
      }

      const middle = student!.middle_name
        ? ` ${student!.middle_name[0].toUpperCase()}.`
        : "";
      const lastName = student!.last_name;
      const fileName =
        weeks.length === 1
          ? `weekly-report-week-${weeks[0].weekNo}-${lastName}.pdf`
          : `weekly-report-weeks-${weeks[0].weekNo}-to-${weeks[weeks.length - 1].weekNo}-${lastName}.pdf`;

      const { blob, fileName: builtName } = await buildWeeklyReportPdf({
        studentName: `${lastName}, ${student!.first_name}${middle}`,
        weeks,
        supervisorBy: {
          name: supervisorName ?? "",
          title: supervisorTitle,
          organization: assignedCompany?.name,
        },
        studentBy: { name: fullName },
        school: { college: student!.section?.course?.name },
        logos: { left: OCCLOGO, right: logoUrl },
        fileName,
      });
      setWeeklyPreview({ blob, url: URL.createObjectURL(blob), fileName: builtName });
      setWeeklyOpen(false);
    } catch (err) {
      toastMutationError(err, "Failed to generate weekly report");
    } finally {
      setWeeklyExporting(false);
    }
  }

  // Step 2: the user is happy with the preview and downloads it.
  function handleDownloadWeekly() {
    if (!weeklyPreview) return;
    downloadPdfBlob(weeklyPreview.blob, weeklyPreview.fileName);
    toastMutationSuccess("Weekly report downloaded");
    setWeeklyPreview(null);
  }

  if (isLoading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <Loader2
          className="animate-spin text-[var(--color-accent)]"
          size={28}
        />
      </div>
    );
  }

  if (isError || !student) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-3">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center max-w-md">
          <AlertCircle className="mx-auto text-red-600 mb-2" size={32} />
          <h2 className="text-lg font-semibold text-red-900">
            Student Not Found
          </h2>
          <p className="text-xs text-red-700 mt-1">
            Unable to load details for this student record.
          </p>
          <button
            onClick={() => navigate(-1)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-red-900 border border-red-200 shadow-sm hover:bg-red-100/50"
          >
            <ArrowLeft size={14} /> Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="space-y-6 pb-12">
      {/* Header Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] shadow-[var(--shadow-soft)] transition hover:bg-slate-50"
        >
          <ArrowLeft size={14} /> Back to Directory
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFaceOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-line)] bg-white px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] shadow-[var(--shadow-soft)] transition hover:bg-slate-50"
          >
            <ScanFace size={14} />
            {face
              ? face.review_status === "approved"
                ? "Face validated"
                : face.review_status === "rejected"
                  ? "Face rejected"
                  : "Review face"
              : "No face enrolled"}
          </button>

          {/* Only offered while the student has an active enrollment */}
          {currentEnrollment && isCoordinator && (
            <button
              type="button"
              onClick={() => setFailDialogOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-600 shadow-[var(--shadow-soft)] transition hover:bg-rose-50"
            >
              <UserX size={14} /> Mark as failed
            </button>
          )}
        </div>
      </div>

      {/* Profile Overview Card */}
      <div className="rounded-2xl border border-[var(--color-line)] bg-white p-6 shadow-[var(--shadow-soft)] space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setFaceOpen(true)}
              aria-label="View enrolled face"
              className="shrink-0 rounded-2xl transition hover:opacity-90"
            >
              <StudentFaceAvatar
                url={face?.url}
                initials={`${student.first_name[0]}${student.last_name[0]}`}
                status={face?.review_status ?? "none"}
                size="lg"
              />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-[var(--color-ink)]">
                  {fullName}
                </h1>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600 uppercase tracking-wide">
                  {student.is_active ? "Active" : "Inactive"}
                </span>
                {endedStatus && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${endedStatus === "completed"
                      ? "bg-emerald-50 text-emerald-600"
                      : "bg-rose-50 text-rose-600"
                      }`}
                  >
                    {endedStatus}
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-[var(--color-muted)] mt-0.5">
                Student ID:{" "}
                <span className="font-mono font-semibold text-[var(--color-ink)]">
                  {student.student_number}
                </span>
              </p>
              {student.email && (
                <a
                  href={`mailto:${student.email}`}
                  className="mt-0.5 inline-flex items-center gap-1 text-xs text-[var(--color-muted)] hover:text-[var(--color-accent)] transition-colors"
                >
                  <Mail size={12} />
                  {student.email}
                </a>
              )}
            </div>
          </div>

          {/* Section, School Year & Program Badges */}
          <div className="flex flex-wrap gap-2.5">
            {student.section && (
              <div className="rounded-xl border border-[var(--color-line)] bg-slate-50 px-3.5 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                  Section
                </p>
                <p className="text-xs font-bold text-[var(--color-ink)]">
                  {student.section.name}
                </p>
              </div>
            )}

            {(student.section?.school_year?.name || student.section?.schoolYear?.name) && (
              <div className="rounded-xl border border-[var(--color-line)] bg-amber-50/60 px-3.5 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-amber-700">
                  School Year
                </p>
                <p className="text-xs font-bold text-amber-900">
                  {student.section?.school_year?.name ?? student.section?.schoolYear?.name}
                </p>
              </div>
            )}

            {student.section?.course && (
              <div className="rounded-xl border border-[var(--color-line)] bg-indigo-50/50 px-3.5 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-indigo-500">Program</p>
                <p className="text-xs font-bold text-indigo-900">
                  {student.section.course.code}
                </p>
              </div>
            )}

            {student.section?.course_major && (
              <div className="rounded-xl border border-[var(--color-line)] bg-purple-50/50 px-3.5 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-purple-500">
                  Major
                </p>
                <p className="text-xs font-bold text-purple-900">
                  {student.section.course_major.code}
                </p>
              </div>
            )}

            {student.section?.coordinator && (
              <div className="rounded-xl border border-[var(--color-line)] bg-sky-50/50 px-3.5 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-sky-500">
                  Coordinator
                </p>
                <p className="text-xs font-bold text-sky-900">
                  {student.section.coordinator.name}
                </p>
              </div>
            )}

            {avgScore !== null && (
              <div className="rounded-xl border border-[var(--color-line)] bg-amber-50/60 px-3.5 py-2">
                <p className="text-[10px] font-medium uppercase tracking-wider text-amber-600">
                  Avg. Evaluation Score
                </p>
                <p className="flex items-center gap-1 text-xs font-bold text-amber-900">
                  <Star size={11} className="fill-amber-500 text-amber-500" />
                  {avgScore.toFixed(1)}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="border-t border-[var(--color-line)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
            <span className="font-semibold text-[var(--color-ink)]">
              OJT Hours Rendered
            </span>
            <span className="font-bold text-[var(--color-accent)]">
              {formatDuration(totalMinutes)} / {requiredHours} hrs ({progressPercent}%)
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="h-full rounded-full bg-gradient-to-r from-[var(--color-accent)] to-indigo-600"
            />
          </div>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="flex border-b border-[var(--color-line)] gap-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab("overview")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition whitespace-nowrap ${activeTab === "overview"
            ? "border-[var(--color-accent)] text-[var(--color-accent)]"
            : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
        >
          <Building2 size={16} /> Placement
        </button>
        <button
          onClick={() => setActiveTab("timelogs")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition whitespace-nowrap ${activeTab === "timelogs"
            ? "border-[var(--color-accent)] text-[var(--color-accent)]"
            : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
        >
          <Clock size={16} /> Time Logs ({timeLogs.length})
        </button>
        <button
          onClick={() => setActiveTab("reports")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition whitespace-nowrap ${activeTab === "reports"
            ? "border-[var(--color-accent)] text-[var(--color-accent)]"
            : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
        >
          <FileText size={16} /> Documents ({documents.length})
        </button>
        <button
          onClick={() => setActiveTab("evaluations")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition whitespace-nowrap ${activeTab === "evaluations"
            ? "border-[var(--color-accent)] text-[var(--color-accent)]"
            : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
        >
          <ClipboardCheck size={16} /> Evaluations ({evaluations.length})
        </button>
        <button
          onClick={() => setActiveTab("geo_excursions")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition whitespace-nowrap ${activeTab === "geo_excursions"
            ? "border-[var(--color-accent)] text-[var(--color-accent)]"
            : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
            }`}
        >
          <Map size={16} /> Excursions ({excursions.length})
        </button>
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {/* TAB 1: Company & Supervisor Schedule */}
        {(activeTab === "overview" || activeTab === "company") && (
          <motion.div
            key="tab-company"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="grid gap-6 md:grid-cols-2"
          >
            {/* Assigned Company Info */}
            <div className="rounded-2xl border border-[var(--color-line)] bg-white p-6 shadow-[var(--shadow-soft)] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                    <Building2 size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--color-ink)]">
                      Assigned Company
                    </h3>
                    <p className="text-xs text-[var(--color-muted)]">
                      Current deployment location
                    </p>
                  </div>
                </div>
                {assignedCompany && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600 uppercase">
                    Assigned
                  </span>
                )}
              </div>

              {assignedCompany ? (
                <div className="space-y-3.5 pt-2 border-t border-[var(--color-line)]">
                  <div>
                    <p className="text-sm font-bold text-[var(--color-ink)]">
                      {assignedCompany.name}
                    </p>
                  </div>

                  {assignedCompany.address && (
                    <div className="flex items-start gap-2.5 text-xs text-[var(--color-muted)]">
                      <MapPin
                        size={15}
                        className="shrink-0 text-slate-400 mt-0.5"
                      />
                      <span>{assignedCompany.address}</span>
                    </div>
                  )}

                  {supervisorName && (
                    <div className="flex items-start gap-2.5 text-xs text-[var(--color-muted)]">
                      <Briefcase
                        size={15}
                        className="shrink-0 text-slate-400 mt-0.5"
                      />
                      <span>
                        Supervisor:{" "}
                        <strong className="text-[var(--color-ink)]">
                          {supervisorName}
                        </strong>
                        {supervisorTitle ? ` (${supervisorTitle})` : ""}
                      </span>
                    </div>
                  )}

                  {assignedCompany.contact_person && (
                    <div className="flex items-center gap-2.5 text-xs text-[var(--color-muted)]">
                      <User size={15} className="shrink-0 text-slate-400" />
                      <span>
                        Contact:{" "}
                        <strong className="text-[var(--color-ink)]">
                          {assignedCompany.contact_person}
                        </strong>
                      </span>
                    </div>
                  )}

                  {assignedCompany.contact_email && (
                    <div className="flex items-center gap-2.5 text-xs text-[var(--color-muted)]">
                      <Mail size={15} className="shrink-0 text-slate-400" />
                      <a
                        href={`mailto:${assignedCompany.contact_email}`}
                        className="text-sky-600 hover:underline"
                      >
                        {assignedCompany.contact_email}
                      </a>
                    </div>
                  )}

                  {assignedCompany.contact_phone && (
                    <div className="flex items-center gap-2.5 text-xs text-[var(--color-muted)]">
                      <Phone size={15} className="shrink-0 text-slate-400" />
                      <span>{assignedCompany.contact_phone}</span>
                    </div>
                  )}

                  {assignedCompany.geofence_enabled && (
                    <div className="flex items-center gap-2 rounded-xl bg-emerald-50/70 p-2.5 text-xs text-emerald-800 font-medium">
                      <ShieldCheck size={16} className="text-emerald-600" />
                      <span>
                        Geofencing Active (
                        {assignedCompany.geofence_radius_meters ?? 100}m radius)
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-8 text-center border-t border-[var(--color-line)]">
                  <Building2
                    className="mx-auto text-slate-300 mb-2"
                    size={32}
                  />
                  <p className="text-sm font-medium text-[var(--color-ink)]">
                    Not Assigned to a Company
                  </p>
                  <p className="text-xs text-[var(--color-muted)] mt-1">
                    This student has not yet been placed in an internship
                    company.
                  </p>
                </div>
              )}
            </div>

            {/* Supervisor Created Schedule */}
            <div className="rounded-2xl border border-[var(--color-line)] bg-white p-6 shadow-[var(--shadow-soft)] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Calendar size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--color-ink)]">
                      Company Work Schedule
                    </h3>
                    <p className="text-xs text-[var(--color-muted)]">
                      Created by company supervisor
                    </p>
                  </div>
                </div>
                <Briefcase size={18} className="text-indigo-400" />
              </div>

              {companySchedules.length > 0 ? (
                <div className="space-y-3 pt-2 border-t border-[var(--color-line)]">
                  {companySchedules.map((schedule) => (
                    <div
                      key={schedule.id}
                      className="rounded-xl border border-[var(--color-line)] bg-slate-50/70 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-indigo-900">
                          Work Shift Schedule
                        </span>
                        {schedule.start_date && (
                          <span className="text-[var(--color-muted)]">
                            Effective: {formatDateReadable(schedule.start_date)}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center text-xs pt-1">
                        <div className="rounded-lg bg-white p-2 border border-[var(--color-line)]">
                          <p className="text-[10px] text-[var(--color-muted)] uppercase">
                            Time In
                          </p>
                          <p className="font-bold text-emerald-700 mt-0.5">
                            {formatTime12Hour(schedule.time_in)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-[var(--color-line)]">
                          <p className="text-[10px] text-[var(--color-muted)] uppercase">
                            Lunch Break
                          </p>
                          <p className="font-bold text-amber-700 mt-0.5">
                            {formatTime12Hour(schedule.lunch_break)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-white p-2 border border-[var(--color-line)]">
                          <p className="text-[10px] text-[var(--color-muted)] uppercase">
                            Time Out
                          </p>
                          <p className="font-bold text-rose-700 mt-0.5">
                            {formatTime12Hour(schedule.time_out)}
                          </p>
                        </div>
                      </div>

                      {schedule.creator?.user && (
                        <p className="text-[11px] text-[var(--color-muted)] pt-1">
                          Supervisor:{" "}
                          <strong className="text-[var(--color-ink)]">
                            {schedule.creator.user.name}
                          </strong>
                          {schedule.creator.position_title
                            ? ` (${schedule.creator.position_title})`
                            : ""}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : student.ojt_schedule ? (
                <div className="space-y-3 pt-2 border-t border-[var(--color-line)]">
                  <div className="rounded-xl border border-[var(--color-line)] bg-slate-50 p-4 space-y-2">
                    <p className="text-xs font-semibold text-indigo-900">
                      Standard OJT Target Schedule
                    </p>
                    <div className="flex items-center justify-between text-xs text-[var(--color-muted)]">
                      <span>
                        Hours / Day:{" "}
                        <strong className="text-[var(--color-ink)]">
                          {student.ojt_schedule.hours_per_day} hrs
                        </strong>
                      </span>
                      <span>
                        Days / Week:{" "}
                        <strong className="text-[var(--color-ink)]">
                          {student.ojt_schedule.days_per_week} days
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center border-t border-[var(--color-line)]">
                  <Calendar className="mx-auto text-slate-300 mb-2" size={32} />
                  <p className="text-sm font-medium text-[var(--color-ink)]">
                    No Schedule Configured
                  </p>
                  <p className="text-xs text-[var(--color-muted)] mt-1">
                    The company supervisor has not set a specific shift schedule
                    yet.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* TAB 2: Time Logs */}
        {activeTab === "timelogs" && (
          <motion.div
            key="tab-timelogs"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[var(--color-ink)]">
                  Student Time Logs
                </h3>
                <span className="text-xs text-[var(--color-muted)] font-medium">
                  Total: {filteredTimeLogs.length} entries · {formatDuration(filteredMinutes)} rendered
                  {hasRange && ` (filtered from ${timeLogs.length})`}
                </span>
              </div>
              <TimeLogToolbar
                view={timeLogView}
                onViewChange={setTimeLogView}
                onExportWeekly={() => setWeeklyOpen(true)}
                onExportDtr={() => setExportOpen(true)}
              />
            </div>

            {/* Date range filter */}
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-[var(--shadow-soft)]">
              <div className="flex items-end gap-2">
                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                    From
                  </span>
                  <input
                    type="date"
                    value={rangeFrom}
                    max={rangeTo || undefined}
                    onChange={(e) => setRangeFrom(e.target.value)}
                    className="rounded-lg border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                  />
                </label>
                <span className="pb-2 text-xs text-[var(--color-muted)]">to</span>
                <label className="space-y-1">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                    To
                  </span>
                  <input
                    type="date"
                    value={rangeTo}
                    min={rangeFrom || undefined}
                    onChange={(e) => setRangeTo(e.target.value)}
                    className="rounded-lg border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                {(
                  [
                    { key: "this_month", label: "This month" },
                    { key: "last_month", label: "Last month" },
                    { key: "last_30", label: "Last 30 days" },
                    { key: "all", label: "All time" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => applyRangePreset(p.key)}
                    className="rounded-full border border-[var(--color-line)] bg-white px-3 py-1 text-[11px] font-semibold text-[var(--color-muted)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="ml-auto flex items-center gap-3 pb-0.5">
                <p className="text-xs text-[var(--color-muted)]">
                  Showing{" "}
                  <span className="font-semibold text-[var(--color-ink)]">
                    {filteredTimeLogs.length}
                  </span>{" "}
                  of {timeLogs.length} entries
                </p>
                {hasRange && (
                  <button
                    type="button"
                    onClick={() => applyRangePreset("all")}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] transition hover:bg-slate-50"
                  >
                    <X size={12} /> Clear
                  </button>
                )}
              </div>
            </div>

            {filteredTimeLogs.length > 0 && timeLogView === "dtr" ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--color-muted)]">
                      Daily Time Record
                    </p>
                    <p className="text-sm font-bold text-[var(--color-ink)]">
                      {fullName}
                      {assignedCompany ? ` · ${assignedCompany.name}` : ""}
                    </p>
                  </div>
                  <select
                    value={activeDtrKey ?? ""}
                    onChange={(e) => setDtrMonthKey(e.target.value)}
                    className="rounded-lg border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
                  >
                    {dtrMonthKeys.map((key) => {
                      const [y, m] = key.split("-").map(Number);
                      return (
                        <option key={key} value={key}>
                          {MONTHS[m - 1]} {y}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {dtr && (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-center text-xs">
                      <thead className="bg-slate-50/80 font-semibold text-[var(--color-ink)]">
                        <tr>
                          <th rowSpan={2} className="border border-[var(--color-line)] px-2 py-2">Day</th>
                          <th colSpan={2} className="border border-[var(--color-line)] px-2 py-1">A.M.</th>
                          <th colSpan={2} className="border border-[var(--color-line)] px-2 py-1">P.M.</th>
                          <th colSpan={2} className="border border-[var(--color-line)] px-2 py-1">Undertime</th>
                          <th rowSpan={2} className="border border-[var(--color-line)] px-2 py-2">Total Time</th>
                        </tr>
                        <tr>
                          {["Time In", "Time Out", "Time In", "Time Out", "Hours", "Min."].map((h, i) => (
                            <th key={i} className="border border-[var(--color-line)] px-2 py-1 text-[10px]">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {dtr.rows.slice(0, dtr.daysInMonth).map((row) => (
                          <tr key={row[0]} className="hover:bg-slate-50/60">
                            {row.map((cell, i) => (
                              <td
                                key={i}
                                className={`border border-[var(--color-line)] px-2 py-1.5 ${i === 0
                                  ? "font-bold text-[var(--color-ink)]"
                                  : i === 7
                                    ? "whitespace-nowrap font-semibold text-indigo-600"
                                    : "text-[var(--color-muted)]"
                                  }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50/80 font-bold text-[var(--color-ink)]">
                        <tr>
                          <td colSpan={5} className="border border-[var(--color-line)] px-3 py-2 text-left">
                            Total
                          </td>
                          <td className="border border-[var(--color-line)] px-2 py-2">
                            {Math.floor(dtr.underTotal / 60)}
                          </td>
                          <td className="border border-[var(--color-line)] px-2 py-2">
                            {dtr.underTotal % 60}
                          </td>
                          <td className="whitespace-nowrap border border-[var(--color-line)] px-2 py-2 text-indigo-600">
                            {formatDuration(dtr.workedTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            ) : filteredTimeLogs.length > 0 ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--color-line)] bg-slate-50/80 font-semibold text-[var(--color-muted)] uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3">Arrival</th>
                        <th className="px-4 py-3">Day</th>
                        <th className="px-4 py-3">Time In</th>
                        <th className="px-4 py-3">Time Out</th>
                        <th className="px-4 py-3">Duration</th>
                        <th className="px-4 py-3">Verification</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {pagedTimeLogs.map((log) => {
                        const duration =
                          log.duration_minutes != null
                            ? formatDuration(log.duration_minutes)
                            : "In Progress";

                        return (
                          <tr
                            key={log.id}
                            className="hover:bg-slate-50/60 transition"
                          >
                            <td className="px-4 py-3">
                              <SessionBadge value={log.session_period} />
                            </td>
                            <td className="px-4 py-3">
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                {formatWeekday(log.time_in)}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-[var(--color-muted)]">
                              {new Date(log.time_in).toLocaleString([], {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </td>
                            <td className="px-4 py-3 text-[var(--color-muted)]">
                              {log.time_out ? (
                                <div>
                                  <span>
                                    {new Date(log.time_out).toLocaleString([], {
                                      month: "short",
                                      day: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                  {log.system_note && (
                                    <span className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                                      <AlertCircle size={11} />
                                      {log.system_note}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="font-semibold text-amber-600">Active Shift</span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-bold text-indigo-600">
                              {duration}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${log.verification_method === "auto_closed_missed_punch_out"
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-blue-50 text-blue-700"
                                  }`}
                              >
                                {verificationLabel(log.verification_method)}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => setViewingTimeLogId(log.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-600 shadow-sm hover:bg-sky-50 transition whitespace-nowrap"
                              >
                                <ExternalLink size={12} /> View
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {/* Pagination */}
                {timeLogTotalPages > 1 && (
                  <div className="flex flex-col gap-3 border-t border-[var(--color-line)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-[var(--color-muted)]">
                      Page{" "}
                      <span className="font-semibold text-[var(--color-ink)]">
                        {timeLogPage}
                      </span>{" "}
                      of {timeLogTotalPages} &middot;{" "}
                      {filteredTimeLogs.length} entries
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={timeLogPage === 1}
                        onClick={() => setTimeLogPage(1)}
                        className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-sm transition hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        &laquo;
                      </button>
                      <button
                        type="button"
                        disabled={timeLogPage === 1}
                        onClick={() => setTimeLogPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-sm transition hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        &lsaquo; Prev
                      </button>
                      {Array.from({ length: timeLogTotalPages }, (_, i) => i + 1)
                        .filter(
                          (p) =>
                            p === 1 ||
                            p === timeLogTotalPages ||
                            Math.abs(p - timeLogPage) <= 1
                        )
                        .reduce<(number | "...")[]>((acc, p, idx, arr) => {
                          if (idx > 0 && p - (arr[idx - 1] as number) > 1)
                            acc.push("...");
                          acc.push(p);
                          return acc;
                        }, [])
                        .map((p, idx) =>
                          p === "..." ? (
                            <span
                              key={`ellipsis-${idx}`}
                              className="px-1 text-[11px] text-[var(--color-muted)]"
                            >
                              &hellip;
                            </span>
                          ) : (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setTimeLogPage(p as number)}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-sm transition ${p === timeLogPage
                                ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-white"
                                : "border-[var(--color-line)] bg-white text-[var(--color-ink)] hover:bg-slate-50"
                                }`}
                            >
                              {p}
                            </button>
                          )
                        )}
                      <button
                        type="button"
                        disabled={timeLogPage === timeLogTotalPages}
                        onClick={() =>
                          setTimeLogPage((p) => Math.min(timeLogTotalPages, p + 1))
                        }
                        className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-sm transition hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Next &rsaquo;
                      </button>
                      <button
                        type="button"
                        disabled={timeLogPage === timeLogTotalPages}
                        onClick={() => setTimeLogPage(timeLogTotalPages)}
                        className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] shadow-sm transition hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        &raquo;
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--color-line)] bg-white p-12 text-center shadow-[var(--shadow-soft)]">
                <Clock className="mx-auto text-slate-300 mb-2" size={32} />
                <p className="text-sm font-medium text-[var(--color-ink)]">
                  {timeLogs.length === 0
                    ? "No Time Logs Recorded"
                    : "No Time Logs in This Range"}
                </p>
                <p className="text-xs text-[var(--color-muted)] mt-1">
                  {timeLogs.length === 0
                    ? "This student has not submitted any time logs yet."
                    : "Try a wider date range or clear the filter."}
                </p>
                {hasRange && (
                  <button
                    type="button"
                    onClick={() => applyRangePreset("all")}
                    className="mt-3 text-xs font-semibold text-[var(--color-accent)] hover:underline"
                  >
                    Clear filter
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}

        {/* TAB: Geofence Excursions */}
        {activeTab === "geo_excursions" && (
          <motion.div
            key="tab-excursions"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--color-ink)]">
                Geofence Excursions
              </h3>
              <span className="text-xs text-[var(--color-muted)] font-medium">
                {excursions.length} recorded incident{excursions.length !== 1 ? 's' : ''}
              </span>
            </div>

            {excursions.length > 0 ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--color-line)] bg-slate-50/80 font-semibold text-[var(--color-muted)] uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3">Session</th>
                        <th className="px-4 py-3">Excursion Start</th>
                        <th className="px-4 py-3">Excursion End</th>
                        <th className="px-4 py-3">Duration</th>
                        <th className="px-4 py-3">Reason</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {excursions.map((exc) => {
                        const timeLog = timeLogs.find(
                          (l) => l.id === exc.time_log_id
                        );
                        // session_period now holds early / on_time / late, so label by date instead
                        const session = logDateLabel(timeLog);
                        const isActive =
                          !exc.return_at || exc.status === "active";

                        return (
                          <tr
                            key={exc.id}
                            className="hover:bg-slate-50/60 transition"
                          >
                            <td className="px-4 py-3 font-semibold text-[var(--color-ink)]">
                              {session ?? '--'}
                            </td>
                            <td className="px-4 py-3 text-[var(--color-muted)]">
                              {formatDateTime(exc.exit_at)}
                            </td>
                            <td className="px-4 py-3 text-[var(--color-muted)]">
                              {isActive ? (
                                <span className="font-semibold text-amber-600">
                                  Active Incident
                                </span>
                              ) : (
                                formatDateTime(exc.return_at)
                              )}
                            </td>
                            <td className="px-4 py-3 font-bold text-rose-600">
                              {formatSeconds(exc.duration_seconds)}
                            </td>
                            <td className="px-4 py-3">
                              <span className="text-[var(--color-muted)] italic max-w-[150px] truncate block">
                                {exc.reason || "No reason specified"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => setViewingExcursion(exc)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--color-accent)] shadow-sm hover:bg-slate-50 transition whitespace-nowrap"
                              >
                                <Map size={12} /> View Map
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--color-line)] bg-white p-12 text-center shadow-[var(--shadow-soft)]">
                <Map className="mx-auto text-slate-300 mb-2" size={32} />
                <p className="text-sm font-medium text-[var(--color-ink)]">
                  Clean Record (No Excursions)
                </p>
                <p className="text-xs text-[var(--color-muted)] mt-1">
                  This student has never exited the geofence perimeter while timed in.
                </p>
              </div>
            )}
          </motion.div>
        )}

        {/* TAB 3: Weekly Reports & Documents */}
        {activeTab === "reports" && (
          <motion.div
            key="tab-reports"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[var(--color-ink)]">
                  {docFilter === "requirements"
                    ? "Document Requirements"
                    : "Daily & Weekly Reports"}
                </h3>
                <span className="text-xs text-[var(--color-muted)] font-medium">
                  {visibleDocuments.length} document{visibleDocuments.length === 1 ? "" : "s"} on record
                </span>
              </div>

              <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-slate-50 p-1">
                {(
                  [
                    { key: "requirements", label: "Requirements", count: requirementDocs.length },
                    { key: "reports", label: "Daily / Weekly Reports", count: reportDocs.length },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setDocFilter(opt.key)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${docFilter === opt.key
                      ? "bg-white text-[var(--color-accent)] shadow-sm"
                      : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                      }`}
                  >
                    {opt.label} ({opt.count})
                  </button>
                ))}
              </div>
            </div>

            {visibleDocuments.length > 0 ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--color-line)] bg-slate-50/80 font-semibold text-[var(--color-muted)] uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3">Document</th>
                        <th className="px-4 py-3">File</th>
                        <th className="px-4 py-3">Uploaded</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Remarks</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {visibleDocuments.map((doc) => {
                        const statusColor =
                          doc.review_status === "approved"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : doc.review_status === "rejected"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-amber-50 text-amber-700 border-amber-200";

                        const remark =
                          doc.review_status === "rejected"
                            ? doc.rejection_reason
                            : doc.notes;

                        return (
                          <tr
                            key={doc.id}
                            className="hover:bg-slate-50/60 transition align-top"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <FileCheck
                                  className="text-indigo-600 shrink-0"
                                  size={15}
                                />
                                <span className="font-semibold text-[var(--color-ink)]">
                                  {doc.document_type?.name ||
                                    doc.document_requirement?.title ||
                                    "Document"}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[var(--color-muted)] font-mono max-w-[180px] truncate">
                              {doc.original_filename}
                            </td>
                            <td className="px-4 py-3 text-[var(--color-muted)] whitespace-nowrap">
                              {new Date(doc.uploaded_at).toLocaleDateString(
                                "en-US",
                                {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                }
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${statusColor}`}
                              >
                                {doc.review_status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-[var(--color-muted)] max-w-xs">
                              {remark ? (
                                <span
                                  className={
                                    doc.review_status === "rejected"
                                      ? "text-rose-600"
                                      : ""
                                  }
                                >
                                  {remark}
                                </span>
                              ) : (
                                "--"
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    id: doc.id,
                                    title: doc?.document_requirement?.title ?? doc.original_filename ?? "Document",
                                    filename: doc?.original_filename,
                                    fileSize: doc?.file_size ?? undefined,
                                    mimeType: doc?.mime_type ?? undefined,
                                    notes: doc.notes,
                                    status: doc.review_status,
                                    rejectionReason: doc.rejection_reason,
                                    reviewedAt: doc.reviewed_at,
                                    reviewedByName: doc?.reviewed_by?.name,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-600 shadow-sm hover:bg-sky-50 transition whitespace-nowrap"
                              >
                                <ExternalLink size={12} /> View
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--color-line)] bg-white p-12 text-center shadow-[var(--shadow-soft)]">
                <FileText className="mx-auto text-slate-300 mb-2" size={32} />
                <p className="text-sm font-medium text-[var(--color-ink)]">
                  {docFilter === "requirements"
                    ? "No Requirements Uploaded"
                    : "No Reports Uploaded"}
                </p>
                <p className="text-xs text-[var(--color-muted)] mt-1">
                  {docFilter === "requirements"
                    ? "Required documents will appear here once submitted by the student."
                    : "Daily and weekly reports will appear here once submitted by the student."}
                </p>
              </div>
            )}
          </motion.div>
        )}

        {/* TAB 4: Evaluations */}
        {activeTab === "evaluations" && (
          <motion.div
            key="tab-evaluations"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            {evaluations.length > 0 ? (
              <div className="space-y-3">
                {evaluations.map((evaluation) => {
                  const isSubmitted = evaluation.status === "submitted";
                  return (
                    <div
                      key={evaluation.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--color-line)] bg-white p-4 shadow-[var(--shadow-soft)]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                          <ClipboardCheck size={18} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[var(--color-ink)] truncate">
                            {evaluation.template.title}
                          </p>
                          <p className="text-[11px] text-[var(--color-muted)]">
                            {isSubmitted
                              ? `Submitted ${formatDateReadable(
                                evaluation.submitted_at
                              )}`
                              : `Sent ${formatDateReadable(
                                evaluation.created_at
                              )} · awaiting response`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {isSubmitted && evaluation.computed_score != null && (
                          <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">
                            <Star
                              size={11}
                              className="fill-amber-500 text-amber-500"
                            />
                            {Number(evaluation.computed_score).toFixed(1)}
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${isSubmitted
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-amber-200 bg-amber-50 text-amber-700"
                            }`}
                        >
                          {evaluation.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewingEvaluation(evaluation)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-white px-3 py-1.5 text-[11px] font-semibold text-sky-600 shadow-sm hover:bg-sky-50 transition"
                        >
                          <ExternalLink size={12} /> View
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--color-line)] bg-white p-12 text-center shadow-[var(--shadow-soft)]">
                <ClipboardCheck
                  className="mx-auto text-slate-300 mb-2"
                  size={32}
                />
                <p className="text-sm font-medium text-[var(--color-ink)]">
                  No Evaluations Yet
                </p>
                <p className="text-xs text-[var(--color-muted)] mt-1">
                  Evaluations sent by the coordinator or company supervisor will
                  appear here once submitted.
                </p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {viewingEvaluation && (
          <motion.div
            key="evaluation-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
            onClick={() => setViewingEvaluation(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[var(--color-line)] bg-[var(--color-paper,#FAF9F5)]"
            >
              {/* Cover sheet -- stays fixed, only the item list scrolls */}
              <div className="shrink-0 border-t-2 border-b border-[var(--color-ink)] bg-[var(--color-paper,#FAF9F5)] px-7 py-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[11px] text-[var(--color-muted)]">
                      On-the-job training evaluation
                    </p>
                    <h2
                      className="mt-1 truncate text-xl font-semibold text-[var(--color-ink)]"
                      style={{ fontFamily: '"Source Serif 4", Georgia, serif' }}
                    >
                      {viewingEvaluation.template.title}
                    </h2>
                    {viewingEvaluation.template.description && (
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-muted)] line-clamp-2">
                        {viewingEvaluation.template.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingEvaluation(null)}
                    aria-label="Close"
                    className="shrink-0 rounded p-1.5 text-[var(--color-muted)] transition hover:bg-slate-100 hover:text-[var(--color-ink)]"
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <path
                        d="M3.5 3.5l9 9M12.5 3.5l-9 9"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>

                {/* Meta row: status, score, date */}
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--color-line)] pt-3 text-xs text-[var(--color-muted)]">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${viewingEvaluation.status === "submitted"
                        ? "bg-emerald-600"
                        : "bg-amber-500"
                        }`}
                    />
                    <span className="font-medium text-[var(--color-ink)]">
                      {viewingEvaluation.status === "submitted"
                        ? "Submitted"
                        : "Pending"}
                    </span>
                  </span>

                  {viewingEvaluation.status === "submitted" &&
                    viewingEvaluation.computed_score != null && (
                      <span>
                        Score{" "}
                        <span className="font-medium text-[var(--color-ink)]">
                          {Number(viewingEvaluation.computed_score).toFixed(1)}
                        </span>
                      </span>
                    )}

                  <span>
                    {viewingEvaluation.status === "submitted"
                      ? formatDateReadable(viewingEvaluation.submitted_at)
                      : `Sent ${formatDateReadable(
                        viewingEvaluation.created_at
                      )}`}
                  </span>
                </div>
              </div>

              {/* Item list -- the scrollable region */}
              <div className="min-h-0 flex-1 overflow-y-auto">
                {[...viewingEvaluation.template.items]
                  .sort((a, b) => a.sort_order - b.sort_order)
                  .map((item, index) => {
                    const response = getResponseFor(viewingEvaluation, item.id);
                    const options = parseItemOptions(item.options);
                    const hasResponse = response != null;
                    const ratingMax = options?.max ?? 5;

                    return (
                      <div
                        key={item.id}
                        className={`flex gap-4 px-7 py-5 ${index !== 0
                          ? "border-t border-[var(--color-line)]"
                          : ""
                          }`}
                      >
                        <span
                          className="mt-0.5 shrink-0 text-xs text-[var(--color-accent)]"
                          style={{
                            fontFamily: '"Source Serif 4", Georgia, serif',
                          }}
                        >
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--color-ink)]">
                            {item.label}
                          </p>

                          <div className="mt-2.5">
                            {!hasResponse ? (
                              <p className="text-xs text-[var(--color-muted)]">
                                No response yet
                              </p>
                            ) : item.item_type === "rating" ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center gap-1.5">
                                  {Array.from({ length: ratingMax }).map(
                                    (_, i) => {
                                      const boxValue = i + 1;
                                      const isFilled =
                                        boxValue <= Number(response);
                                      return (
                                        <span
                                          key={i}
                                          className={`flex h-7 w-7 items-center justify-center rounded border text-xs font-medium ${isFilled
                                            ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-white"
                                            : "border-[var(--color-line)] text-[var(--color-muted)]"
                                            }`}
                                        >
                                          {boxValue}
                                        </span>
                                      );
                                    }
                                  )}
                                </div>
                                <span className="text-xs text-[var(--color-muted)]">
                                  {response} / {ratingMax}
                                </span>
                              </div>
                            ) : Array.isArray(response) ? (
                              <div className="flex flex-wrap gap-1.5">
                                {response.map((val, i) => (
                                  <span
                                    key={i}
                                    className="rounded border border-[var(--color-line)] px-2 py-0.5 text-[11px] text-[var(--color-ink)]"
                                  >
                                    {val}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="rounded border border-[var(--color-line)] bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[var(--color-ink)]">
                                {response}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </motion.div>
          </motion.div>
        )}
        {previewDoc && (
          <DocumentPreviewModal
            key="document-preview"
            visible={!!previewDoc}
            onClose={() => setPreviewDoc(null)}
            fetchUrl={`${import.meta.env.VITE_API_URL?.replace(
              /\/$/,
              ""
            )}/student/documents/${previewDoc.id}/view`}
            title={previewDoc.title}
            filename={previewDoc.filename}
            fileSize={previewDoc.fileSize}
            mimeType={previewDoc.mimeType}
            notes={previewDoc.notes}
            status={previewDoc.status}
            rejectionReason={previewDoc.rejectionReason}
            reviewedAt={previewDoc.reviewedAt}
            reviewedByName={previewDoc.reviewedByName}
            isSubmittingReview={updateStatus.isPending}
            onApprove={async () => {
              await updateStatus.mutateAsync({
                id: previewDoc.id,
                status: "approved",
              });
              setPreviewDoc((prev) =>
                prev ? { ...prev, status: "approved" } : prev
              );
            }}
            onReject={async (reason) => {
              await updateStatus.mutateAsync({
                id: previewDoc.id,
                status: "rejected",
                rejection_reason: reason,
              });
              setPreviewDoc((prev) =>
                prev
                  ? { ...prev, status: "rejected", rejectionReason: reason }
                  : prev
              );
            }}
          />
        )}
      </AnimatePresence>

      {/* Mark as failed -- confirmation with optional remarks */}
      <AnimatePresence>
        {failDialogOpen && (
          <motion.div
            key="fail-dialog-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
            onClick={closeFailDialog}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Mark student as failed"
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--color-line)] bg-white p-5 shadow-[var(--shadow-soft)]"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <UserX size={18} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[var(--color-ink)]">
                    Mark {fullName} as failed?
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
                    Their company placement will end and their account will be
                    deactivated until they are re-enrolled. Existing records are
                    kept.
                  </p>
                </div>
              </div>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-[var(--color-ink)]">
                  Remarks{" "}
                  <span className="font-normal text-[var(--color-muted)]">
                    (Optional)
                  </span>
                </span>
                <textarea
                  value={failRemarks}
                  onChange={(e) => setFailRemarks(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  placeholder="e.g. Did not meet the required hours"
                  className="resize-none rounded-xl border border-[var(--color-line)] px-3 py-2.5 text-sm outline-none transition focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeFailDialog}
                  disabled={updateEnrollmentStatus.isPending}
                  className="rounded-xl border border-[var(--color-line)] bg-white px-4 py-2 text-xs font-semibold text-[var(--color-ink)] transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleMarkAsFailed}
                  disabled={updateEnrollmentStatus.isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {updateEnrollmentStatus.isPending ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Saving...
                    </>
                  ) : (
                    "Mark as failed"
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <StudentFaceModal
        open={faceOpen}
        onClose={() => setFaceOpen(false)}
        studentId={student.id}
        studentName={fullName}
        face={face}
        canReview={canReviewFace}
      />

      <TimeLogDetails
        timeLogId={viewingTimeLogId}
        visible={viewingTimeLogId !== null}
        onClose={() => setViewingTimeLogId(null)}
      />

      <GeofenceExcursionDetailsModal
        isOpen={viewingExcursion !== null}
        excursion={viewingExcursion}
        geofencePolygon={assignedCompany?.geofence_polygon ?? null}
        sessionLabel={
          viewingExcursion
            ? logDateLabel(
              timeLogs.find((l) => l.id === viewingExcursion.time_log_id)
            )
            : null
        }
        onClose={() => setViewingExcursion(null)}
      />

      <ExportDTRModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        initialFrom={exportFrom}
        initialTo={exportTo}
        onCSV={(range) => exportDTRAsCSV(student, timeLogs, range)}
        onPDF={(range) => exportDTRAsPDF(student, timeLogs, range)}
      />
      <ExportWeeklyReportModal
        open={weeklyOpen}
        onClose={() => setWeeklyOpen(false)}
        onExport={(input) => void handleExportWeekly(input)}
        isExporting={weeklyExporting}
        defaultWeekDate={getLatestLogDate(timeLogs) ?? new Date()}
        firstLogDate={getFirstLogDate(timeLogs)}
        initialFrom={exportFrom}
        initialTo={exportTo}
      />
      <WeeklyReportPreviewModal
        open={weeklyPreview !== null}
        url={weeklyPreview?.url ?? null}
        fileName={weeklyPreview?.fileName ?? ""}
        onClose={() => setWeeklyPreview(null)}
        onDownload={handleDownloadWeekly}
        onChangeWeek={() => {
          setWeeklyPreview(null);
          setWeeklyOpen(true);
        }}
      />
    </section>
  );
}

export default StudentDetailsPage;
