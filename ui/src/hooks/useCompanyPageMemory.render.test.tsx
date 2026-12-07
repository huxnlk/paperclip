// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { useCompanyPageMemory } from "./useCompanyPageMemory";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const companies = [{ id: "first", issuePrefix: "ONE" }, { id: "second", issuePrefix: "TWO" }];
let selection = { companies, selectedCompanyId: "first", selectedCompany: companies[0], selectionSource: "manual" };
vi.mock("../context/CompanyContext", () => ({ useCompany: () => selection }));
vi.mock("@/lib/router", async () => await import("react-router-dom"));

afterEach(() => { localStorage.clear(); document.body.innerHTML = ""; });

it.each([
  { remembered: undefined, start: "/ONE/chats/first-agent", destination: "/TWO/chats", expected: "/TWO/chats" },
  { remembered: "/dashboard", start: "/ONE/chats/first-agent", destination: "/TWO/chats", expected: "/TWO/chats" },
  { remembered: "/issues/TWO-1", start: "/ONE/chats/first-agent", destination: "/TWO/chats", expected: "/TWO/chats" },
  { remembered: "/issues/TWO-1", start: "/ONE/dashboard", destination: "/TWO/dashboard", expected: "/TWO/issues/TWO-1" },
  { remembered: undefined, start: "/ONE/dashboard", destination: "/TWO/dashboard", expected: "/TWO/dashboard" },
])("switches $start to $expected when target memory is $remembered", async ({ remembered, start, destination, expected }) => {
  selection = { companies, selectedCompanyId: "first", selectedCompany: companies[0], selectionSource: "manual" };
  localStorage.setItem("paperclip.companyPaths", JSON.stringify({ second: remembered }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function Harness() {
    const [, render] = useState(0);
    const navigate = useNavigate();
    const location = useLocation();
    useCompanyPageMemory();
    return <><output>{location.pathname}</output><button onClick={() => {
      selection = { ...selection, selectedCompanyId: "second", selectedCompany: companies[1] };
      render(1);
      navigate(destination);
    }}>Switch</button></>;
  }
  try {
    await act(async () => root.render(<MemoryRouter initialEntries={[start]}><Harness /></MemoryRouter>));
    await act(async () => container.querySelector("button")!.click());
    expect(container.querySelector("output")?.textContent).toBe(expected);
  } finally {
    await act(async () => root.unmount());
  }
});
