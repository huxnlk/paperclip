import type { ProviderQuotaResult } from "@paperclipai/shared";

const unavailableQuotaAccess = new Set([
  "credentials_unavailable",
  "permission_denied",
  "authentication_required",
  "refresh_token_reused",
  "refresh_token_expired",
  "refresh_token_invalidated",
]);

/** Keep last successful windows through transient failures, never missing or denied access. */
export function retainQuotaWindows(
  previous: ProviderQuotaResult[] | undefined,
  incoming: ProviderQuotaResult[],
): ProviderQuotaResult[] {
  return incoming.map((result) => {
    if (result.ok || (result.errorFamily && unavailableQuotaAccess.has(result.errorFamily))) return result;
    const last = previous?.find((entry) => entry.provider === result.provider && entry.accountKey === result.accountKey);
    return last?.windows.length
      ? { ...result, windows: last.windows, source: last.source, capturedAt: last.capturedAt }
      : result;
  });
}

// Never render adapter diagnostics, even when talking to an older server.
export function quotaUnavailableMessage(
  hasPreviousWindows: boolean,
  errorFamily?: ProviderQuotaResult["errorFamily"],
): string {
  switch (errorFamily) {
    case "permission_denied":
      return "The provider denied quota access. Check usage with your provider.";
    case "credentials_unavailable":
      return "No usable subscription connection. Check its status in AI connections.";
    case "authentication_required":
    case "refresh_token_reused":
    case "refresh_token_expired":
    case "refresh_token_invalidated":
      return "Reconnect this subscription in AI connections to check quota.";
    default:
      return hasPreviousWindows
        ? "Showing the last reported quota. The current quota is unavailable."
        : "Subscription quota is currently unavailable. Check usage with your provider.";
  }
}
