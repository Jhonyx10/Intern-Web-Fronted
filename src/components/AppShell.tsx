import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { NavLink, Outlet, useLocation, matchPath } from "react-router-dom";
import { useAuth } from '@/lib/auth'
import { useTheme } from '@/context/ThemeContext'
import OCCLOGO from '@/assets/OCC logo.webp'
import {
  Calendar1Icon,
  UserIcon,
  Settings,
  BuildingIcon,
  FolderIcon,
  FolderCheckIcon,
  Building2Icon,
  CalendarDays,
  Loader2,
  ClipboardList,
  FileText,
  Clock,
  ClipboardCheck,
  Award,
  GraduationCap,
  ShieldCheck,
  BarChart3,
  MapPin,
  ScrollText,
  Menu,
  X,
  ScanFace
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'
import StudentLiveTracker from '@/pages/coordinator/StudentLiveTracker'
import CourseDetailsPage from '@/pages/details/CourseDetails';
import NotificationBell from '@/components/NotificationBell'

type Role = 'super_admin' | 'supervisor' | 'dean' | 'admin' | 'coordinator' | 'student'

type SectionKey = 'overview' | 'academic' | 'people' | 'internship'

// A page inside a dropdown nav item.
type NavChild = {
  to: string
  label: string
  icon: React.ElementType
  // If omitted, the child is visible to every role that can see the parent.
  roles?: Role[]
}

type NavItem = {
  to: string
  label: string
  // Per-role label overrides; roles not listed fall back to `label`.
  roleLabels?: Partial<Record<Role, string>>
  end: boolean
  icon: React.ElementType
  section: SectionKey
  // If omitted, the item is visible to every role.
  roles?: Role[]
  // When set, the item is a dropdown and `to` is only its key.
  children?: NavChild[]
}

// Sidebar groups, in display order. A null label shows no heading.
const SECTIONS: { key: SectionKey; label: string | null }[] = [
  { key: 'overview', label: null },
  { key: 'academic', label: 'Academic' },
  { key: 'people', label: 'People' },
  { key: 'internship', label: 'Internship' },
]

const navItems: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", end: true, icon: DashboardIcon, section: 'overview' },

  // Academic
  {
    to: "/school-year-section",
    label: "School Year",
    roleLabels: { dean: "Student Enroll" },
    end: false,
    icon: Calendar1Icon,
    section: 'academic',
    roles: ["dean", "super_admin"],
  },
  {
    to: "/courses",
    label: "Departments",
    end: false,
    icon: CoursesIcon,
    section: 'academic',
    roles: ["super_admin"],
  },
  {
    to: "/documents",
    label: "Documents",
    end: false,
    icon: FolderCheckIcon,
    section: 'academic',
    roles: ["super_admin", "dean", "coordinator"],
  },
  {
    to: "/evaluation",
    label: "Evaluation Library",
    end: false,
    icon: FolderIcon,
    section: 'academic',
    roles: ["dean", "super_admin"],
  },
  {
    // Dropdown: one page per report category
    to: "/reports",
    label: "Reports",
    end: false,
    icon: FileText,
    section: 'academic',
    roles: ["super_admin", "dean", "coordinator"],
    children: [
      { to: "/reports/annual", label: "Annual", icon: ScrollText, roles: ["coordinator", "dean"] },
      { to: "/reports/attendance", label: "Attendance", icon: Clock },
      { to: "/reports/compliance", label: "Compliance", icon: ClipboardCheck },
      { to: "/reports/evaluations", label: "Evaluations", icon: Award },
      { to: "/reports/completion", label: "Completion", icon: GraduationCap },
      { to: "/reports/placements", label: "Placements", icon: Building2Icon },
      { to: "/reports/audit", label: "Audit", icon: ShieldCheck },
      { to: "/reports/summary", label: "Summary", icon: BarChart3, roles: ["super_admin"] },
    ],
  },
  // People
  {
    to: "/administrator",
    label: "Administrators",
    end: false,
    icon: AdministratorIcon,
    section: 'people',
    roles: ["super_admin"],
  },
  {
    to: "/coordinators",
    label: "Coordinators",
    end: false,
    icon: AdministratorIcon,
    section: 'people',
    roles: ["dean"],
  },
  {
    to: "/coordinator/my-section",
    label: "My Section",
    end: true,
    icon: UserIcon,
    section: 'people',
    roles: ["coordinator"],
  },
  {
    to: "/students",
    label: "Students",
    end: false,
    icon: UserIcon,
    section: 'people',
    roles: ["dean", "super_admin", "coordinator"],
  },
  {
    to: "/face-enrollments",
    label: "Face Enrollments",
    end: true,
    icon: ScanFace,
    section: 'people',
    roles: ["coordinator"],
  },
  {
    to: "/supervisor/interns",
    label: "Interns",
    end: true,
    icon: UserIcon,
    section: 'people',
    roles: ["supervisor"],
  },

  // Internship
  {
    to: "/companies/map",
    label: "Organizations",
    end: false,
    icon: Building2Icon,
    section: 'internship',
    roles: ["coordinator", "dean"],
  },
  {
    to: "/companies",
    label: "Organizations",
    end: false,
    icon: Building2Icon,
    section: 'internship',
    roles: ["super_admin"],
  },
  {
    to: "/supervisor/company-info",
    label: "Organizations Info",
    end: true,
    icon: BuildingIcon,
    section: 'internship',
    roles: ["supervisor"],
  },
  {
    to: "/attendance",
    label: "Attendance",
    end: true,
    icon: Calendar1Icon,
    section: 'internship',
    roles: ["dean", "coordinator"],
  },
  {
    to: "/site-visits",
    label: "Site Visits",
    end: true,
    icon: MapPin,
    section: 'internship',
    roles: ["dean", "coordinator"],
  },
  {
    to: "/supervisor/attendance",
    label: "Attendance",
    end: true,
    icon: Calendar1Icon,
    section: 'internship',
    roles: ["supervisor"],
  },
  {
    to: "/supervisor/reports",
    label: "Intern Reports",
    end: true,
    icon: FileText,
    section: 'internship',
    roles: ["supervisor"],
  },
  {
    to: "/student/live/location",
    label: "Interns Logs",
    end: true,
    icon: MapIcon,
    section: 'internship',
    roles: ["coordinator"],
  },
  {
    to: "/intern-evaluations",
    label: "Intern Evaluations",
    end: true,
    icon: ClipboardList,
    section: 'internship',
    roles: ["supervisor", "dean", "coordinator"],
  },
];

const pageTitles: Array<{ path: string; title: string; end?: boolean }> = [
  { path: "/dashboard", title: "Dashboard", end: true },
  { path: "/companies/map/add", title: "Add Companies" },
  { path: "/companies/map", title: "Organizations" },
  { path: "/courses", title: "Departments" },
  { path: "/administrator", title: "Administrator" },
  { path: "/documents", title: "Documents" },
  { path: "/reports/attendance", title: "Attendance Reports", end: true },
  { path: "/reports/compliance", title: "Compliance Reports", end: true },
  { path: "/reports/evaluations", title: "Evaluation Reports", end: true },
  { path: "/reports/completion", title: "Completion Reports", end: true },
  { path: "/reports/placements", title: "Placement Reports", end: true },
  { path: "/reports/audit", title: "Audit Reports", end: true },
  { path: "/reports/summary", title: "Summary Reports", end: true },
  { path: "/reports", title: "Reports", end: true },
  { path: "/coordinator/my-section", title: "My Section", end: true },
  { path: "/school-year-section", title: "Year & Section" },
  { path: "/coordinators", title: "Coordinators" },
  { path: "/students", title: "Students" },
  { path: "/school-year/:id", title: "School Year Details" },
  { path: "/supervisor/company-info", title: "Company Info", end: true },
  { path: "/supervisor/interns", title: "Interns", end: true },
  { path: "/supervisor/attendance", title: "Attendance", end: true },
  { path: "/site-visits", title: "Site Visits", end: true },
  { path: "/supervisor/reports", title: "Intern Reports", end: true },
  { path: "/settings", title: "Account & Department Settings", end: true },
  {
    path: "/student/live/location",
    title: "Interns Live Location",
    end: true,
  },
  {
    path: "/supervisor/interns/:internId/evaluations/:evaluationId",
    title: "Evaluation",
    end: true,
  },
  {
    path: "/intern-evaluations",
    title: "Intern Evaluations",
    end: true,
  },
  {
    path: "/course/details/:id",
    title: "Department Details",
    end: true,
  },
];

function resolvePageTitle(pathname: string): string {
  for (const page of pageTitles) {
    const matched = page.end
      ? matchPath({ path: page.path, end: true }, pathname)
      : matchPath({ path: page.path, end: false }, pathname);

    if (matched) {
      return page.title;
    }
  }

  return navItems.find((item) => item.to === pathname)?.label ?? "Dashboard";
}

const SIDEBAR_KEY = 'occ-sidenav-open'
const SIDEBAR_EXPANDED = 256
const SIDEBAR_COLLAPSED = 76
const LIVE_TRACKER_PATH = "/student/live/location";
const SCHOOL_YEAR_PATH = "/school-year-section";

export function AppShell() {
  const { user, logout } = useAuth()
  const { logoUrl, themeColor } = useTheme()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_KEY)
      return stored === null ? true : stored === 'true'
    } catch {
      return true
    }
  })
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  )
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  // Which dropdown nav items are expanded, keyed by the item's `to`
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>(
    (): Record<string, boolean> =>
      location.pathname.startsWith('/reports') ? { '/reports': true } : {}
  )
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const isOnLiveTracker = location.pathname === LIVE_TRACKER_PATH;
  const [hasVisitedLiveTracker, setHasVisitedLiveTracker] = useState(isOnLiveTracker);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = (e: MediaQueryListEvent) => {
      setIsDesktop(e.matches)
      if (e.matches) setMobileNavOpen(false)
    }
    setIsDesktop(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    setMobileNavOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!mobileNavOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mobileNavOpen])

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, String(sidebarOpen))
    } catch {
      // ignore storage failures
    }
  }, [sidebarOpen])

  useEffect(() => {
    if (!profileOpen) {
      return
    }

    function onPointerDown(event: MouseEvent) {
      if (!profileMenuRef.current?.contains(event.target as Node)) {
        setProfileOpen(false)
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setProfileOpen(false)
      }
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [profileOpen])

  const initials =
    user?.name
      ?.split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || '?'

  // Role-based navigation visibility.
  // Add a `roles` array to a nav item (or a dropdown child) to restrict it; omit `roles` to show it to everyone.
  const userRole = user?.role?.name as Role | undefined

  // Visible items grouped into their sidebar sections (empty sections are dropped).
  // Labels are resolved per role here, so the JSX below just renders `label`.
  const groupedNav = useMemo(() => {
    const roleOk = (roles?: Role[]) =>
      !roles || (userRole !== undefined && roles.includes(userRole))

    const visible = navItems
      .filter((item) => roleOk(item.roles))
      .map((item) => ({
        ...item,
        label: (userRole && item.roleLabels?.[userRole]) ?? item.label,
        children: item.children?.filter((child) => roleOk(child.roles)),
      }))
      // A dropdown with no visible pages disappears
      .filter((item) => !item.children || item.children.length > 0)

    return SECTIONS.map((section) => ({
      ...section,
      items: visible.filter((item) => item.section === section.key),
    })).filter((section) => section.items.length > 0)
  }, [userRole])

  // Every clickable page this role can see (dropdown children count, the dropdown itself doesn't)
  const navLeaves = useMemo(
    () =>
      groupedNav.flatMap((group) =>
        group.items.flatMap((item) =>
          item.children
            ? item.children.map((child) => ({ to: child.to, end: false }))
            : [{ to: item.to, end: item.end }]
        )
      ),
    [groupedNav]
  )

  // The highlighted nav item. Set once from the URL on first load,
  // then only changed by clicking a sidenav item.
  const [stickyNavTo, setStickyNavTo] = useState<string | null>(null)

  useEffect(() => {
    if (!userRole || navLeaves.length === 0) return

    const path = location.pathname.replace(/\/$/, '') || '/'
    const match = navLeaves
      .filter((item) =>
        item.end ? path === item.to : path === item.to || path.startsWith(item.to + '/')
      )
      .sort((a, b) => b.to.length - a.to.length)[0] // most specific match wins

    if (match) setStickyNavTo(match.to)
  }, [navLeaves, userRole, location.pathname])

  // Open the dropdown that contains the current page
  useEffect(() => {
    if (!stickyNavTo) return

    const parent = groupedNav
      .flatMap((group) => group.items)
      .find((item) => item.children?.some((child) => child.to === stickyNavTo))

    if (parent) {
      setOpenMenus((prev) => (prev[parent.to] ? prev : { ...prev, [parent.to]: true }))
    }
  }, [stickyNavTo, groupedNav])

  // Super admin manages the list of school years; everyone else (e.g. dean)
  // goes straight to their own department, filtered to the current school year.
  const isSuperAdmin =
    userRole === 'super_admin' || (userRole as string | undefined) === 'superadmin'

  const showCurrentSchoolYear =
    location.pathname.replace(/\/$/, '') === SCHOOL_YEAR_PATH && !isSuperAdmin

  const pageTitle = showCurrentSchoolYear
    ? 'Student Enroll'
    : resolvePageTitle(location.pathname)

  useEffect(() => {
    if (isOnLiveTracker) {
      setHasVisitedLiveTracker(true);
    }
  }, [isOnLiveTracker]);

  const isExpanded = isDesktop ? sidebarOpen : true

  const sidebarInner = (
    <>
      <div className={`flex items-center pt-6 pb-5 ${isExpanded ? 'px-4' : 'justify-center px-2'}`}>
        <div className={`flex min-w-0 items-center w-full ${isExpanded ? 'gap-3' : 'justify-center'}`}>
          <div
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl overflow-hidden text-sm font-bold tracking-wide text-white shadow-[0_10px_24px_-12px_rgba(11,110,79,0.9)] bg-white p-1"
            title="OCC Intern"
          >
            <img
              src={logoUrl || OCCLOGO}
              alt="Logo"
              className="h-full w-full object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).src = OCCLOGO
              }}
            />
          </div>
          <AnimatePresence initial={false}>
            {isExpanded ? (
              <motion.div
                key="brand-text"
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6 }}
                transition={{ duration: 0.2 }}
                className="min-w-0 flex-1"
              >
                <p className="truncate text-[11px] font-semibold tracking-[0.22em] text-white/70 uppercase">
                  Internship
                </p>
                <h1 className="truncate text-base font-semibold tracking-tight">
                  {user?.role?.label}{user?.course?.code ? ` | ${user.course.code}` : ''}
                </h1>
              </motion.div>
            ) : null}
          </AnimatePresence>
          {!isDesktop && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/80 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      <nav className={`flex flex-1 flex-col min-h-0 ${isExpanded ? 'px-3' : 'items-center px-2'}`}>
        <div className={`flex flex-col flex-1 overflow-y-auto min-h-0 pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${!isExpanded ? 'items-center w-full' : ''}`}>
          {groupedNav.map((group, groupIndex) => (
            <div
              key={group.key}
              className={`${groupIndex === 0 ? '' : 'mt-4'} ${!isExpanded ? 'flex w-full flex-col items-center' : ''}`}
            >
              {/* Section heading, or a thin divider when the sidebar is collapsed */}
              {isExpanded ? (
                group.label ? (
                  <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-[0.16em] text-white/60 uppercase">
                    {group.label}
                  </p>
                ) : null
              ) : groupIndex > 0 ? (
                <div className="mb-3 h-px w-8 bg-white/20" />
              ) : null}

              <div className={`flex flex-col gap-1 ${!isExpanded ? 'items-center w-full' : ''}`}>
                {group.items.map((item) => {
                  const { to, label, end, icon: Icon, children } = item

                  /* ── Dropdown item (Reports) ── */
                  if (children && children.length > 0) {
                    const menuOpen = Boolean(openMenus[to]) && isExpanded
                    const childActive = children.some((child) => child.to === stickyNavTo)
                    // While closed, the dropdown button carries the highlight itself
                    const highlighted = childActive && !menuOpen

                    return (
                      <div
                        key={to}
                        className={`flex flex-col ${!isExpanded ? 'items-center w-full' : ''}`}
                      >
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          aria-expanded={menuOpen}
                          aria-haspopup="true"
                          onClick={() => {
                            if (isDesktop && !sidebarOpen) {
                              // Collapsed sidebar has no room for a dropdown: expand and open it
                              setSidebarOpen(true)
                              setOpenMenus((prev) => ({ ...prev, [to]: true }))
                            } else {
                              setOpenMenus((prev) => ({ ...prev, [to]: !prev[to] }))
                            }
                          }}
                          className={[
                            'group relative flex items-center rounded-xl text-sm font-medium transition-colors shrink-0',
                            isExpanded ? 'w-full gap-3 px-3 py-2.5 text-left' : 'justify-center p-2',
                            highlighted || menuOpen ? 'text-white' : 'text-white/70 hover:text-white',
                          ].join(' ')}
                        >
                          {highlighted ? (
                            <motion.span
                              layoutId="nav-active"
                              className="absolute inset-0 rounded-xl bg-white/10"
                              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                            />
                          ) : null}
                          <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 text-white shadow-sm ring-1 ring-white/10">
                            <Icon />
                          </span>
                          <AnimatePresence initial={false}>
                            {isExpanded ? (
                              <motion.span
                                key="label"
                                initial={{ opacity: 0, width: 0 }}
                                animate={{ opacity: 1, width: 'auto' }}
                                exit={{ opacity: 0, width: 0 }}
                                transition={{ duration: 0.2 }}
                                className="relative z-10 overflow-hidden whitespace-nowrap"
                              >
                                {label}
                              </motion.span>
                            ) : (
                              <div
                                className="absolute left-full ml-3 hidden items-center whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold tracking-wide text-white opacity-0 shadow-lg transition-all delay-75 duration-200 group-hover:flex group-hover:opacity-100 z-50"
                                style={{ backgroundColor: themeColor || 'var(--color-accent)' }}
                              >
                                {label}
                              </div>
                            )}
                          </AnimatePresence>
                          {isExpanded ? (
                            <motion.span
                              animate={{ rotate: menuOpen ? 180 : 0 }}
                              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                              className="relative z-10 ml-auto text-white/70"
                            >
                              <ChevronDownIcon />
                            </motion.span>
                          ) : null}
                        </motion.button>

                        {/* Dropdown pages: slide open, then each one fades in a beat after the other */}
                        <AnimatePresence initial={false}>
                          {menuOpen ? (
                            <motion.div
                              key="submenu"
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                              className="overflow-hidden"
                            >
                              <div className="ml-7 mt-1 flex flex-col gap-0.5 border-l border-white/20 pl-2">
                                {children.map((child, index) => {
                                  const ChildIcon = child.icon
                                  const active = stickyNavTo === child.to
                                  return (
                                    <motion.div
                                      key={child.to}
                                      initial={{ opacity: 0, x: -8 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      transition={{ delay: 0.05 + index * 0.04, duration: 0.2 }}
                                    >
                                      <NavLink
                                        to={child.to}
                                        end
                                        onClick={() => {
                                          setStickyNavTo(child.to)
                                          if (!isDesktop) setMobileNavOpen(false)
                                        }}
                                        className={[
                                          'relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                                          active ? 'text-white' : 'text-white/65 hover:text-white',
                                        ].join(' ')}
                                      >
                                        {active ? (
                                          <motion.span
                                            layoutId="nav-sub-active"
                                            className="absolute inset-0 rounded-lg bg-white/10"
                                            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                                          />
                                        ) : null}
                                        <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/15">
                                          <ChildIcon size={13} />
                                        </span>
                                        <span className="relative z-10 whitespace-nowrap">
                                          {child.label}
                                        </span>
                                      </NavLink>
                                    </motion.div>
                                  )
                                })}
                              </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      </div>
                    )
                  }

                  /* ── Normal item ── */
                  // Highlight follows the last sidenav click, not the current URL
                  const isActive = stickyNavTo === to
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      onClick={() => {
                        setStickyNavTo(to)
                        if (!isDesktop) setMobileNavOpen(false)
                      }}
                      className={[
                        'group relative flex items-center rounded-xl text-sm font-medium transition-colors shrink-0',
                        isExpanded ? 'gap-3 px-3 py-2.5' : 'justify-center p-2',
                        isActive ? 'text-white' : 'text-white/70 hover:text-white',
                      ].join(' ')}
                    >
                      {isActive ? (
                        <motion.span
                          layoutId="nav-active"
                          className="absolute inset-0 rounded-xl bg-white/10"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        />
                      ) : null}
                      <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 text-white shadow-sm ring-1 ring-white/10">
                        <Icon />
                      </span>
                      <AnimatePresence initial={false}>
                        {isExpanded ? (
                          <motion.span
                            key="label"
                            initial={{ opacity: 0, width: 0 }}
                            animate={{ opacity: 1, width: 'auto' }}
                            exit={{ opacity: 0, width: 0 }}
                            transition={{ duration: 0.2 }}
                            className="relative z-10 overflow-hidden whitespace-nowrap"
                          >
                            {label}
                          </motion.span>
                        ) : (
                          <div
                            className="absolute left-full ml-3 hidden items-center whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold tracking-wide text-white opacity-0 shadow-lg transition-all delay-75 duration-200 group-hover:flex group-hover:opacity-100 z-50"
                            style={{ backgroundColor: themeColor || 'var(--color-accent)' }}
                          >
                            {label}
                          </div>
                        )}
                      </AnimatePresence>
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </nav>

      {/* Collapse / expand toggle pinned to the bottom of the desktop sidebar */}
      {isDesktop && (
        <div className={`border-t border-white/15 py-3 ${sidebarOpen ? 'px-3' : 'flex justify-center px-2'}`}>
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            className={[
              'group relative flex items-center rounded-xl text-sm font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white',
              sidebarOpen ? 'w-full gap-3 px-3 py-2.5' : 'justify-center p-2',
            ].join(' ')}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white shadow-sm ring-1 ring-white/10">
              {sidebarOpen ? <PanelLeftCloseIcon /> : <PanelLeftOpenIcon />}
            </span>
            <AnimatePresence initial={false}>
              {sidebarOpen ? (
                <motion.span
                  key="collapse-label"
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden whitespace-nowrap"
                >
                  Collapse
                </motion.span>
              ) : null}
            </AnimatePresence>
          </button>
        </div>
      )}
    </>
  )

  return (
    <div className="flex min-h-screen">
      {isDesktop ? (
        <motion.aside
          initial={false}
          animate={{ width: sidebarOpen ? SIDEBAR_EXPANDED : SIDEBAR_COLLAPSED }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          style={{ backgroundColor: themeColor || 'var(--color-accent)' }}
          className="sticky top-0 z-40 hidden h-screen shrink-0 flex-col border-r border-[var(--color-line)] backdrop-blur-xl text-white lg:flex"
        >
          {sidebarInner}
        </motion.aside>
      ) : (
        <AnimatePresence>
          {mobileNavOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <motion.div
                key="mobile-nav-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setMobileNavOpen(false)}
                className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
                aria-hidden
              />
              <motion.aside
                key="mobile-nav-drawer"
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                style={{ backgroundColor: themeColor || 'var(--color-accent)' }}
                className="relative z-10 flex h-full w-[min(82vw,280px)] flex-col border-r border-white/15 text-white shadow-2xl"
                aria-label="Navigation menu"
              >
                {sidebarInner}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-[var(--color-line)] bg-[var(--color-surface)]/90 backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--color-line)] bg-white text-[var(--color-ink)] shadow-2xs transition-colors hover:bg-slate-50 lg:hidden"
              >
                <Menu size={18} />
              </button>
              <AnimatePresence mode="wait">
                <motion.h2
                  key={pageTitle}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                  className="min-w-0 truncate text-base font-semibold tracking-tight text-[var(--color-ink)] sm:text-lg"
                >
                  {pageTitle}
                </motion.h2>
              </AnimatePresence>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <NotificationBell />

              <div ref={profileMenuRef} className="relative shrink-0">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setProfileOpen((open) => !open)}
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  className="flex min-w-0 items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/70"
                >
                  <div
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--color-accent)] text-xs font-semibold text-white"
                    title={user?.name}
                  >
                    {initials}
                  </div>
                  <div className="min-w-0 hidden text-left sm:block">
                    <p className="truncate text-sm font-semibold">{user?.name}</p>
                    <p className="truncate text-xs text-[var(--color-muted)]">{user?.role?.label}</p>
                  </div>
                  <span
                    className={`hidden text-[var(--color-muted)] transition-transform sm:block ${profileOpen ? 'rotate-180' : ''
                      }`}
                  >
                    <ChevronDownIcon />
                  </span>
                </motion.button>

                <AnimatePresence>
                  {profileOpen ? (
                    <motion.div
                      key="profile-menu"
                      role="menu"
                      initial={{ opacity: 0, y: -6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.16 }}
                      className="absolute right-0 mt-2 w-48 overflow-hidden rounded-xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-soft)]"
                    >
                      <div className="border-b border-[var(--color-line)] px-3 py-2.5 sm:hidden">
                        <p className="truncate text-sm font-semibold">{user?.name}</p>
                        <p className="truncate text-xs text-[var(--color-muted)]">{user?.role?.label}</p>
                      </div>
                      <NavLink
                        to="/settings"
                        onClick={() => setProfileOpen(false)}
                        className="flex w-full items-center gap-2 border-b border-[var(--color-line)] px-3 py-2.5 text-left text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-slate-50"
                      >
                        <Settings size={16} />
                        Settings
                      </NavLink>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false)
                          void logout()
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50"
                      >
                        <LogoutIcon />
                        Log out
                      </button>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-x-hidden px-3 py-4 sm:px-6 lg:px-10">
          <div className="mx-auto max-w-6xl">
            {!isOnLiveTracker && (
              <AnimatePresence mode="wait">
                <motion.div
                  key={location.pathname}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  {showCurrentSchoolYear ? <DeanCurrentCourse /> : <Outlet />}
                </motion.div>
              </AnimatePresence>
            )}

            {hasVisitedLiveTracker && (
              <div style={{ display: isOnLiveTracker ? 'block' : 'none' }}>
                <StudentLiveTracker />
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

// Dean landing page for "School Year": their own department's details,
// filtered to the current school year (no school year list, no program cards).
function DeanCurrentCourse() {
  const { token, user } = useAuth()
  const courseId =
    user?.course?.id ?? (user as unknown as { course_id?: number } | null)?.course_id

  const { data: currentYear, isLoading, isError } = useQuery({
    queryKey: [...queryKeys.schoolYears.all, 'current'],
    queryFn: () => apiRequest<{ id: number }>('/school-years/current', { token }),
    enabled: Boolean(token),
    retry: false, // a 404 means no active school year
  })

  if (isLoading) {
    return (
      <div className="flex h-60 items-center justify-center">
        <Loader2 className="animate-spin text-[var(--color-accent)]" size={28} />
      </div>
    )
  }

  if (!courseId) {
    return (
      <div className="mt-10 rounded-xl border border-dashed border-[var(--color-line)] p-8 text-center text-sm text-[var(--color-muted)]">
        Your account is not assigned to a department yet.
      </div>
    )
  }

  if (isError || !currentYear) {
    return (
      <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--color-line)] py-24 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
          <CalendarDays size={24} />
        </div>
        <h2 className="mt-5 text-lg font-semibold text-[var(--color-ink)]">
          No Current School Year
        </h2>
        <p className="mt-2 max-w-sm text-sm text-[var(--color-muted)]">
          The Super Admin has not set an active school year yet. Once they do,
          your department will show up here.
        </p>
      </section>
    )
  }

  return <CourseDetailsPage courseId={courseId} schoolYearId={currentYear.id} embedded />
}

function PanelLeftCloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="1.5" y="2" width="13" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 2v12" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M9.5 6.5 8 8l1.5 1.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PanelLeftOpenIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="1.5" y="2" width="13" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 2v12" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M8 6.5 9.5 8 8 9.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ChevronDownIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path
        d="M3.5 5.25 7 8.75l3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function LogoutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M7 2H4.5A1.5 1.5 0 0 0 3 3.5v9A1.5 1.5 0 0 0 4.5 14H7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M7 8h6m0 0-2-2m2 2-2 2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function DashboardIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <rect x="9" y="1.5" width="5.5" height="5.5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <rect x="1.5" y="9" width="5.5" height="5.5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <rect x="9" y="9" width="5.5" height="5.5" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function MapIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M2 3.2 5.8 1.8 10.2 3.2 14 1.8v11L10.2 14.2 5.8 12.8 2 14.2V3.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M5.8 1.8v11M10.2 3.2v11" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function AdministratorIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="5" r="3" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M2 13.5c0-2.485 2.686-4.5 6-4.5s6 2.015 6 4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

function CoursesIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M2 4.5 8 2l6 2.5v.5c0 3.4-2.4 5.9-6 7-3.6-1.1-6-3.6-6-7V4.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M8 2v11.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}