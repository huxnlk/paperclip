import type { AttentionFeed, AttentionItem } from "@paperclipai/shared";
import { foldAttentionObligations } from "./attention-obligations";

export function portfolioCards(companyId: string, feed: AttentionFeed) {
  if (feed.companyId !== companyId || feed.nextCursor || feed.items.some(item =>
    item.companyId !== companyId || item.subject.companyId !== companyId ||
    (item.relatedIssue && item.relatedIssue.companyId !== companyId)
  )) throw new Error("Incomplete or mismatched company feed");
  return foldAttentionObligations(feed.items).cards;
}

export function portfolioLink(prefix: string, item: AttentionItem) {
  const base = "/" + encodeURIComponent(prefix);
  // Only follow the server's own company-scoped Paperclip paths.
  for (const href of [item.subject.href, item.relatedIssue?.href]) {
    if (!href?.startsWith(base + "/") || /[\\\s%]/.test(href.split(/[?#]/)[0])) continue;
    const url = new URL(href, "https://paperclip.invalid");
    if (!url.pathname.startsWith(base + "/")) continue;
    if (url.pathname === base + "/settings/access") return base + "/company/settings/access";
    if (/^\/(issues|agents|costs|approvals|decisions)(\/|$)/.test(url.pathname.slice(base.length))) {
      return url.pathname + url.search + url.hash;
    }
  }
  if (item.sourceKind === "decision") return base + "/decisions?decisionId=" + encodeURIComponent(item.subject.id);
  const issue = item.relatedIssue ?? (item.subject.kind === "issue" ? item.subject : null);
  if (!issue) return base + "/decisions";
  const anchor = item.sourceKind === "issue_thread_interaction" ? "#interaction-" + encodeURIComponent(item.subject.id) : "";
  return base + "/issues/" + encodeURIComponent(issue.identifier || issue.id) + anchor;
}
