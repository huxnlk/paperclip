import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { attentionApi } from "@/api/attention";
import { useCompany } from "@/context/CompanyContext";
import { useCoordinatorWorkspaceEnabled } from "@/hooks/useCoordinatorWorkspaceEnabled";
import { coordinatorAttentionQueryKey, coordinatorCardTitle } from "@/lib/coordinator-attention";
import { portfolioCards, portfolioLink } from "@/lib/portfolio-inbox";
import { Button } from "@/components/ui/button";

const stamp = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

export function PortfolioInbox({ back }: { back: () => void }) {
  const { companies, error } = useCompany();
  const { userId } = useCoordinatorWorkspaceEnabled();
  const [limit, setLimit] = useState(30);
  const [filter, setFilter] = useState("");
  const active = companies.filter(company => company.status !== "archived");
  const results = useQueries({ queries: active.map(({ id }) => ({
    queryKey: [...coordinatorAttentionQueryKey(id, userId, "mine"), "portfolio"],
    queryFn: async () => portfolioCards(id, await attentionApi.list(id, { all: true, view: "mine" })),
    enabled: Boolean(userId) && !error,
    retry: false,
    gcTime: 0,
    refetchOnMount: "always" as const,
    refetchOnWindowFocus: "always" as const,
  })) });
  const visible = results.filter((_, index) => !filter || active[index].id === filter);
  const rows = active.flatMap((company, index) => {
    const query = results[index];
    if (!userId || error || !query.isSuccess || !query.isFetchedAfterMount) return [];
    return query.data.map(item => ({ company, item }));
  }).filter(({company}) => !filter || company.id === filter)
    .sort((a,b) => Date.parse(b.item.activityAt) - Date.parse(a.item.activityAt));

  return <section className="space-y-5" aria-label="All companies">
    <Button variant="ghost" size="sm" onClick={back}>Back to company inbox</Button>
    <h1 className="text-2xl font-medium">All companies</h1>
    <p className="text-sm text-muted-foreground">Your pending items, most recent activity first. Open the original to respond.</p>
    {!userId || error ? <p role="alert">Company access unavailable.</p> : <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" aria-pressed={!filter} onClick={() => setFilter("")}>All</Button>
        {active.map((company,index) => {
          const q = results[index];
          const label = q.isError ? "Unavailable" : q.isSuccess && q.isFetchedAfterMount ? q.data.length : "Checking…";
          return <Button key={company.id} size="sm" variant={filter === company.id ? "secondary" : "outline"}
            aria-pressed={filter === company.id} onClick={() => {setFilter(company.id); setLimit(30);}}>
            {company.name} · {label}
          </Button>;
        })}
        <Button size="sm" variant="ghost" onClick={() => results.forEach(q => void q.refetch())}>Refresh</Button>
      </div>
      {visible.some(q => q.isFetching) && <p role="status">Checking for updates...</p>}
      {rows.length === 0 && visible.length > 0 && visible.every(q => q.isSuccess && q.isFetchedAfterMount) &&
        <p>No pending items in this view.</p>}
      <ul className="divide-y">{rows.slice(0,limit).map(({company,item}) => {
        const title = (item.subject.title?.startsWith("Decide:") ? item.subject.title : coordinatorCardTitle(item) || item.whyNow).replace(/^Decide:\s*/i, "");
        const reference = item.relatedIssue?.identifier ?? item.subject.identifier;
        const reason = /^Blocks \d+ tasks? and needs human attention\.?$/i.test(item.whyNow)
          ? "The task is blocked. Check who owns the next step before acting." : item.whyNow;
        return <li key={company.id + ":" + item.id} className="space-y-1 py-4">
          <div className="text-xs text-muted-foreground">{company.name} · {reference || item.sourceKind.replaceAll("_"," ")} · Created {stamp.format(new Date(item.createdAt))} · Activity {stamp.format(new Date(item.activityAt))}</div>
          <a className="block font-medium hover:underline" href={portfolioLink(company.issuePrefix,item)} target="_blank" rel="noopener noreferrer">{title} ↗</a>
          {reason && reason !== title && <p className="text-sm text-muted-foreground">{reason}</p>}
          {item.originAgentName && <p className="text-xs text-muted-foreground">From {item.originAgentName}</p>}
        </li>;
      })}</ul>
      {rows.length > limit && <Button variant="outline" onClick={() => setLimit(limit + 30)}>Show more</Button>}
    </>}
  </section>;
}
