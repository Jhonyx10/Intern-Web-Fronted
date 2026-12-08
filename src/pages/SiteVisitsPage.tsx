import { AlertCircle, CalendarDays, MapPin } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCurrentSchoolYear } from "@/lib/queries/school-year";
import SiteVisitsTab from "@/components/SiteVisitsTab";

export default function SiteVisitsPage() {
    const { user } = useAuth();
    const { data: currentSchoolYear } = useCurrentSchoolYear();

    const role = (user?.role?.name ?? "").toLowerCase();
    const isCoordinator = role === "coordinator";
    const canView = role === "dean" || isCoordinator;
    const isDean = role === "dean";

    if (!user || !canView) {
        return (
            <div className="flex h-[50vh] flex-col items-center justify-center gap-4 text-center">
                <AlertCircle size={40} className="text-[var(--color-muted)]" />
                <div>
                    <h2 className="text-xl font-semibold text-[var(--color-ink)]">
                        Access denied
                    </h2>
                    <p className="mt-1 text-sm text-[var(--color-muted)]">
                        You don&apos;t have permission to view this page.
                    </p>
                </div>
            </div>
        );
    }

    const userRoleLabel = user.role?.label ?? "User";

    return (
        <section className="space-y-6">
            <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-accent)]">
                            <MapPin size={14} />
                            <span>{userRoleLabel} Portal</span>
                        </div>
                        {currentSchoolYear && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 shadow-2xs">
                                <CalendarDays size={12} className="text-amber-600" />
                                S.Y. {currentSchoolYear.name}
                                {currentSchoolYear.semester && (
                                    <span className="font-normal text-amber-700">
                                        · {currentSchoolYear.semester}
                                    </span>
                                )}
                            </span>
                        )}
                    </div>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--color-ink)]">
                        Site Visits
                    </h1>
                    <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                        {isCoordinator
                            ? "Schedule, record, and manage company site visits."
                            : "Review coordinator site visits and field reports."}
                    </p>
                </div>
            </header>

            <SiteVisitsTab canManage={isCoordinator} canApprove={isDean} />
        </section>
    );
}

