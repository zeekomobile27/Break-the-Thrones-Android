export type CompetitiveResultRequest = {
  requestId?: unknown;
  matchId?: unknown;
  result?: unknown;
};

export function validateCompetitiveResultRequest(value: CompetitiveResultRequest): string | null {
  if (!value || typeof value !== "object") return "invalid-payload";
  if (typeof value.requestId !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(value.requestId)) return "invalid-request-id";
  if (typeof value.matchId !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(value.matchId)) return "invalid-match-id";
  if (!value.result || typeof value.result !== "object" || Array.isArray(value.result)) return "invalid-result";
  return null;
}

/** This release contains no authoritative combat resolver, so production stays disabled. */
export const competitiveExecutionEnabled = false;
