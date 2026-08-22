import { getBackendUrl } from "@/config/env";
import { Citizen, Application, DepartmentConsent } from "../data/types";

type GatewayEnvelope<T> = {
  success?: boolean;
  data?: T;
  error?: string;
  message?: string;
};

const INTEROP_BASE = getBackendUrl("/interop");

async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${INTEROP_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  let payload: GatewayEnvelope<T> | T;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Gateway returned ${response.status} with no JSON body`);
  }

  if (!response.ok) {
    const errorPayload = payload as GatewayEnvelope<T>;
    throw new Error(errorPayload.error || errorPayload.message || `Gateway request failed with ${response.status}`);
  }

  if (payload && typeof payload === "object" && "data" in payload) {
    return (payload as GatewayEnvelope<T>).data as T;
  }

  return payload as T;
}

/**
 * Fetches all applications belonging to a specific citizen by their Citizen ID.
 */
export async function getApplicationsForCitizen(
  citizenId: string = "CITIZEN-001"
): Promise<{ citizen: Citizen; applications: Application[] }> {
  return requestJson<{ citizen: Citizen; applications: Application[] }>(
    `/citizens/${encodeURIComponent(citizenId)}/applications`
  );
}

/**
 * Fetches all applications across all citizens for official dashboard monitoring.
 */
export async function getAllApplications(): Promise<(Application & { applicant: string; citizenId: string })[]> {
  return requestJson<(Application & { applicant: string; citizenId: string })[]>("/applications/all");
}

/**
 * Submits a new interop clearance application through the gateway.
 */
export async function submitInteropApplication(payload: {
  citizenId?: string;
  title?: string;
  sector?: string;
  projectType?: string;
  location?: string;
  departments?: string[];
} = {}): Promise<{ application: Application; adapterResults: unknown[]; event: unknown }> {
  return requestJson<{ application: Application; adapterResults: unknown[]; event: unknown }>("/applications", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Fetches department consent configurations for a citizen.
 */
export async function getDepartmentConsents(citizenId: string = "CITIZEN-001"): Promise<DepartmentConsent[]> {
  return requestJson<DepartmentConsent[]>(`/citizens/${encodeURIComponent(citizenId)}/consents`);
}

/**
 * Grants/updates granular data sharing consents for a department.
 */
export async function grantConsent(
  citizenId: string,
  departmentId: string,
  consents: Record<string, boolean>
): Promise<{ success: boolean; message: string }> {
  const response = await fetch(
    `${INTEROP_BASE}/citizens/${encodeURIComponent(citizenId)}/consents/${encodeURIComponent(departmentId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ consents }),
    }
  );

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || payload.message || "Failed to update consent");
  }

  return {
    success: Boolean(payload.success),
    message: payload.message || "Consent rules updated successfully",
  };
}

/**
 * Queries the PS 26129 Interop AI Assistant through the gateway.
 */
export async function askInteropAssistant(
  question: string,
  sessionId: string = "interop_session_1"
): Promise<{ answer: string; sources: string[]; grounded: boolean }> {
  const data = await requestJson<{
    session_id?: string;
    answer: string;
    sources?: string[];
    grounded?: boolean;
  }>("/chat/ask", {
    method: "POST",
    body: JSON.stringify({ question, session_id: sessionId }),
  });

  return {
    answer: data.answer,
    sources: data.sources || [],
    grounded: data.grounded ?? false,
  };
}
