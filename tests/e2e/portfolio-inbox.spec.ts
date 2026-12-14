import { expect, test, type APIResponse } from "@playwright/test";

async function json(response: APIResponse) {
  expect(response.ok(), `${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

for (const mobile of [false, true]) {
  test(`portfolio inbox isolates companies, handles outage, and opens originals (${mobile ? "mobile" : "desktop"})`, async ({ page, request }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    const stamp = `${Date.now()}-${mobile ? "mobile" : "desktop"}`;
    const names = ["Portfolio Alpha", "Portfolio Bravo", "Portfolio Empty", "Portfolio Archived"].map(name => `${name} ${stamp}`);
    const [alpha, bravo, empty, archived] = await Promise.all(names.map(async name =>
      json(await request.post("/api/companies", { data: { name } }))));
    const addBlockedIssue = async (companyId: string, title: string, action?: string) => {
      const issue = await json(await request.post(`/api/companies/${companyId}/issues`, { data: {
        title, status: action ? "todo" : "blocked",
      } }));
      if (action) await json(await request.patch(`/api/issues/${issue.id}`, { data: {
        status: "blocked", unblockDescriptor: { owner: "board", action },
      } }));
      return issue;
    };
    const [alphaIssue, bravoIssue, archivedIssue, ordinaryBlocker, legacyRequest] = await Promise.all([
      addBlockedIssue(alpha.id, `${alpha.name} unblock review`, "Review Alpha fixture"),
      addBlockedIssue(bravo.id, `${bravo.name} unblock review`, "Review Bravo fixture"),
      addBlockedIssue(archived.id, `${archived.name} blocked task`),
      addBlockedIssue(empty.id, `${empty.name} waiting for delivery`),
      addBlockedIssue(empty.id, `Decide: ${empty.name} confirm scope`),
    ]);
    await json(await request.patch(`/api/companies/${archived.id}`, { data: { status: "archived" } }));
    for (const company of [alpha, bravo]) {
      await json(await request.put(`/api/companies/${company.id}/workspace-preferences/me`, { data: {
        coordinatorWorkspaceEnabled: true,
      } }));
    }

    const feedPath = (companyId: string) => `/api/companies/${companyId}/attention`;
    const alphaFeed = await json(await request.get(`${feedPath(alpha.id)}?all=true`));
    expect(alphaFeed.items.some((item: {subject: {id: string}}) => item.subject.id === alphaIssue.id)).toBe(true);
    const observed: string[] = [];
    page.on("request", req => { const url = new URL(req.url()); if (url.pathname.endsWith("/attention")) observed.push(url.pathname); });
    let bravoMode: "unavailable" | "mismatch" | "online" = "unavailable";
    await page.route(url => url.pathname === feedPath(bravo.id) && url.searchParams.has("all"), async route => {
      if (bravoMode === "unavailable") return route.fulfill({ status: 503, json: { error: "Fixture partial outage" } });
      if (bravoMode === "mismatch") return route.fulfill({ status: 200, json: alphaFeed });
      return route.continue();
    });

    try {
      await page.goto(`/${alpha.issuePrefix}/decisions?fixture=retained`);
      await page.getByRole("button", {name:"All companies",exact:true}).click();
      await expect(page).toHaveURL(/fixture=retained.*scope=portfolio/);
      const portfolio = page.getByRole("region", {name:"All companies",exact:true});
      const alphaCard = portfolio.getByRole("link", {name:new RegExp(alphaIssue.title)});
      const bravoCard = portfolio.getByRole("link", {name:new RegExp(bravoIssue.title)});
      await expect(alphaCard).toBeVisible({timeout:30_000});
      await expect(portfolio.getByRole("button", {name:`${bravo.name} · Unavailable`,exact:true})).toBeVisible();
      await expect(portfolio.getByText(archived.name, {exact:false})).toHaveCount(0);
      expect(observed).not.toContain(feedPath(archived.id));
      await expect(portfolio.getByRole("link", {name:new RegExp(archivedIssue.title)})).toHaveCount(0);
      await expect(portfolio.getByText("No pending items in this view.")).toHaveCount(0);
      const announcement = page.getByRole("button", { name: "Dismiss announcement", exact: true });
      if (await announcement.isVisible()) await announcement.click();
      await portfolio.getByRole("button", {name:`${empty.name} · 0 · 1 need clarification`,exact:true}).click();
      const clarification = portfolio.getByRole("region", {name:"Needs clarification (1)",exact:true});
      await expect(clarification.getByRole("link")).toHaveAttribute("href", `/${empty.issuePrefix}/issues/${legacyRequest.identifier}`);
      const blocked = portfolio.locator("details").filter({hasText:"Blocked work (1)"});
      const blockedLink = blocked.locator("a").filter({hasText:ordinaryBlocker.title});
      await expect(blockedLink).toBeHidden();
      await blocked.locator("summary").click();
      await expect(blockedLink).toBeVisible();
      await expect(blockedLink).toHaveAttribute("href", `/${empty.issuePrefix}/issues/${ordinaryBlocker.identifier}`);
      await expect(portfolio.getByText("No pending items in this view.")).toBeVisible();
      await expect(alphaCard).toHaveCount(0);
      await portfolio.getByRole("button", {name:"All",exact:true}).click();

      bravoMode = "mismatch";
      const wrongFeed = page.waitForResponse(response => new URL(response.url()).pathname === feedPath(bravo.id));
      await portfolio.getByRole("button", {name:"Refresh",exact:true}).click();
      expect((await wrongFeed).status()).toBe(200);
      await expect(portfolio.getByRole("button", {name:`${bravo.name} · Unavailable`,exact:true})).toBeVisible();
      await expect(alphaCard).toHaveCount(1);
      await expect(bravoCard).toHaveCount(0);

      bravoMode = "online";
      await portfolio.getByRole("button", {name:"Refresh",exact:true}).click();
      await expect(bravoCard).toBeVisible({timeout:30_000});
      await expect(bravoCard).toHaveAttribute("href", `/${bravo.issuePrefix}/issues/${bravoIssue.identifier}`);
      if (await announcement.isVisible()) await announcement.click();
      const [original] = await Promise.all([page.waitForEvent("popup"), bravoCard.click()]);
      await expect(original).toHaveURL(new RegExp(`/${bravo.issuePrefix}/issues/${bravoIssue.identifier}$`));
      await expect(original.getByText(bravoIssue.title, {exact:true}).first()).toBeVisible({timeout:30_000});
      await original.close();
      await expect(page).toHaveURL(/scope=portfolio/);
      await portfolio.getByRole("button", {name:"Back to company inbox",exact:true}).click();
      await expect(page).toHaveURL(/fixture=retained$/);
      await expect(page.getByRole("button", {name:"All companies",exact:true})).toBeVisible();
    } finally {
      for (const company of [alpha, bravo, empty]) {
        await request.patch(`/api/companies/${company.id}`, { data: { status: "archived" } });
      }
    }
  });
}
