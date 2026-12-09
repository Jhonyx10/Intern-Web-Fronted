import { useMemo, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { useCompanies } from '@/lib/queries/companies'
import { Link, useNavigate } from 'react-router-dom'

const PAGE_SIZE = 10

function polygonStatus(company: {
  geofence_enabled: boolean
  geofence_polygon: { type: string } | null
}): string {
  if (!company.geofence_enabled) {
    return 'Disabled'
  }

  if (company.geofence_polygon?.type === 'Polygon') {
    return 'Polygon set'
  }

  return 'No polygon'
}

export function CompaniesMapPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const role = user?.role?.name
  const canReviewRequests = role === 'coordinator'
  const canAddOrganization = role === 'dean' || role === 'coordinator'

  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const { data: companies = [], isPending: loading, error: companiesError } = useCompanies()
  const error =
    companiesError instanceof Error
      ? companiesError.message
      : companiesError
        ? 'Failed to load companies.'
        : null

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return companies
    return companies.filter((c) =>
      [c.name, c.address, c.contact_person, c.contact_email]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    )
  }, [companies, search])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const start = (currentPage - 1) * PAGE_SIZE
  const pageItems = filtered.slice(start, start + PAGE_SIZE)

  const pageButtonClass =
    'rounded-md border border-[var(--color-line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-[var(--color-line)] disabled:hover:text-[var(--color-ink)]'

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight">Companies</h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--color-muted)]">
            Host companies available for intern placements.
          </p>
        </div>

        {(canReviewRequests || canAddOrganization) && (
          <div className="flex flex-wrap items-center gap-2">
            {canReviewRequests && (
              <button
                type="button"
                onClick={() => navigate('/companies/map/add')}
                className="inline-flex items-center rounded-md border border-[var(--color-line)] bg-white px-4 py-2 text-sm font-medium text-[var(--color-ink)] shadow-sm transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:outline-none"
              >
                Organization requests
              </button>
            )}
            {canAddOrganization && (
              <button
                type="button"
                onClick={() => navigate('/add/organization')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--color-accent-hover)] focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                <span aria-hidden>+</span> Add organization
              </button>
            )}
          </div>
        )}
      </div>

      <div className="relative max-w-sm">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Search name, address or contact…"
          aria-label="Search companies"
          className="w-full rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-sm placeholder-[var(--color-muted)] focus:border-[var(--color-accent)] focus:ring-1 focus:ring-[var(--color-accent)] focus:outline-none"
        />
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {loading ? <p className="text-sm text-[var(--color-muted)]">Loading companies…</p> : null}

      <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white/80 shadow-[var(--shadow-soft)] backdrop-blur">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--color-line)] bg-slate-50/80 text-[11px] font-semibold tracking-[0.12em] text-[var(--color-muted)] uppercase">
              <tr>
                <th className="px-4 py-3">Company name</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Polygon status</th>
                <th className="px-4 py-3">Contact person</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {!loading && pageItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[var(--color-muted)]">
                    {search.trim()
                      ? `No companies match “${search.trim()}”.`
                      : 'No companies yet.'}
                  </td>
                </tr>
              ) : null}
              {pageItems.map((company) => {
                const status = polygonStatus(company)

                return (
                  <tr
                    key={company.id}
                    className="border-b border-[var(--color-line)] last:border-b-0"
                  >
                    <td className="px-4 py-3 font-medium text-[var(--color-ink)]">
                      {company.name}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[var(--color-muted)]">
                      {company.address ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${status === 'Polygon set'
                            ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                            : status === 'Disabled'
                              ? 'bg-slate-100 text-[var(--color-muted)]'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--color-ink)]">
                      {company.contact_person ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {company.contact_email ? (
                          <a
                            href={`mailto:${company.contact_email}`}
                            className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                          >
                            Email
                          </a>
                        ) : null}
                        <Link
                          to={`/companies/${company.id}`}
                          className="rounded-lg border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] transition hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                        >
                          View
                        </Link>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-line)] px-4 py-3">
            <p className="text-xs text-[var(--color-muted)]">
              Showing {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} of{' '}
              {filtered.length}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage === 1}
                className={pageButtonClass}
              >
                Previous
              </button>
              <span className="text-xs text-[var(--color-muted)]">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                className={pageButtonClass}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}