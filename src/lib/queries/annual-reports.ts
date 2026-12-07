import type { HteRow } from "@/lib/queries/reports";
import type { SippReportData } from "@/lib/sipp-export";

/** One saved annual report (one per school year). */
export type AnnualReportRow = {
    id: number;
    school_year_id: number;
    school_year: string | null;
    semester: string | null;
    is_active: boolean;
    saved_at: string | null;
    sipp: SippReportData | null;
    hte_rows: HteRow[];
};

type SavePayload = {
    sipp: SippReportData | null;
    hte_rows: HteRow[];
};

/**
 * Same base URL your other API calls use. If api.ts already exports a helper for
 * authenticated requests, call that here instead of fetch().
 */
const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? "/api").replace(/\/$/, "");

export async function saveAnnualReport(token: string | null, payload: SavePayload): Promise<void> {
    const res = await fetch(`${API_BASE}/reports/annual-history`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        throw new Error(`Saving the annual report failed (${res.status}).`);
    }
}