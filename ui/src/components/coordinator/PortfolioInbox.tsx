import { useState } from "react";
import type { AttentionItem } from "@paperclipai/shared";
import { useQueries } from "@tanstack/react-query";
import { attentionApi } from "@/api/attention";
import { useCompany } from "@/context/CompanyContext";
import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { coordinatorAttentionQueryKey } from "@/lib/coordinator-attention";
import { portfolioCards, portfolioLink } from "@/lib/portfolio-inbox";
import { Button } from "@/components/ui/button";

const pageSize = 30;
const stamp = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

type PortfolioRow = {
  company: { id: string; name: string; issuePrefix: string };
  item: AttentionItem;
};

function newerFirst(a: PortfolioRow, b: PortfolioRow) {
  return Date.parse(b.item.activityAt) - Date.parse(a.item.activityAt);
}

function PortfolioRows({ rows, category = "pending" }: { rows: PortfolioRow[]; category?: "pending" | "clarification" | "blocked" }) {
  return <ul className="divide-y">{rows.map(({ company, item }) => {
    const blocked = category === "blocked";
    const title = (item.subject.title || (blocked ? "Blocked task" : item.whyNow || "Review item")).replace(/^Decide:\s*/i, "");
    const reference = item.relatedIssue?.identifier ?? item.subject.identifier;
    const count = item.detail?.kind === "blocker" ? item.detail.blockedTaskCount : undefined;
    const reason = category === "pending" ? item.whyNow : blocked && count ? `Blocks ${count} ${count === 1 ? "task" : "tasks"}.` : null;
    return <li key={`${company.id}:${item.id}`} className="space-y-1 py-4">
      <div className="text-xs text-muted-foreground">{company.name} · {reference || item.sourceKind.replaceAll("_", " ")} · Created {stamp.format(new Date(item.createdAt))} · Activity {stamp.format(new Date(item.activityAt))}</div>
      <a className="block font-medium hover:underline" href={portfolioLink(company.issuePrefix, item)} target="_blank" rel="noopener noreferrer">{title} ↗</a>
      {reason && reason !== title && <p className="text-sm text-muted-foreground">{reason}</p>}
      {item.originAgentName && <p className="text-xs text-muted-foreground">From {item.originAgentName}</p>}
    </li>;
  })}</ul>;
}

export function PortfolioInbox({ back }: { back: () => void }) {
  const { companies, error } = useCompany();
  const { userId } = useCoordinatorWorkspaceEnabled();
  const [limit, setLimit] = useState(pageSize);
  const [clarificationLimit, setClarificationLimit] = useState(pageSize);
  const [blockedLimit, setBlockedLimit] = useState(pageSize);
  const [filter, setFilter] = useState("");
  const active = companies.filter(company => company.status !== "archived");
  const results = useQueries({ queries: active.map(({ id }) => ({
    queryKey: [...coordinatorAttentionQueryKey(id), userId, "portfolio"],
    queryFn: async () => portfolioCards(id, await attentionApi.list(id, { all: true })),
    enabled: Boolean(userId) && !error,
    retry: false,
    gcTime: 0,
    refetchOnMount: "always" as const,
    refetchOnWindowFocus: "always" as const,
  })) });
  const selected = active.some(c => c.id === filter) ? filter : "";
  const visible = results.filter((_, index) => !selected || active[index].id === selected);
  const rows: PortfolioRow[] = [];
  const clarificationRows: PortfolioRow[] = [];
  const blockedRows: PortfolioRow[] = [];
  for (const [index, company] of active.entries()) {
    const query = results[index];
    if ((selected && company.id !== selected) || !userId || error || !query.isSuccess || !query.isFetchedAfterMount) continue;
    for (const item of query.data.pending) rows.push({ company, item });
    for (const item of query.data.needsClarification) clarificationRows.push({ company, item });
    for (const item of query.data.blocked) blockedRows.push({ company, item });
  }
  rows.sort(newerFirst);
  clarificationRows.sort(newerFirst);
  blockedRows.sort(newerFirst);

  function selectCompany(id: string) {
    setFilter(id);
    setLimit(pageSize);
    setClarificationLimit(pageSize);
    setBlockedLimit(pageSize);
  }

  return <section className="space-y-5" aria-label="All companies">
    <Button variant="ghost" size="sm" onClick={back}>Back to company inbox</Button>
    <h1 className="text-2xl font-medium">All companies</h1>
    <p className="text-sm text-muted-foreground">Pending items, most recent activity first. Company buttons show pending counts and flag requests that need clarification.</p>
    {!userId || error ? <p role="alert">Company access unavailable.</p> : <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" aria-pressed={!selected} onClick={() => selectCompany("")}>All</Button>
        {active.map((company,index) => {
          const q = results[index];
          const label = q.isError ? "Unavailable" : q.isSuccess && q.isFetchedAfterMount ? q.data.pending.length : "Checking…";
          const clarificationCount = q.isSuccess && q.isFetchedAfterMount ? q.data.needsClarification.length : 0;
          return <Button key={company.id} size="sm" variant={selected === company.id ? "secondary" : "outline"}
            aria-pressed={selected === company.id} onClick={() => selectCompany(company.id)}>
            {company.name} · {label}{clarificationCount > 0 && ` · ${clarificationCount} need clarification`}
          </Button>;
        })}
        <Button size="sm" variant="ghost" onClick={() => results.forEach(q => void q.refetch())}>Refresh</Button>
      </div>
      {visible.some(q => q.isFetching) && <p role="status">Checking for updates...</p>}
      {rows.length === 0 && visible.length > 0 && visible.every(q => q.isSuccess && q.isFetchedAfterMount) &&
        <p>No pending items in this view.</p>}
      <PortfolioRows rows={rows.slice(0, limit)} />
      {rows.length > limit && <Button variant="outline" onClick={() => setLimit(limit + pageSize)}>Show more</Button>}
      {clarificationRows.length > 0 && <section className="rounded-lg border border-border px-4 py-3" aria-labelledby="portfolio-clarification-heading">
        <h2 id="portfolio-clarification-heading" className="text-sm font-medium">Needs clarification ({clarificationRows.length})</h2>
        <p className="text-sm text-muted-foreground">These tasks have a decision title. Open the task to confirm what it needs.</p>
        <PortfolioRows rows={clarificationRows.slice(0, clarificationLimit)} category="clarification" />
        {clarificationRows.length > clarificationLimit && <Button variant="outline" onClick={() => setClarificationLimit(clarificationLimit + pageSize)}>Show more requests needing clarification</Button>}
      </section>}
      {blockedRows.length > 0 && <details className="rounded-lg border border-border px-4">
        <summary className="cursor-pointer py-3 text-sm font-medium">Blocked work ({blockedRows.length})</summary>
        <PortfolioRows rows={blockedRows.slice(0, blockedLimit)} category="blocked" />
        {blockedRows.length > blockedLimit && <Button variant="outline" className="mb-4" onClick={() => setBlockedLimit(blockedLimit + pageSize)}>Show more blocked work</Button>}
      </details>}
    </>}
  </section>;
}
