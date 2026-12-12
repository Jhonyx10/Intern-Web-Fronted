import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import type { CSSProperties, ReactNode } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  X,
  Loader2,
  AlertCircle,
  ClipboardList,
  Repeat,
  CalendarDays,
  Layers,
  Building,
  Search,
  Check,
} from "lucide-react";
import { useCreateDocumentRequirement } from "@/lib/queries/documents";
import { useCourses } from "@/lib/queries/courses";
import { firstErrorMessage } from "@/lib/utils/errors";
import { useTheme } from "@/context/ThemeContext";

type Recurrence = "none" | "daily" | "weekly";
type DocumentType = "common" | "departmental";
type AppliesTo = "" | "male" | "female";
type FileType = "pdf" | "word" | "csv";

/* ---------- helpers ---------- */

const toISODate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const INPUT_BASE =
  "w-full rounded-xl border bg-slate-50 px-3 py-2.5 text-[13.5px] text-slate-800 outline-none transition " +
  "placeholder:text-slate-400 hover:border-slate-300 focus:bg-white focus:ring-[3px] focus:ring-[var(--color-accent-soft)]";

const inputClass = (hasError?: boolean) =>
  `${INPUT_BASE} ${hasError
    ? "border-red-300 focus:border-red-400"
    : "border-slate-200 focus:border-[var(--tc)]"
  }`;

/* ---------- small building blocks ---------- */

function Field({
  label,
  htmlFor,
  optional,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block text-[12px] font-semibold text-slate-700"
      >
        {label}
        {optional && (
          <span className="ml-1 font-normal text-slate-400">(optional)</span>
        )}
      </label>
      {children}
      {error ? (
        <p
          role="alert"
          className="mt-1.5 flex items-center gap-1 text-[11.5px] font-medium text-red-600"
        >
          <AlertCircle size={12} className="shrink-0" /> {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11.5px] leading-snug text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  themeColor,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  themeColor: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1 rounded-xl bg-slate-100 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`rounded-lg px-2 py-2 text-[12.5px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--tc)] ${active
              ? "bg-white shadow-sm"
              : "text-slate-500 hover:text-slate-700"
              }`}
            style={active ? { color: themeColor } : undefined}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function TypeCard({
  active,
  onClick,
  icon,
  title,
  description,
  themeColor,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  description: string;
  themeColor: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--tc)] ${active
        ? "bg-[var(--color-accent-soft)]"
        : "border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white"
        }`}
      style={active ? { borderColor: themeColor } : undefined}
    >
      <span
        className="mt-0.5 shrink-0"
        style={{ color: active ? themeColor : "#64748b" }}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-bold text-slate-800">{title}</span>
        <span className="mt-0.5 block text-[11.5px] leading-snug text-slate-500">
          {description}
        </span>
      </span>
    </button>
  );
}

const FILE_TYPES: { value: FileType; badge: string; label: string; color: string }[] = [
  { value: "pdf", badge: "PDF", label: ".PDF", color: "#ff1f57" },
  { value: "word", badge: "DOC", label: ".DOC, .DOCX", color: "#2b7fff" },
  { value: "csv", badge: "CSV", label: ".CSV", color: "#009688" },
];

function FileTypePicker({
  value,
  onChange,
  themeColor,
}: {
  value: FileType;
  onChange: (v: FileType) => void;
  themeColor: string;
}) {
  return (
    <div role="radiogroup" aria-label="File type" className="grid grid-cols-3 gap-2.5">
      {FILE_TYPES.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(t.value)}
            className={`relative flex flex-col items-center gap-2 rounded-2xl border px-2 py-3.5 transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--tc)] ${active
              ? "bg-[var(--color-accent-soft)]"
              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
              }`}
            style={active ? { borderColor: themeColor } : undefined}
          >
            {active && (
              <span
                className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-white"
                style={{ backgroundColor: themeColor }}
              >
                <Check size={12} strokeWidth={3} />
              </span>
            )}

            {/* Mini document: page, folded corner, text lines, type badge */}
            <span
              aria-hidden="true"
              className="relative block h-12 w-10 rounded-md border border-slate-200 bg-white shadow-sm"
            >
              <span className="absolute right-0 top-0 h-3 w-3 rounded-bl-md rounded-tr-md bg-slate-200" />
              <span className="absolute left-2 top-2.5 h-0.5 w-4 rounded bg-slate-200" />
              <span className="absolute left-2 top-4 h-0.5 w-6 rounded bg-slate-200" />
              <span
                className="absolute inset-x-0 bottom-1.5 rounded py-0.5 text-center text-[9px] font-bold leading-tight text-white"
                style={{ backgroundColor: t.color }}
              >
                {t.badge}
              </span>
            </span>

            <span className="text-[12px] font-bold text-slate-800">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- modal ---------- */

export function CreateRequirementModal({
  visible,
  onClose,
  schoolYearId,
}: {
  visible: boolean;
  onClose: () => void;
  schoolYearId?: number;
}) {
  const { themeColor } = useTheme();
  const reduceMotion = useReducedMotion();
  const createRequirement = useCreateDocumentRequirement();
  const { data: courses, isLoading: loadingCourses } = useCourses();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fileType, setFileType] = useState<FileType>("pdf");
  const [recurrence, setRecurrence] = useState<Recurrence>("none");
  const [documentType, setDocumentType] = useState<DocumentType>("common");
  // Kept separate so switching Common <-> Departmental doesn't wipe the picks
  const [departmentalIds, setDepartmentalIds] = useState<Set<number>>(new Set());
  const [appliesTo, setAppliesTo] = useState<AppliesTo>("");
  const [deadline, setDeadline] = useState("");
  const [deptQuery, setDeptQuery] = useState("");

  const [titleError, setTitleError] = useState<string | null>(null);
  const [deptError, setDeptError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const titleRef = useRef<HTMLInputElement>(null);
  const deptRef = useRef<HTMLDivElement>(null);

  const courseList = courses ?? [];
  const allCourseIds = useMemo(() => courseList.map((c) => Number(c.id)), [courseList]);

  // Derived, so there's no effect syncing state and no stale selection after reset
  const targetCourseIds = useMemo(
    () => (documentType === "common" ? allCourseIds : Array.from(departmentalIds)),
    [documentType, allCourseIds, departmentalIds]
  );

  const filteredCourses = useMemo(() => {
    const q = deptQuery.trim().toLowerCase();
    if (!q) return courseList;
    return courseList.filter(
      (c) =>
        String(c.name).toLowerCase().includes(q) ||
        String(c.code).toLowerCase().includes(q)
    );
  }, [courseList, deptQuery]);

  const isRecurring = recurrence !== "none";
  const isPending = createRequirement.isPending;
  const isDirty =
    !!title ||
    !!description ||
    fileType !== "pdf" ||
    isRecurring ||
    documentType !== "common" ||
    departmentalIds.size > 0 ||
    !!appliesTo ||
    !!deadline;

  const reset = useCallback(() => {
    setTitle("");
    setDescription("");
    setFileType("pdf");
    setRecurrence("none");
    setDocumentType("common");
    setDepartmentalIds(new Set());
    setAppliesTo("");
    setDeadline("");
    setDeptQuery("");
    setTitleError(null);
    setDeptError(null);
    setFormError(null);
  }, []);

  const handleClose = useCallback(() => {
    if (isPending) return;
    reset();
    onClose();
  }, [isPending, reset, onClose]);

  // Close on Escape
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, handleClose]);

  const toggleCourse = (id: number) => {
    setDeptError(null);
    setDepartmentalIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectVisible = () => {
    setDeptError(null);
    setDepartmentalIds((prev) => {
      const next = new Set(prev);
      filteredCourses.forEach((c) => next.add(Number(c.id)));
      return next;
    });
  };

  const clearSelection = () => setDepartmentalIds(new Set());

  const handleSubmit = async () => {
    setFormError(null);

    if (!title.trim()) {
      setTitleError("Enter a title for this requirement.");
      titleRef.current?.focus();
      return;
    }
    if (documentType === "departmental" && targetCourseIds.length === 0) {
      setDeptError("Select at least one department.");
      deptRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }

    try {
      await createRequirement.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        accepted_file_types: fileType,
        recurrence,
        document_type: documentType,
        applies_to_gender: appliesTo || undefined,
        course_ids: targetCourseIds,
        deadline_at: !isRecurring && deadline ? deadline : undefined,
        school_year_id: schoolYearId,
      });
      reset();
      onClose();
    } catch (err) {
      setFormError(
        firstErrorMessage(err, "Could not create the requirement. Try again.")
      );
    }
  };

  /* Plain-language recap shown beside the primary action */
  const summary = useMemo(() => {
    const when =
      recurrence === "daily"
        ? "Daily"
        : recurrence === "weekly"
          ? "Weekly"
          : "One-time";
    const what = { pdf: "PDF", word: "Word", csv: "CSV" }[fileType];
    const where =
      documentType === "common"
        ? allCourseIds.length > 0
          ? `all ${allCourseIds.length} departments`
          : "all departments"
        : `${departmentalIds.size} ${departmentalIds.size === 1 ? "department" : "departments"}`;
    const who =
      appliesTo === "female"
        ? "female students"
        : appliesTo === "male"
          ? "male students"
          : "all students";
    const due = !isRecurring && deadline ? `, due ${formatDate(deadline)}` : "";
    return `${when}, ${what}, ${where}, ${who}${due}`;
  }, [recurrence, fileType, documentType, allCourseIds.length, departmentalIds.size, appliesTo, isRecurring, deadline]);

  const dur = (s: number) => (reduceMotion ? 0 : s);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: dur(0.15) }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
          // Don't throw away a half-filled form on a stray click outside
          onClick={() => {
            if (!isDirty) handleClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-requirement-title"
            initial={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
            transition={{ duration: dur(0.2), ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={{ "--tc": themeColor } as CSSProperties}
            className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] sm:rounded-2xl"
          >
            {/* Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-6 py-5">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ backgroundColor: "var(--color-accent-soft)" }}
                >
                  <ClipboardList size={18} strokeWidth={2.25} style={{ color: themeColor }} />
                </div>
                <div>
                  <h2
                    id="create-requirement-title"
                    className="text-[15px] font-bold text-slate-900"
                  >
                    New document requirement
                  </h2>
                  <p className="text-[12px] text-slate-500">
                    Set what interns need to submit, and who needs to submit it.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-[var(--tc)]"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* Basics */}
              <section className="space-y-4">
                <Field label="Title" htmlFor="req-title" error={titleError}>
                  <input
                    id="req-title"
                    ref={titleRef}
                    autoFocus
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (titleError) setTitleError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSubmit();
                    }}
                    placeholder="e.g. Waiver form"
                    aria-invalid={!!titleError}
                    className={inputClass(!!titleError)}
                  />
                </Field>

                <Field label="Description" htmlFor="req-desc" optional>
                  <textarea
                    id="req-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    placeholder="Add instructions or a template link for interns"
                    className={`${inputClass()} resize-none`}
                  />
                </Field>

                <Field label="File type" hint="The kind of file interns need to submit.">
                  <FileTypePicker value={fileType} onChange={setFileType} themeColor={themeColor} />
                </Field>
              </section>

              {/* Schedule */}
              <section className="space-y-4 border-t border-slate-100 pt-5">
                <Field label="How often is it submitted?">
                  <Segmented<Recurrence>
                    label="Recurrence"
                    value={recurrence}
                    onChange={(v) => {
                      setRecurrence(v);
                      if (v !== "none") setDeadline("");
                    }}
                    themeColor={themeColor}
                    options={[
                      { value: "none", label: "One-time" },
                      { value: "daily", label: "Daily" },
                      { value: "weekly", label: "Weekly" },
                    ]}
                  />
                  {isRecurring && (
                    <div
                      className="mt-2 flex items-start gap-1.5 rounded-lg px-3 py-2 text-[11.5px] font-medium leading-snug"
                      style={{ backgroundColor: "var(--color-accent-soft)", color: themeColor }}
                    >
                      {recurrence === "weekly" ? (
                        <Repeat size={13} strokeWidth={2.5} className="mt-px shrink-0" />
                      ) : (
                        <CalendarDays size={13} strokeWidth={2.5} className="mt-px shrink-0" />
                      )}
                      Interns submit this {recurrence}. Each period is tracked on its own, so
                      there's no single deadline.
                    </div>
                  )}
                </Field>

                {!isRecurring && (
                  <Field
                    label="Deadline"
                    htmlFor="req-deadline"
                    optional
                    hint="Applies to every department this requirement is assigned to."
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="req-deadline"
                        type="date"
                        min={toISODate(new Date())}
                        value={deadline}
                        onChange={(e) => setDeadline(e.target.value)}
                        className={`${inputClass()} !w-auto min-w-[10.5rem]`}
                      />
                      {[
                        { label: "+1 week", days: 7 },
                        { label: "+2 weeks", days: 14 },
                        { label: "+1 month", days: 30 },
                      ].map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          onClick={() => setDeadline(addDays(q.days))}
                          className="rounded-full border border-slate-200 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[var(--tc)]"
                        >
                          {q.label}
                        </button>
                      ))}
                      {deadline && (
                        <button
                          type="button"
                          onClick={() => setDeadline("")}
                          className="text-[11.5px] font-semibold text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </Field>
                )}
              </section>

              {/* Audience */}
              <section className="space-y-4 border-t border-slate-100 pt-5">
                <Field label="Which departments?">
                  <div
                    role="radiogroup"
                    aria-label="Document type"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    <TypeCard
                      active={documentType === "common"}
                      onClick={() => {
                        setDocumentType("common");
                        setDeptError(null);
                      }}
                      icon={<Layers size={15} />}
                      title="Common"
                      description="Every department, now and when new ones are added."
                      themeColor={themeColor}
                    />
                    <TypeCard
                      active={documentType === "departmental"}
                      onClick={() => setDocumentType("departmental")}
                      icon={<Building size={15} />}
                      title="Departmental"
                      description="Only the departments you pick."
                      themeColor={themeColor}
                    />
                  </div>
                </Field>

                <div ref={deptRef}>
                  {documentType === "common" ? (
                    <div
                      className="flex items-center gap-2 rounded-xl border px-3 py-2.5 text-[12.5px] font-medium"
                      style={{
                        borderColor: `${themeColor}40`,
                        backgroundColor: "var(--color-accent-soft)",
                        color: "var(--color-ink)",
                      }}
                    >
                      <Layers size={14} style={{ color: themeColor }} className="shrink-0" />
                      {loadingCourses ? (
                        <span>Loading departments…</span>
                      ) : (
                        <span>
                          All <strong>{allCourseIds.length}</strong> departments are included
                          automatically.
                        </span>
                      )}
                    </div>
                  ) : (
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-slate-700">
                          Select departments
                          <span className="ml-1.5 font-normal text-slate-500">
                            {departmentalIds.size} of {allCourseIds.length} selected
                          </span>
                        </span>
                        <span className="flex items-center gap-3 text-[11.5px] font-semibold">
                          <button
                            type="button"
                            onClick={selectVisible}
                            disabled={filteredCourses.length === 0}
                            className="transition hover:underline disabled:opacity-40"
                            style={{ color: themeColor }}
                          >
                            {deptQuery ? "Select shown" : "Select all"}
                          </button>
                          <button
                            type="button"
                            onClick={clearSelection}
                            disabled={departmentalIds.size === 0}
                            className="text-slate-500 transition hover:text-slate-700 hover:underline disabled:opacity-40"
                          >
                            Clear
                          </button>
                        </span>
                      </div>

                      {courseList.length > 6 && (
                        <div className="relative mb-2">
                          <Search
                            size={14}
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                          />
                          <input
                            type="search"
                            value={deptQuery}
                            onChange={(e) => setDeptQuery(e.target.value)}
                            placeholder="Search by code or name"
                            aria-label="Search departments"
                            className={`${inputClass()} !py-2 pl-9`}
                          />
                        </div>
                      )}

                      <div
                        className={`max-h-48 overflow-y-auto rounded-xl border bg-slate-50 ${deptError ? "border-red-300" : "border-slate-200"
                          }`}
                      >
                        {loadingCourses ? (
                          <p className="px-3 py-3 text-[12px] text-slate-500">
                            Loading departments…
                          </p>
                        ) : courseList.length === 0 ? (
                          <p className="px-3 py-3 text-[12px] text-slate-500">
                            No departments yet. Add one before creating a departmental
                            requirement.
                          </p>
                        ) : filteredCourses.length === 0 ? (
                          <p className="px-3 py-3 text-[12px] text-slate-500">
                            No departments match “{deptQuery}”.
                          </p>
                        ) : (
                          filteredCourses.map((c, index) => {
                            const id = Number(c.id);
                            const checked = departmentalIds.has(id);
                            return (
                              <label
                                key={c.id}
                                className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[13px] text-slate-700 transition hover:bg-white ${index !== 0 ? "border-t border-slate-200" : ""
                                  } ${checked ? "bg-white" : ""}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleCourse(id)}
                                  className="h-4 w-4 shrink-0"
                                  style={{ accentColor: themeColor }}
                                />
                                <span className="w-14 shrink-0 font-mono text-[11px] text-slate-500">
                                  {c.code}
                                </span>
                                <span className="truncate">{c.name}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                      {deptError && (
                        <p
                          role="alert"
                          className="mt-1.5 flex items-center gap-1 text-[11.5px] font-medium text-red-600"
                        >
                          <AlertCircle size={12} className="shrink-0" /> {deptError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <Field
                  label="Which students?"
                  hint={
                    appliesTo
                      ? `Only ${appliesTo} students count toward this requirement in intern progress.`
                      : undefined
                  }
                >
                  <Segmented<AppliesTo>
                    label="Applies to"
                    value={appliesTo}
                    onChange={setAppliesTo}
                    themeColor={themeColor}
                    options={[
                      { value: "", label: "Everyone" },
                      { value: "female", label: "Female only" },
                      { value: "male", label: "Male only" },
                    ]}
                  />
                </Field>
              </section>
            </div>

            {/* Footer: errors live here so they're never scrolled out of view */}
            <div className="shrink-0 border-t border-slate-100 bg-white px-6 py-4">
              <AnimatePresence initial={false}>
                {formError && (
                  <motion.div
                    role="alert"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: dur(0.15) }}
                    className="overflow-hidden"
                  >
                    <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-600">
                      <AlertCircle size={13} className="mt-px shrink-0" /> {formError}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="min-w-0 text-[11.5px] leading-snug text-slate-500 sm:truncate" title={summary}>
                  {summary}
                </p>
                <div className="flex shrink-0 justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={isPending}
                    className="rounded-xl px-4 py-2.5 text-[12.5px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <motion.button
                    type="button"
                    whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                    onClick={handleSubmit}
                    disabled={isPending}
                    className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tc)]"
                    style={{ backgroundColor: themeColor }}
                  >
                    {isPending && <Loader2 size={13} className="animate-spin" />}
                    {isPending ? "Creating…" : "Create requirement"}
                  </motion.button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}