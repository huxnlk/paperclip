import { describe, expect, it } from "vitest";
import type { AttentionItem, AttentionFeed } from "@paperclipai/shared";
import { portfolioCards, portfolioLink } from "./portfolio-inbox";

const item = {
  id: "1", companyId: "a", sourceKind: "blocker_attention", dedupKey: "blocked-owner:task:transition",
  subject: { id: "task", identifier: "A-3", kind: "issue", companyId: "a", href: "https://example.org" }
} as AttentionItem;
const feed = (items: AttentionItem[]) => ({companyId:"a", items, nextCursor:null} as AttentionFeed);

describe("Board inbox across companies", () => {
  it("never follows untrusted subject links", () => {
    expect(portfolioLink("A", item)).toBe("/A/issues/A-3");
  });
  it.each(["/A/approvals/4", "/A/costs", "/A/agents/1/runs/2", "/A/decisions?decisionId=3"])("preserves %s", href => {
    expect(portfolioLink("A", {...item,subject:{...item.subject,href}})).toBe(href);
  });
  it.each(["/B/issues/B-1", "/A/../B/issues/B-1", "/A/issues/%2e%2e/../B"])("rejects %s", href => {
    expect(portfolioLink("A", {...item,subject:{...item.subject,href}})).toBe("/A/issues/A-3");
  });
  it("fixes the legacy access link", () => {
    expect(portfolioLink("A", {...item,subject:{...item.subject,href:"/A/settings/access"}})).toBe("/A/company/settings/access");
  });
  it("keeps questions attached to the original task", () => {
    expect(portfolioLink("A", {...item,sourceKind:"issue_thread_interaction",relatedIssue:item.subject,
      subject:{...item.subject,id:"ask"}})).toBe("/A/issues/A-3#interaction-ask");
  });
  it("rejects a mismatched company anywhere in the feed", () => {
    const other = {...item.subject,companyId:"b"};
    expect(() => portfolioCards("b",feed([item]))).toThrow();
    for (const patch of [{companyId:"b"},{subject:other},{relatedIssue:other}])
      expect(() => portfolioCards("a",feed([{...item,...patch}]))).toThrow();
  });
  it("does not report a partial feed as complete", () => {
    expect(() => portfolioCards("a",{...feed([]),nextCursor:"more"})).toThrow();
  });
  it("retains explicit requests alongside separate legacy decisions and inferred blockers", () => {
    const duplicate = { ...item, id: "duplicate", dedupKey: "blocker:task" };
    const blocked = { ...duplicate, id: "blocked", subject: { ...item.subject, id: "other", title: "Waiting on a dependency" } };
    const legacy = { ...duplicate, id: "legacy", subject: { ...item.subject, id: "legacy", title: "Decide: Confirm scope" } };
    const decision = { ...item, id: "decision", sourceKind: "decision" } as AttentionItem;
    for (const inputs of [[duplicate, item, blocked, legacy, decision], [item, duplicate, blocked, legacy, decision]]) {
      expect(portfolioCards("a", feed(inputs))).toEqual({ pending: [item, decision], needsClarification: [legacy], blocked: [blocked] });
    }
  });
  it("uses the company inbox identity and keeps distinct subjects", () => {
    const items = Array.from({length:500},(_,i) => ({...item,id:"e"+i,subject:{...item.subject,id:String(i)}}));
    expect(portfolioCards("a",feed([...items,...items]))).toEqual({ pending: items, needsClarification: [], blocked: [] });
  });
});
