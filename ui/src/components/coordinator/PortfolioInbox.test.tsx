// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { PortfolioInbox } from "./PortfolioInbox";

const list = vi.hoisted(() => vi.fn());
vi.mock("@/api/attention", () => ({ attentionApi: { list } }));
vi.mock("@/context/CompanyContext", () => ({useCompany: () => ({
  companies: ["One", "Two", "Three", "Old"].map(name => ({
    id:name,name,issuePrefix:name.toUpperCase(),status:name === "Old" ? "archived" : "active",
  })),
})}));
vi.mock("@/hooks/useCoordinatorWorkspaceEnabled", () => ({useCoordinatorWorkspaceEnabled: () => ({userId:"owner"})}));

it("shows only personal items, handles partial outage and isolates empty filters", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient();
  list.mockImplementation(async (companyId: string) => {
    if (companyId === "Two") throw new Error("Unavailable");
    return { companyId, items: companyId === "Three" ? [] : [{
      id:"i",companyId,sourceKind:"blocker_attention",createdAt:"2026-12-08",activityAt:"2026-12-14",
      subject:{kind:"issue",companyId,identifier:"ONE-1",title:"Decide: Check photos?",href:"/ONE/issues/ONE-1"},
      whyNow:"Blocks 0 tasks and needs human attention.",
    }] };
  });
  try {
    await act(async () => root.render(<QueryClientProvider client={client}><PortfolioInbox back={() => {}} /></QueryClientProvider>));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    expect(list.mock.calls.map(args => args[0])).toEqual(["One","Two","Three"]);
    for (const args of list.mock.calls) expect(args[1]).toEqual({all:true,view:"mine"});
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/ONE/issues/ONE-1");
    expect(container.textContent).toContain("Two · Unavailable");
    expect(container.textContent).not.toContain("Blocks 0");
    const filter = Array.from(container.querySelectorAll("button")).find(b => b.textContent?.includes("Three"));
    await act(async () => filter!.click());
    expect(container.textContent).toContain("No pending items");
    expect(container.querySelector("a")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    client.clear();
  }
});
