import { describe, expect, it } from "vitest";
import type { ProviderQuotaResult } from "@paperclipai/shared";
import { quotaUnavailableMessage, retainQuotaWindows } from "./quota-refresh";

const snapshot: ProviderQuotaResult = {
  provider: "anthropic",
  accountKey: "account",
  ok: true,
  windows: [{ label: "Session", usedPercent: 32, resetsAt: null, valueLabel: null }],
  capturedAt: "2026-01-01T00:00:00Z",
};

function failure(errorFamily: ProviderQuotaResult["errorFamily"]): ProviderQuotaResult {
  return { provider: snapshot.provider, accountKey: snapshot.accountKey, ok: false, errorFamily, windows: [] };
}

describe("subscription quota failures", () => {
  it("drops the prior snapshot when the provider refuses access", () => {
    const denied = failure("permission_denied");
    expect(retainQuotaWindows([snapshot], [denied])).toEqual([denied]);
    expect(quotaUnavailableMessage(false, denied.errorFamily)).toContain("denied quota access");
  });

  it("keeps a dated snapshot when the same account's provider is temporarily unavailable", () => {
    const unavailable = failure("provider_unavailable");
    expect(retainQuotaWindows([snapshot], [unavailable])[0]).toMatchObject({
      ok: false,
      windows: snapshot.windows,
      capturedAt: snapshot.capturedAt,
    });
    expect(quotaUnavailableMessage(true, unavailable.errorFamily)).toContain("last reported quota");
  });

  it("separates a missing connection from a failed sign-in", () => {
    const missing = failure("credentials_unavailable");
    expect(retainQuotaWindows([snapshot], [missing])).toEqual([missing]);
    expect(quotaUnavailableMessage(false, missing.errorFamily)).toContain("Check its status");
    expect(quotaUnavailableMessage(false, "authentication_required")).toContain("Reconnect");
  });
});
