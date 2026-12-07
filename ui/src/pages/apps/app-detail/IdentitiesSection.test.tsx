// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { ConnectionGrant, ConnectionGrantsResponse } from "@paperclipai/shared";
import { IdentitiesSection } from "./IdentitiesSection";

const previousActEnvironment = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: previousActEnvironment }));

const owner = "owner-user";
const stamp = new Date("2026-01-01T00:00:00Z");
function grant(status: ConnectionGrant["status"] = "active"): ConnectionGrant {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    companyId: "10000000-0000-4000-8000-000000000002",
    connectionId: "10000000-0000-4000-8000-000000000003",
    kind: "user", subjectUserId: owner, providerTenant: null,
    credentialSecretRefs: [], status, isDefault: false,
    createdByAgentId: null, createdByUserId: owner,
    revokedAt: null, revokedByAgentId: null, revokedByUserId: null,
    lastUsedAt: null, createdAt: stamp, updatedAt: stamp,
    capabilities: { canRevoke: true, canEditAudience: false },
  };
}
function props(): ComponentProps<typeof IdentitiesSection> {
  const response: ConnectionGrantsResponse = {
    connection: { id: grant().connectionId, uid: "sample-connection" },
    grants: [grant()], currentUserId: owner, members: [],
    capabilities: {
      canConfigure: true, canCreateOrganizationGrant: true,
      canSetCompanyInstall: true, canConnectAsCurrentUser: true,
      canManageAgentInstalls: true, canViewOtherPersonalIdentities: true,
      editableAgentIds: [],
    },
  };
  return {
    appName: "Sample app", credentialPolicy: "per_user", ownerUserId: owner,
    connectedUser: { label: "Owner", image: null }, dedicatedAgent: null,
    grantsQuery: response, loading: false, error: false,
    onConnectAsMe: vi.fn(), onConnectOrganization: vi.fn(), onConnectAgent: vi.fn(),
    onReplaceAudience: vi.fn(), connectPending: false, audiencePending: false,
    audienceError: null, audienceGrantId: null,
    onOpenAudience: vi.fn(), onCloseAudience: vi.fn(),
  };
}
let root: Root | undefined;
function render(input = props()) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<MemoryRouter><IdentitiesSection {...input} /></MemoryRouter>));
  return host;
}
function button(host: HTMLElement, text: string) {
  return [...host.querySelectorAll("button")].find(item => item.textContent?.trim() === text);
}
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

describe("personal connection recovery", () => {
  it.each(["active", "expired", "needs_reauthorization"] as const)(
    "lets the permitted owner reconnect a %s identity through the existing sign-in callback",
    status => {
      const input = props();
      input.grantsQuery!.grants = [grant(status)];
      const host = render(input);
      const reconnect = button(host, "Reconnect");
      expect(reconnect).toBeDefined();
      act(() => reconnect!.click());
      expect(input.onConnectAsMe).toHaveBeenCalledOnce();
      expect(input.onConnectOrganization).not.toHaveBeenCalled();
    },
  );
  it("does not offer another user's retained personal identity for reconnect", () => {
    const input = props();
    input.grantsQuery!.currentUserId = "different-user";
    expect(button(render(input), "Reconnect")).toBeUndefined();
  });
  it("honors the server's denial of personal sign-in", () => {
    const input = props();
    input.grantsQuery!.capabilities.canConnectAsCurrentUser = false;
    expect(button(render(input), "Reconnect")).toBeUndefined();
  });
  it("retains Connect as me for a missing personal identity", () => {
    const input = props();
    input.grantsQuery!.grants = [];
    expect(button(render(input), "Connect as me")).toBeDefined();
  });
  it("cannot start a second sign-in while one is pending", () => {
    const input = props();
    input.connectPending = true;
    const reconnect = button(render(input), "Reconnect");
    expect(reconnect?.disabled).toBe(true);
    act(() => reconnect!.click());
    expect(input.onConnectAsMe).not.toHaveBeenCalled();
  });
});
