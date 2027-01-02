// End to end, in order, through one real browser: the public sites, an admin
// editing, the invitation and joining flow, a second membership,
// the directory, and the platform console.
import { expect, test, type Page } from "@playwright/test";
import { PORT, lastMail, mark, outbox, signedIn, site, verifyEmail } from "./helpers";

const ADMIN = "admin@example.org"; // platform admin and an admin of 示例大学湾区校友会
const MED_ADMIN = "med-admin@example.org"; // an admin of 示例大学医学院湾区校友会
const NEWCOMER = "zhangsan@example.org";

test.describe.configure({ mode: "serial" });

/** A public page's own content: it is shown inside a sandboxed frame. */
const body = (p: Page) => p.frameLocator('[data-testid="page-frame"]');

test("each address serves its own site", async ({ page }) => {
  await page.goto(site("bay"));
  await expect(page).toHaveTitle("示例大学湾区校友会");
  await expect(page.getByRole("navigation", { name: "主导航" }).getByRole("link")).toHaveText(["简介", "理事会成员", "董事会成员", "捐助校友会", "校友社区", "登录"]);
  await expect(body(page).getByText("成立于2008年")).toBeVisible();

  // The bare domain shows the same site as the bay subdomain.
  await page.goto(`http://localhost:${PORT}/理事会成员`);
  await expect(page).toHaveTitle("理事会成员 - 示例大学湾区校友会");
  await expect(body(page).getByTestId("leaders").getByRole("listitem")).toHaveCount(4);

  await page.goto(site("med"));
  await expect(page).toHaveTitle("示例大学医学院湾区校友会");
  await expect(body(page).getByText("成立于2008年")).toHaveCount(0);

  await page.goto(site("global"));
  await expect(page.getByText("由示例大学湾区校友会发起并运营。各地校友会独立自主，运营各自的网站和社区。")).toBeVisible();
  await expect(page.getByTestId("chapter-list").getByRole("link")).toHaveText(["示例大学湾区校友会", "示例大学医学院湾区校友会"]);
  await page.goto(site("bay"));
  await expect(body(page).getByText("本会也是示例大学海外校友联网的发起方")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("示例大学湾区校友会理事会 · 示例大学海外校友联网发起方");
  await page.goto(site("global"));

  const unknown = await page.goto(site("nowhere"));
  expect(unknown?.ok()).toBeTruthy();
  await expect(page.getByText("未找到站点")).toBeVisible();
});

test("a chapter's public pages", async ({ page }) => {
  await page.goto(site("bay", "/理事会成员"));
  await expect(page.getByRole("heading", { name: "理事会成员" })).toBeVisible();
  await expect(body(page).getByTestId("leaders").getByRole("listitem")).toHaveCount(4);
  await expect(body(page).getByTestId("leaders")).toContainText("林一鸣");
  await expect(body(page).getByTestId("leaders")).toContainText("会长");

  // The header marks the page the visitor is on.
  const nav = page.getByRole("navigation", { name: "主导航" });
  await expect(nav.locator('[aria-current="page"]')).toHaveText(["理事会成员"]);
  await page.goto(site("bay"));
  await expect(nav.locator('[aria-current="page"]')).toHaveText(["简介"]);
  await page.goto(site("bay", "/community"));
  await expect(nav.locator('[aria-current="page"]')).toHaveText(["校友社区"]);

  await page.goto(site("bay", "/董事会成员"));
  await expect(body(page).getByTestId("leaders").getByRole("listitem")).toHaveCount(3);
  await expect(body(page).getByTestId("leaders")).toContainText("陈国栋");

  await page.goto(site("bay", "/捐助校友会"));
  await expect(body(page).getByText("bay@example.org").first()).toBeVisible();
  await expect(body(page).getByText("Payable to Example University Alumni Bay Area")).toBeVisible();
  await expect(body(page).getByRole("heading", { name: "关于示例大学湾区校友会" })).toBeVisible();

  // The same address on the other chapter is not found: pages belong to one chapter.
  const res = await page.goto(site("med", "/理事会成员"));
  expect(res?.status()).toBe(404);
});

test("member pages need sign-in, and sign-in needs an account", async ({ page }) => {
  await page.goto(site("bay", "/directory"));
  await expect(page).toHaveURL(/\/signin\?next=%2Fdirectory/);
  await verifyEmail(page, "stranger@example.org");
  await expect(page.getByText("还没有校友档案")).toBeVisible();
});

test("a visitor who opens 校友社区 gets an introduction and a sign-in button, nothing else", async ({ page }) => {
  await page.goto(site("bay"));
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "校友社区" }).click();
  await expect(page.getByRole("heading", { name: "校友社区" })).toBeVisible();
  await expect(page.getByTestId("member-count")).toHaveText("已有 1 位校友加入");
  await expect(page.getByRole("main").getByRole("link", { name: "登录" })).toHaveAttribute("href", "/signin?next=%2Fcommunity");
  await expect(page.getByTestId("how-to-join")).toContainText("可以请任何一位已加入的校友发一个邀请链接，或者发邮件到 bay@example.org");
  // Deep links show the same introduction, never content.
  for (const path of ["/community/s/forum", "/community/members", "/community/s/welcome"]) {
    await page.goto(site("bay", path));
    await expect(page.getByTestId("member-count")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "社区导航" })).toHaveCount(0);
  }
});

test("a member signs in and lands on the feed, which opens with the welcome", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await expect(admin.getByRole("heading", { name: "动态" })).toBeVisible();
  await expect(admin.getByRole("navigation", { name: "社区导航" }).getByRole("link")).toHaveText(["动态", "欢迎", "打个招呼", "论坛", "兴趣小组", "活动", "照片", "成员", "收件箱", "我的档案", "我的个人主页", "邀请校友", "连接 AI 助手", "全球校友社区"]);
  await expect(admin.getByTestId("welcome-card")).toContainText("欢迎来到示例大学湾区校友会的校友社区");
  await expect(admin.getByRole("heading", { name: "新加入的校友" })).toBeVisible();
});

test("a chapter admin pastes in a new home page, previews it, publishes it, and can go back", async ({ browser, page }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin/pages"));
  await admin.getByRole("row", { name: /简介/ }).getByRole("link", { name: "编辑" }).click();

  // The instructions for the admin's own AI assistant carry the page as it is now and the site's styles.
  await admin.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await admin.getByRole("button", { name: "复制给 AI 的说明" }).click();
  await expect(admin.getByRole("button", { name: "已复制，去粘贴给 AI 吧" })).toBeVisible();
  const prompt = await admin.evaluate(() => navigator.clipboard.readText());
  for (const part of ["示例大学湾区校友会", "成立于2008年", ".columns-2", "风险提醒", "我的要求"]) expect(prompt).toContain(part);

  // What the assistant wrote is pasted in whole, looked at, and published.
  const box = admin.getByLabel("页面内容（HTML）");
  const before = await box.inputValue();
  await box.fill(`${before}\n<section class="center"><h2>欢迎各位校友回家。</h2><p><a href="/理事会成员">看看理事会</a></p></section>`);
  await expect(admin.getByTestId("page-findings")).toHaveText("这个页面没有脚本，也不从其他网站加载内容。");
  await admin.getByRole("button", { name: "预览", exact: true }).click();
  await expect(admin.getByTestId("page-preview").frameLocator("iframe").getByRole("heading", { name: "欢迎各位校友回家。" })).toBeVisible();
  await admin.getByRole("button", { name: "保存并发布" }).click();
  await expect(admin.getByRole("status")).toHaveText("已保存并发布。");

  // Visitors see it at once; a link in the page takes the whole window to another page of the site.
  await page.goto(site("bay"));
  await expect(body(page).getByRole("heading", { name: "欢迎各位校友回家。" })).toBeVisible();
  await body(page).getByRole("link", { name: "看看理事会" }).click();
  await expect(page).toHaveTitle("理事会成员 - 示例大学湾区校友会");

  // The page as it was before is kept, and one tap brings it back; that can be undone the same way.
  await admin.getByTestId("page-versions").getByRole("button", { name: "恢复这个版本" }).first().click();
  await admin.getByTestId("page-versions").getByRole("button", { name: /确认/ }).first().click();
  await expect(admin.getByRole("status")).toHaveText("已恢复到所选的版本。");
  await page.goto(site("bay"));
  await expect(body(page).getByText("成立于2008年")).toBeVisible();
  await expect(body(page).getByText("欢迎各位校友回家。")).toHaveCount(0);
  await admin.getByTestId("page-versions").getByRole("button", { name: "恢复这个版本" }).first().click();
  await admin.getByTestId("page-versions").getByRole("button", { name: /确认/ }).first().click();
  await expect(admin.getByTestId("page-versions").getByRole("listitem")).toHaveCount(3);
  await page.goto(site("bay"));
  await expect(body(page).getByText("欢迎各位校友回家。")).toBeVisible();
});

test("an admin keeps the site's pictures in one place: upload several, copy an address, delete what is unused", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin/pictures"));
  await expect(admin.getByText("还没有图片。")).toBeVisible();
  // A 1x1 PNG, twice under two names.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await admin.locator('input[type="file"]').setInputFiles([{ name: "emblem.png", mimeType: "image/png", buffer: png }, { name: "team.png", mimeType: "image/png", buffer: png }]);
  const grid = admin.getByTestId("pictures");
  await expect(grid.getByRole("listitem")).toHaveCount(2);
  await expect(grid).toContainText("emblem.png");

  // The address is what an AI assistant, a page or the settings need.
  await admin.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const emblem = grid.getByRole("listitem").filter({ hasText: "emblem.png" });
  await emblem.getByRole("button", { name: "复制地址" }).click();
  const address = await admin.evaluate(() => navigator.clipboard.readText());
  expect(address).toMatch(/^http:\/\/bay\.lianwang\.localhost:\d+\/files\/[0-9a-f-]{36}\.png$/);
  expect(await admin.evaluate(async (url) => (await fetch(url)).headers.get("content-type"), address)).toBe("image/png");

  // The page editor offers the same pictures and puts them into the instructions for the assistant.
  await admin.goto(site("bay", "/admin/pages"));
  await admin.getByRole("row", { name: /理事会成员/ }).getByRole("link", { name: "编辑" }).click();
  // With only a few pictures, all are offered to the assistant; the admin can leave some out.
  await admin.getByText("告诉 AI 可以用哪些图片（已选 2 张，共 2 张）").click();
  const offered = admin.getByTestId("pictures");
  await offered.getByRole("listitem").filter({ hasText: "team.png" }).getByLabel("给 AI 用").uncheck();
  await expect(admin.getByText("告诉 AI 可以用哪些图片（已选 1 张，共 2 张）")).toBeVisible();
  await admin.getByRole("button", { name: "复制给 AI 的说明" }).click();
  const told = await admin.evaluate(() => navigator.clipboard.readText());
  expect(told).toContain(address);
  expect(told).toContain("emblem.png");
  expect(told).not.toContain("team.png");

  // A picture a page uses cannot be deleted; an unused one can.
  const box = admin.getByLabel("页面内容（HTML）");
  await box.fill(`<img class="photo" src="${address}" alt="会徽">\n${await box.inputValue()}`);
  await admin.getByRole("button", { name: "保存并发布" }).click();
  await expect(admin.getByRole("status")).toHaveText("已保存并发布。");
  await admin.goto(site("bay", "/admin/pictures"));
  await expect(emblem.getByTestId("used-in")).toHaveText("用在：理事会成员");
  await expect(emblem.getByRole("button", { name: "删除" })).toHaveCount(0);
  const team = grid.getByRole("listitem").filter({ hasText: "team.png" });
  await team.getByRole("button", { name: "删除" }).click();
  await team.getByRole("button", { name: "确认删除" }).click();
  await expect(admin.getByRole("status")).toHaveText("图片已删除。");
  await expect(grid.getByRole("listitem")).toHaveCount(1);
});

test("a page may run its own scripts, sealed off from the site; the admin is warned and platform admins are told", async ({ browser, page }) => {
  const admin = await signedIn(browser, "med", MED_ADMIN);
  const since = mark();
  await admin.goto(site("med", "/admin/pages"));
  await admin.getByLabel("标题").fill("倒计时");
  await admin.getByLabel("网址（如：加入我们）").fill("倒计时");
  await admin.getByRole("button", { name: "新建" }).click();
  await admin.getByLabel("页面内容（HTML）").fill(`<p id="out">等待脚本</p>
<script>
  var seen = "看不到";
  try { seen = document.cookie ? "看到了" : "看不到"; } catch (e) { seen = "看不到"; }
  var outside = "碰不到";
  try { outside = parent.document.title ? "碰到了" : "碰不到"; } catch (e) { outside = "碰不到"; }
  document.getElementById("out").textContent = "脚本已运行；登录状态" + seen + "；外面的页面" + outside;
</script>
<script async src="https://widgets.example.net/calendar.js"></script>
<site-embed src="https://calendar.example.com/embed?id=1" height="420"></site-embed>
<p id="after">日历下面的文字</p>`);
  await expect(admin.getByTestId("page-findings")).toContainText("此页面包含脚本（2 处）。");
  await expect(admin.getByTestId("page-findings")).toContainText("会从这些网站加载内容：calendar.example.com, widgets.example.net。");
  await expect(admin.getByTestId("script-warning")).toContainText("发布后平台管理员会收到通知");
  await admin.getByRole("button", { name: "保存并发布" }).click();
  await expect(admin.getByRole("status")).toHaveText("已保存并发布。");

  // The script runs for a visitor, even one who is signed in, but as a stranger to the site.
  await admin.goto(site("med", "/倒计时"));
  await expect(body(admin).first().locator("#out")).toHaveText("脚本已运行；登录状态看不到；外面的页面碰不到");
  // A website the page embeds gets an ordinary frame of its own, between the two parts of the page.
  await expect(admin.getByTestId("page-embed")).toHaveAttribute("src", "https://calendar.example.com/embed?id=1");
  await expect(body(admin).nth(1).locator("#after")).toHaveText("日历下面的文字");
  await page.goto(site("med", "/倒计时"));
  await expect(body(page).first().locator("#out")).toHaveText("脚本已运行；登录状态看不到；外面的页面碰不到");

  // The page list marks it, and the platform admin gets one email and a list to work from.
  await admin.goto(site("med", "/admin/pages"));
  await expect(admin.getByRole("row", { name: /倒计时/ }).getByTestId("has-scripts")).toBeVisible();
  const mail = lastMail(ADMIN, since);
  expect(mail?.subject).toBe("示例大学医学院湾区校友会 发布了含脚本的页面：倒计时");
  expect(mail?.text).toContain("calendar.example.com, widgets.example.net");

  const platform = await signedIn(browser, "global", ADMIN);
  await platform.goto(site("global", "/platform"));
  const row = platform.getByTestId("scripted-pages").getByRole("row", { name: /倒计时/ });
  await expect(row).toContainText("示例大学医学院湾区校友会");
  await expect(row).toContainText("widgets.example.net");
  await platform.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await row.getByRole("button", { name: "复制给 AI 的审查说明" }).click();
  const review = await platform.evaluate(() => navigator.clipboard.readText());
  for (const part of ["倒计时", "脚本 2 处", "widgets.example.net", "document.cookie", "保留、修改，还是下线"]) expect(review).toContain(part);
});

test("news is written like a page: a title first, then a body from the admin's assistant", async ({ browser, page }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin/posts"));
  // A title is all it takes to start; nothing asks for an article published elsewhere.
  await expect(admin.getByRole("textbox")).toHaveCount(1);
  await admin.getByLabel("标题", { exact: true }).fill("新一届理事会名单公布");
  await admin.getByRole("button", { name: "发布", exact: true }).click();
  await expect(admin.getByRole("status")).toHaveText("新闻已发布。可以在下面补充摘要和正文。");

  // The instructions say it is a news item, so the assistant also proposes a title and a summary.
  await admin.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await admin.getByRole("button", { name: "复制给 AI 的说明" }).click();
  expect(await admin.evaluate(() => navigator.clipboard.readText())).toContain("这是一篇新闻");

  await admin.getByLabel("摘要").fill("经校友大会选举，新一届理事会已经产生。");
  await admin.getByLabel("页面内容（HTML）").fill('<section class="center"><h2>感谢上一届理事会</h2><p>新一届理事会任期两年。</p></section>');
  await admin.getByRole("button", { name: "保存", exact: true }).click();
  await expect(admin.getByRole("status")).toHaveText("已保存。");

  // A visitor opens it from its own address and reads the body in the page frame.
  const link = await admin.getByRole("link", { name: "查看页面" }).getAttribute("href");
  await page.goto(site("bay", link!));
  await expect(page.getByRole("heading", { name: "新一届理事会名单公布" })).toBeVisible();
  await expect(body(page).getByRole("heading", { name: "感谢上一届理事会" })).toBeVisible();
  await expect(page.getByRole("link", { name: "阅读原文" })).toHaveCount(0);

  // A link to where it was first published is optional, and only adds a link on the item.
  await admin.getByLabel("原文链接（选填）").fill("https://mp.weixin.qq.com/s/example");
  // The earlier "saved" notice is still on screen, so wait for this save itself.
  await Promise.all([admin.waitForResponse((r) => r.request().method() === "POST"), admin.getByRole("button", { name: "保存", exact: true }).click()]);
  await expect(admin.getByRole("status")).toHaveText("已保存。");
  await page.goto(site("bay", link!));
  await expect(page.getByRole("link", { name: "阅读原文" })).toHaveAttribute("href", "https://mp.weixin.qq.com/s/example");

  // It can be found again in the list and edited.
  await admin.goto(site("bay", "/admin/posts"));
  await admin.getByRole("row", { name: /新一届理事会名单公布/ }).getByRole("link", { name: "编辑" }).click();
  await expect(admin.getByLabel("摘要")).toHaveValue("经校友大会选举，新一届理事会已经产生。");
});

test("an event added in one chapter shows only there", async ({ browser, page }) => {
  const admin = await signedIn(browser, "med", MED_ADMIN);
  // Events are made in the community, by anyone; an admin may put one on the public site too.
  await admin.goto(site("med", "/community/e/new"));
  const form = admin.getByTestId("event-form");
  await form.getByLabel("活动名称").fill("医学院校友春季聚会");
  await form.getByLabel("时间", { exact: true }).fill("2027-03-20T18:00");
  await form.getByLabel("地点").fill("Palo Alto");
  await form.getByLabel("报名链接（选填）").fill("https://lu.ma/med-spring");
  await form.getByLabel("谁能看到").selectOption("public");
  await form.getByRole("button", { name: "发布活动" }).click();
  await expect(admin.getByTestId("event")).toContainText("医学院校友春季聚会");

  await page.goto(site("med"));
  await expect(body(page).getByText("医学院校友春季聚会")).toBeVisible();
  await expect(body(page).getByRole("link", { name: "报名" })).toHaveAttribute("href", "https://lu.ma/med-spring");
  await page.goto(site("bay"));
  await expect(body(page).getByText("欢迎各位校友回家。")).toBeVisible();
  await expect(body(page).getByText("医学院校友春季聚会")).toHaveCount(0);
});

test("an admin of one chapter cannot open another chapter's admin", async ({ browser }) => {
  const medAdminOnBay = await signedIn(browser, "bay", MED_ADMIN);
  // Signed in, but not a member here: the community stays closed, with a note saying why.
  await expect(medAdminOnBay.getByRole("status")).toContainText("可以申请加入示例大学湾区校友会");
  await expect(medAdminOnBay.getByRole("navigation", { name: "社区导航" })).toHaveCount(0);
  await medAdminOnBay.goto(site("bay", "/community/s/forum"));
  await expect(medAdminOnBay.getByTestId("topic")).toHaveCount(0);
  const res = await medAdminOnBay.goto(site("bay", "/admin"));
  expect(res?.status()).toBe(404);
  // The same holds for the routes behind the admin screens, called directly.
  const statuses = await medAdminOnBay.evaluate(async () => {
    const body = new FormData();
    body.set("file", new File(["x"], "a.png", { type: "image/png" }));
    const upload = await fetch("/admin/upload", { method: "POST", body });
    const exported = await fetch("/admin/export");
    const photo = await fetch("/community/upload", { method: "POST", body });
    return [upload.status, exported.status, photo.status];
  });
  expect(statuses).toEqual([403, 404, 403]);
});

let inviteLink = "";

test("a member generates an invitation link", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/me/invite"));
  await admin.getByRole("button", { name: "生成邀请链接" }).click();
  inviteLink = (await admin.getByTestId("invite-link").innerText()).trim();
  expect(inviteLink).toMatch(/^http:\/\/bay\.lianwang\.localhost:\d+\/join\/[\w-]+$/);
});

test("a newcomer joins by link: email code, a three-field form, done", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(inviteLink);
  await expect(page.getByText("平台管理员 邀请您加入。")).toBeVisible();
  await verifyEmail(page, NEWCOMER);

  // Three required fields. Everything else is optional and folded away.
  const card = page.getByTestId("profile-card");
  const optional = card.getByTestId("optional-fields");
  await expect(optional).not.toHaveAttribute("open", "");
  await expect(optional.locator("summary")).toContainText("更多信息（选填）");
  await card.getByLabel("姓名").fill("张三");
  await card.getByLabel("入学年份").fill("2008");
  await card.getByLabel("专业").fill("计算机科学");
  await optional.locator("summary").click();
  await optional.getByLabel("LinkedIn 或个人主页").fill("https://example.com/zhangsan");
  await card.getByRole("button", { name: "加入" }).click();

  // New members land in 打个招呼 with a greeting drafted from their profile.
  await expect(page).toHaveURL(/\/community\/s\/hello/);
  await expect(page.getByRole("status")).toHaveText("欢迎加入示例大学湾区校友会！跟大家打个招呼吧。");
  const composer = page.getByTestId("composer");
  await expect(composer.getByLabel("正文")).toHaveValue("大家好，我是张三（2008 · 计算机科学）。很高兴加入校友社区，请多关照！");
  await composer.getByLabel("正文").fill("大家好，我是2008级计算机科学的张三，刚搬到湾区，请多关照！");
  await composer.getByRole("button", { name: "发布" }).click();
  await expect(page.getByTestId("topic")).toContainText("刚搬到湾区");

  await page.goto(site("bay", "/me"));
  await expect(page.getByLabel("专业")).toHaveValue("计算机科学");
  // An optional WeChat ID, for members who want to be reachable that way.
  const more = page.getByTestId("optional-fields");
  await expect(more).not.toHaveAttribute("open", ""); // folded by default, even when partly filled
  await expect(more.locator("summary")).toContainText("已填写LinkedIn 或个人主页");
  await more.locator("summary").click();
  await more.getByLabel("微信号").fill("zhangsan_08");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("status")).toHaveText("档案已保存。");

  // Opening the same link again does not join twice.
  await page.goto(inviteLink);
  await expect(page.getByText("您已经是本校友会成员。")).toBeVisible();
  await ctx.close();
});

test("the admin sees the new member and who invited them", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin/members"));
  const row = admin.getByTestId("members").getByRole("row", { name: /张三/ });
  await expect(row).toContainText("2008 · 计算机科学");
  await expect(row).toContainText("平台管理员");
});

test("the same person joins a second chapter with one tap and keeps one profile", async ({ browser }) => {
  const medAdmin = await signedIn(browser, "med", MED_ADMIN);
  await medAdmin.goto(site("med", "/me/invite"));
  await medAdmin.getByRole("button", { name: "生成邀请链接" }).click();
  const medLink = (await medAdmin.getByTestId("invite-link").innerText()).trim();

  const ctx = await browser.newContext({ locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(medLink);
  await verifyEmail(page, NEWCOMER);
  await expect(page.getByText("您好，张三。")).toBeVisible();
  await page.getByRole("button", { name: "确认加入" }).click();
  await expect(page.getByRole("status")).toHaveText("欢迎加入示例大学医学院湾区校友会！跟大家打个招呼吧。");
  await page.goto(site("med", "/me"));
  await expect(page.getByRole("heading", { name: "我的校友会" }).locator("..")).toContainText("示例大学湾区校友会");
  await expect(page.getByRole("heading", { name: "我的校友会" }).locator("..")).toContainText("示例大学医学院湾区校友会");
  await ctx.close();
});

test("the member list searches within a chapter and across chapters", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/members?q=计算机"));
  const dir = admin.getByTestId("directory");
  await expect(dir.getByRole("link", { name: "张三" })).toBeVisible();
  await expect(dir).not.toContainText("医学院管理员");

  await admin.goto(site("bay", "/community/members?scope=all"));
  await expect(admin.getByTestId("directory")).toContainText("医学院管理员");
  // One named chapter, for someone moving or travelling there.
  await admin.getByLabel("范围").selectOption({ label: "示例大学医学院湾区校友会" });
  await admin.getByRole("button", { name: "搜索" }).click();
  await expect(admin.getByTestId("directory")).toContainText("医学院管理员");
  await expect(admin.getByTestId("directory")).not.toContainText("平台管理员");
  await admin.goto(site("bay", "/community/members?scope=all"));
  await expect(admin.getByTestId("directory").getByRole("listitem").filter({ hasText: "张三" })).toContainText("示例大学湾区校友会、示例大学医学院湾区校友会");
  // In one chapter's own list, only a person's other chapters are named.
  await admin.goto(site("bay", "/community/members"));
  const here = admin.getByTestId("directory").getByRole("listitem").filter({ hasText: "张三" });
  await expect(here).toContainText("也在示例大学医学院湾区校友会");
  await expect(here).not.toContainText("示例大学湾区校友会");
  await admin.goto(site("bay", "/community/members?scope=all"));

  await admin.getByTestId("directory").getByRole("link", { name: "张三" }).click();
  await expect(admin.getByRole("heading", { name: "张三" })).toBeVisible();
  // The only way to reach someone is the link they chose to add. There is no message button.
  await expect(admin.getByRole("link", { name: "LinkedIn 或个人主页" })).toHaveAttribute("href", "https://example.com/zhangsan");
  await expect(admin.getByTestId("field-wechat")).toHaveText("微信号：zhangsan_08");
  await expect(admin.getByText(NEWCOMER)).toHaveCount(0); // email addresses are never shown to other members
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test("a member posts in 论坛 with a photo from the feed, and it shows up for others", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community"));
  await admin.getByRole("button", { name: "发个帖子…" }).click();
  const composer = admin.getByTestId("composer");
  await expect(composer.getByLabel("发到")).toHaveValue("forum");
  // The default is stated plainly, and nobody has to decide anything to post.
  await expect(composer.getByTestId("audience-line")).toContainText("各地校友都能看到和回复");
  await composer.getByLabel("标题").fill("周末金门公园野餐，有人一起吗");
  await composer.getByLabel("正文").fill("周六中午在金门公园，带上家人朋友。\n\n**自带餐垫**，我带水果。");
  await composer.locator('input[type="file"]').setInputFiles({ name: "park.png", mimeType: "image/png", buffer: PNG });
  await expect(composer.getByText("照片（1/9）")).toBeVisible();
  await composer.getByRole("button", { name: "发布" }).click();
  await expect(admin.getByRole("status")).toHaveText("已发布。");

  const post = admin.getByTestId("topic").first();
  await expect(post).toContainText("周末金门公园野餐，有人一起吗");
  await expect(post).toContainText("发在 论坛");
  await expect(post.getByText("全部校友会")).toBeVisible();
  await expect(post.locator("strong")).toHaveText("自带餐垫");
  await expect(post.getByRole("img", { name: "帖子照片" })).toHaveJSProperty("naturalWidth", 1);
  await expect(admin.getByTestId("welcome-card")).toHaveCount(0);

  // The other chapter's community does not have it.
  const medAdmin = await signedIn(browser, "med", MED_ADMIN);
  await medAdmin.goto(site("med", "/community"));
  await expect(medAdmin.getByText("金门公园")).toHaveCount(0);
});

test("a large photo is stored with a small copy, which is what the grids load", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community"));
  // The 1-pixel picture posted above has no small copy, and its grid address still loads it.
  await expect(admin.getByTestId("topic").first().getByRole("img", { name: "帖子照片" })).toHaveAttribute("src", /\?small$/);
  const noisy = await admin.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 900;
    const pen = canvas.getContext("2d")!;
    const dots = pen.createImageData(1200, 900);
    for (let i = 0; i < dots.data.length; i++) dots.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
    pen.putImageData(dots, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await admin.getByRole("button", { name: "发个帖子…" }).click();
  const composer = admin.getByTestId("composer");
  await composer.locator('input[type="file"]').setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.from(noisy, "base64") });
  await expect(composer.getByText("照片（1/9）")).toBeVisible();
  const src = await composer.locator("img").getAttribute("src");
  const sizes = await admin.evaluate(async (at) => {
    const whole = await fetch(at!);
    const small = await fetch(`${at}?small`);
    const width = (await createImageBitmap(await small.clone().blob())).width;
    return { whole: (await whole.blob()).size, small: (await small.blob()).size, type: small.headers.get("content-type"), width };
  }, src);
  expect(sizes.type).toBe("image/jpeg");
  expect(sizes.width).toBe(640);
  expect(sizes.small * 2).toBeLessThan(sizes.whole);
});

test("照片 gathers the photos of every post; an admin can take one for the site's pages", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/photos"));
  await expect(admin.getByRole("heading", { name: "照片" })).toBeVisible();
  const wall = admin.getByTestId("photo-wall");
  await expect(wall.getByRole("button")).toHaveCount(1);

  // A tap shows the photo large, says what it belongs to, and leads to the post.
  await wall.getByRole("button", { name: "查看照片：周末金门公园野餐，有人一起吗" }).click();
  const caption = admin.getByTestId("photo-caption");
  await expect(caption).toContainText("周末金门公园野餐，有人一起吗");
  await expect(caption).toContainText("平台管理员");
  await expect(caption.getByRole("link", { name: "查看帖子" })).toHaveAttribute("href", /\/community\/t\/[0-9a-f-]{36}$/);

  // An admin adds it to the site's pictures, where its address can be copied for a page.
  await caption.getByRole("button", { name: "用到网站页面" }).click();
  await expect(admin.getByRole("status")).toHaveText("已加入图片库。到“管理 → 图片”可以复制它的地址。");
  await admin.goto(site("bay", "/admin/pictures"));
  const park = admin.getByTestId("pictures").getByRole("listitem").filter({ hasText: "park.png" });
  await expect(park).toBeVisible();

  // Taking it out of the library again leaves the post as it was.
  await park.getByRole("button", { name: "删除" }).click();
  await park.getByRole("button", { name: "确认删除" }).click();
  await expect(admin.getByRole("status")).toHaveText("已从图片库移出。它来自成员的帖子，帖子里仍然保留。");
  await admin.goto(site("bay", "/community/photos"));
  await expect(admin.getByTestId("photo-wall").getByRole("img")).toHaveJSProperty("naturalWidth", 1);

  // Another chapter's wall has only its own members' photos.
  const medAdmin = await signedIn(browser, "med", MED_ADMIN);
  await medAdmin.goto(site("med", "/community/photos"));
  await expect(medAdmin.getByText("还没有照片。")).toBeVisible();
});

test("another member replies; the author edits; an admin pins and can delete", async ({ browser }) => {
  const zhang = await signedIn(browser, "bay", NEWCOMER);
  await zhang.getByTestId("topic").filter({ hasText: "金门公园" }).getByRole("link", { name: "回复" }).click();
  await zhang.getByLabel("回复内容").fill("算我一个，我带饮料。");
  await zhang.getByRole("button", { name: "回复" }).click();
  await expect(zhang.getByTestId("replies")).toContainText("算我一个，我带饮料。");
  // 张三 cannot edit, pin or delete someone else's post.
  for (const name of ["编辑", "置顶", "删除"]) await expect(zhang.locator("article").getByRole("link", { name }).or(zhang.locator("article").getByRole("button", { name }))).toHaveCount(0);

  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community"));
  const post = admin.getByTestId("topic").filter({ hasText: "金门公园" });
  await expect(post.getByRole("link", { name: "1 条回复" })).toBeVisible();
  await post.getByRole("link", { name: "周末金门公园野餐，有人一起吗" }).click();
  await admin.getByRole("link", { name: "编辑" }).click();
  await admin.getByLabel("正文").fill("周六中午在金门公园，带上家人朋友。地点改到湖边。");
  await admin.getByRole("button", { name: "保存" }).click();
  await expect(admin.locator("article")).toContainText("地点改到湖边");
  await admin.getByRole("button", { name: "置顶" }).click();
  await expect(admin.locator("article").getByText("置顶", { exact: true })).toBeVisible();

  // An admin deletes another member's post; it disappears and the deletion is logged.
  await admin.goto(site("bay", "/community/s/hello"));
  await admin.getByTestId("topic").filter({ hasText: "刚搬到湾区" }).getByRole("link", { name: "回复" }).click();
  await admin.getByRole("button", { name: "删除" }).click();
  await admin.getByRole("button", { name: "确认删除" }).click();
  await expect(admin.getByRole("status")).toHaveText("帖子已删除。");
  await expect(admin.getByText("刚搬到湾区")).toHaveCount(0);
  await admin.goto(site("bay", "/admin"));
  await expect(admin.getByRole("cell", { name: "topic.deleted" })).toBeVisible();
});

test("a post can be labelled, found by filter and search, answered by email, and marked 已解决", async ({ browser }) => {
  const zhang = await signedIn(browser, "bay", NEWCOMER);
  await zhang.goto(site("bay", "/community/s/forum"));
  await zhang.getByRole("button", { name: "发个帖子…" }).click();
  const composer = zhang.getByTestId("composer");
  await composer.getByLabel("类型").selectOption("租房");
  await composer.getByLabel("标题").fill("求租 Sunnyvale 单间，二月入住");
  await composer.getByLabel("正文").fill("刚毕业入职，想找一个靠近 Caltrain 的单间。");
  await composer.getByRole("button", { name: "发布" }).click();
  await expect(zhang.getByTestId("topic").filter({ hasText: "求租 Sunnyvale" }).locator(".tag")).toHaveText("租房");

  // Filter by label, then search.
  const tools = zhang.getByTestId("forum-tools");
  await tools.getByRole("link", { name: "租房" }).click();
  await expect(zhang.getByTestId("topic")).toHaveCount(1);
  await tools.getByRole("link", { name: "求助" }).click();
  await expect(zhang.getByText("没有找到符合条件的帖子。")).toBeVisible();
  await tools.getByRole("link", { name: "全部" }).click();
  await tools.getByLabel("搜索帖子").fill("Caltrain");
  await tools.getByRole("button", { name: "搜索" }).click();
  await expect(zhang.getByTestId("topic")).toHaveCount(1);
  await expect(zhang.getByTestId("topic")).toContainText("求租 Sunnyvale 单间");

  // Someone replies. The author has looked at their inbox, so they get one email; a second reply sends no second
  // email until they look again. The replier gets none.
  const inbox = await zhang.context().newPage();
  await inbox.goto(site("bay", "/community/inbox"));
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/s/forum"));
  await admin.getByTestId("topic").filter({ hasText: "求租 Sunnyvale" }).getByRole("link", { name: "回复" }).click();
  const before = mark();
  await admin.getByLabel("回复内容").fill("我室友正好要搬走，私下联系。");
  await admin.getByRole("button", { name: "回复" }).click();
  await expect(admin.getByTestId("replies")).toContainText("我室友正好要搬走");
  const mail = lastMail(NEWCOMER, before);
  expect(mail?.subject).toBe("示例大学湾区校友会有 1 条内容等你查看");
  expect(mail?.text).toContain("平台管理员 回复了“求租 Sunnyvale 单间，二月入住”");
  expect(mail?.text).toMatch(/http:\/\/bay\.lianwang\.localhost:\d+\/community\/inbox/);
  expect(lastMail(ADMIN, before)).toBeUndefined();
  const again = mark();
  await admin.getByLabel("回复内容").fill("周末可以看房。");
  await admin.getByRole("button", { name: "回复" }).click();
  await expect(admin.getByTestId("replies")).toContainText("周末可以看房");
  expect(lastMail(NEWCOMER, again)).toBeUndefined();

  // Both are in the author's inbox, counted in the menu until they open it.
  await inbox.goto(site("bay", "/community"));
  await expect(inbox.getByRole("navigation", { name: "社区导航" }).getByRole("link", { name: "收件箱（2）" })).toBeVisible();
  await inbox.goto(site("bay", "/community/inbox"));
  const waiting = inbox.getByTestId("inbox").getByRole("listitem").filter({ hasText: "平台管理员 回复了“求租 Sunnyvale 单间，二月入住”" });
  await expect(waiting).toHaveCount(2);
  await waiting.first().getByRole("link").click();
  await expect(inbox.getByTestId("replies")).toContainText("周末可以看房");
  await expect(inbox.getByRole("navigation", { name: "社区导航" }).getByRole("link", { name: "收件箱", exact: true })).toBeVisible();
  await inbox.close();

  // The author marks it done.
  await zhang.getByTestId("topic").getByRole("link", { name: "求租 Sunnyvale 单间，二月入住" }).click();
  await zhang.getByRole("button", { name: "标为已解决" }).click();
  await expect(zhang.locator("article").getByText("已解决")).toBeVisible();
  await expect(zhang.getByRole("button", { name: "重新打开" })).toBeVisible();
});

test("an admin adds a space and sets how widely it is shared; 兴趣小组 comes ready", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/s/groups"));
  await expect(admin.getByText("每个帖子介绍一个小组")).toBeVisible();

  await admin.goto(site("bay", "/admin/settings"));
  const spaces = admin.getByTestId("spaces-admin");
  await spaces.getByLabel("新版块名称").fill("亲子");
  await spaces.getByLabel("可见范围", { exact: true }).selectOption("chapter");
  await spaces.getByRole("button", { name: "添加版块" }).click();
  await expect(admin.getByRole("status")).toHaveText("已添加版块“亲子”。");
  await admin.goto(site("bay", "/community"));
  await admin.getByRole("navigation", { name: "社区导航" }).getByRole("link", { name: "亲子" }).click();
  await expect(admin.getByTestId("space-default")).toHaveText("这里的帖子默认仅本会成员能看到和回复。");
  // In a chapter-only space the writer is offered no wider choice.
  await admin.getByRole("button", { name: "发个帖子…" }).click();
  await expect(admin.getByTestId("audience-line")).toContainText("仅本会成员能看到和回复");
  await expect(admin.getByTestId("audience-line").getByRole("button", { name: "更改" })).toHaveCount(0);
});

test("a members-only event stays off the public site; members say 我会去", async ({ browser, page }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/e/new"));
  const form = admin.getByTestId("event-form");
  await form.getByLabel("活动名称").fill("理事会年终聚餐");
  await form.getByLabel("时间", { exact: true }).fill("2027-01-16T18:30");
  await form.getByLabel("地点").fill("Cupertino");
  await form.getByLabel("谁能看到").selectOption("members");
  await form.getByLabel("详情（选填，支持 Markdown）").fill("地址和停车信息：**后门停车场**。");
  await form.getByRole("button", { name: "发布活动" }).click();
  await expect(admin.getByTestId("event")).toContainText("理事会年终聚餐");

  const zhang = await signedIn(browser, "bay", NEWCOMER);
  await zhang.goto(site("bay", "/community/s/events"));
  const card = zhang.getByTestId("event").filter({ hasText: "理事会年终聚餐" });
  await expect(card).toContainText("仅本会");
  // Whoever organises an event is going to it.
  await expect(card.getByTestId("going-count")).toHaveText("1 位校友会去");
  await card.getByRole("button", { name: "我会去" }).click();
  await expect(card.getByTestId("going-count")).toHaveText("2 位校友会去");
  await expect(card.getByRole("button", { name: "✓ 我会去" })).toHaveAttribute("aria-pressed", "true");

  await card.getByRole("link", { name: "理事会年终聚餐" }).click();
  await expect(zhang.getByTestId("going-list")).toContainText("张三");
  await expect(zhang.getByText("后门停车场")).toBeVisible();
  await zhang.getByLabel("回复内容").fill("可以拼车吗？");
  await zhang.getByRole("button", { name: "回复" }).click();
  await expect(zhang.getByTestId("replies")).toContainText("可以拼车吗？");

  // It also appears in the feed, and tapping again takes the name off.
  await zhang.goto(site("bay", "/community"));
  await zhang.getByTestId("event").filter({ hasText: "理事会年终聚餐" }).getByRole("button", { name: "✓ 我会去" }).click();
  await expect(zhang.getByTestId("event").filter({ hasText: "理事会年终聚餐" }).getByTestId("going-count")).toHaveText("1 位校友会去");

  // Not on the public site, and not reachable without being a member.
  await page.goto(site("bay"));
  await expect(page.getByText("理事会年终聚餐")).toHaveCount(0);
  await page.goto(zhang.url().replace("/community", "/community/s/events"));
  await expect(page.getByText("理事会年终聚餐")).toHaveCount(0);
});

test("an admin rewrites the welcome page", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/s/welcome"));
  await admin.getByRole("link", { name: "编辑" }).click();
  await admin.getByLabel("内容（支持 Markdown）").fill("欢迎回家。微信群二维码请联系理事。");
  await admin.getByRole("button", { name: "保存" }).click();
  await expect(admin.getByRole("status")).toHaveText("已保存。");
  await expect(admin.getByText("欢迎回家。微信群二维码请联系理事。")).toBeVisible();
  const zhang = await signedIn(browser, "bay", NEWCOMER);
  await zhang.goto(site("bay", "/community/s/welcome"));
  await expect(zhang.getByRole("link", { name: "编辑" })).toHaveCount(0);
});

test("every chapter site links to the network in its footer", async ({ page }) => {
  await page.goto(site("bay"));
  const line = page.getByTestId("network-line");
  await expect(line).toHaveText("各地校友会 · 全球校友社区");
  await expect(line.getByRole("link", { name: "各地校友会" })).toHaveAttribute("href", `http://global.lianwang.localhost:${PORT}/`);
  await expect(line.getByRole("link", { name: "全球校友社区" })).toHaveAttribute("href", `http://global.lianwang.localhost:${PORT}/community`);
  await page.goto(site("global"));
  await expect(page.getByTestId("network-line")).toHaveCount(0);
});

test("a post can be kept to the chapter: one tap, and a clear label", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/s/forum"));
  await expect(admin.getByTestId("space-default")).toHaveText("这里的帖子默认各地校友都能看到和回复。发帖时可以更改。");
  await admin.getByRole("button", { name: "发个帖子…" }).click();
  const composer = admin.getByTestId("composer");
  await composer.getByLabel("标题").fill("理事会内部：年度预算讨论");
  await composer.getByLabel("正文").fill("只给本会成员看的内容。");
  await composer.getByRole("button", { name: "更改" }).click();
  await expect(composer.getByTestId("audience-line")).toContainText("仅本会成员能看到和回复");
  await composer.getByRole("button", { name: "发布" }).click();
  await expect(admin.getByTestId("topic").filter({ hasText: "年度预算" }).getByText("仅本会")).toBeVisible();
});

test("a link shared in WeChat: says what it is, and opens the post after sign-in", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/s/forum"));
  const shared = new URL(await admin.getByTestId("topic").filter({ hasText: "金门公园" }).getByRole("link", { name: "周末金门公园野餐，有人一起吗" }).getAttribute("href") ?? "", site("bay")).pathname;
  const local = new URL(await admin.getByTestId("topic").filter({ hasText: "年度预算" }).getByRole("link", { name: "理事会内部：年度预算讨论" }).getAttribute("href") ?? "", site("bay")).pathname;

  const ctx = await browser.newContext({ locale: "zh-CN" });
  const page = await ctx.newPage();
  // A post kept to the chapter reveals nothing.
  await page.goto(site("bay", local));
  await expect(page).toHaveTitle("校友社区 - 示例大学湾区校友会");
  await expect(page.getByTestId("teaser")).toHaveCount(0);
  // A post shared with all chapters shows its title, and nothing more.
  await page.goto(site("bay", shared));
  await expect(page).toHaveTitle("周末金门公园野餐，有人一起吗 - 示例大学湾区校友会");
  await expect(page.getByTestId("teaser")).toContainText("周末金门公园野餐，有人一起吗");
  await expect(page.getByText("地点改到湖边")).toHaveCount(0);
  // Signing in from here lands on that post, not on the feed.
  await page.getByRole("main").getByRole("link", { name: "登录" }).click();
  await verifyEmail(page, NEWCOMER);
  await expect(page).toHaveURL(new RegExp(shared.replace(/\//g, "\\/") + "$"));
  await expect(page.locator("article").getByText("地点改到湖边")).toBeVisible();

  // And signing out really signs out.
  await page.goto(site("bay", "/me"));
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page).toHaveURL(site("bay"));
  await page.goto(site("bay", "/me"));
  await expect(page).toHaveURL(/\/signin/);
  await ctx.close();
});

test("any member can organise an event, change it and cancel it", async ({ browser }) => {
  const zhang = await signedIn(browser, "bay", NEWCOMER);
  await zhang.goto(site("bay", "/community"));
  await zhang.getByRole("link", { name: "发起活动" }).click();
  const form = zhang.getByTestId("event-form");
  await form.getByLabel("活动名称").fill("周六 Mission Peak 爬山");
  await form.getByLabel("时间", { exact: true }).fill("2027-02-06T08:00");
  await form.getByLabel("地点").fill("Mission Peak Regional Preserve");
  await form.getByLabel("一句话介绍").fill("早上八点停车场集合，来回约四小时。");
  // A member chooses between all chapters and this chapter. Only admins can make an event public.
  await expect(form.getByLabel("谁能看到").locator("option")).toHaveText(["全部校友会：各地校友都能看到和参加", "仅本会：只有本会成员能看到"]);
  await form.getByRole("button", { name: "发布活动" }).click();
  await expect(zhang.getByRole("status")).toContainText("活动已发布");

  const card = zhang.getByTestId("event");
  await expect(card).toContainText("发起人 张三");
  await expect(card.getByTestId("going-count")).toHaveText("1 位校友会去"); // the organiser is going
  await expect(card.getByRole("link", { name: "Mission Peak Regional Preserve" })).toHaveAttribute("href", /google\.com\/maps/);
  const ics = await zhang.evaluate(async () => {
    const res = await fetch(window.location.pathname + "/ics");
    return { type: res.headers.get("content-type"), body: await res.text() };
  });
  expect(ics.type).toContain("text/calendar");
  expect(ics.body).toContain("SUMMARY:周六 Mission Peak 爬山");
  expect(ics.body).toContain("DTSTART:20270206T160000Z");

  // Times are shown as local time at the event, with the zone named. The chapter's zone is the default.
  await expect(card).toContainText("2月6日周六 08:00 北美太平洋时间");

  await zhang.getByTestId("event-manage").getByRole("link", { name: "修改活动" }).click();
  const edit = zhang.getByTestId("event-form");
  await expect(edit.getByLabel("时间", { exact: true })).toHaveValue("2027-02-06T08:00");
  await expect(edit.getByLabel("时区（活动所在地）")).toHaveValue("America/Los_Angeles");
  await edit.getByLabel("地点").fill("Mission Peak 正门停车场");
  // The same wall-clock time on the east coast is three hours earlier in absolute terms.
  await edit.getByLabel("时区（活动所在地）").selectOption("America/New_York");
  await zhang.getByRole("button", { name: "保存" }).click();
  await expect(zhang.getByTestId("event")).toContainText("Mission Peak 正门停车场");
  await expect(zhang.getByTestId("event")).toContainText("2月6日周六 08:00 北美东部时间");
  expect(await zhang.evaluate(async () => (await (await fetch(window.location.pathname + "/ics")).text()))).toContain("DTSTART:20270206T130000Z");

  // It is in 活动 and the feed for everyone in the chapter, and in the global community.
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community"));
  await expect(admin.getByTestId("event").filter({ hasText: "Mission Peak" })).toContainText("全部校友会");
  const medGlobal = await signedIn(browser, "global", MED_ADMIN);
  await medGlobal.goto(site("global", "/community/s/events"));
  await expect(medGlobal.getByTestId("event").filter({ hasText: "Mission Peak" })).toContainText("示例大学湾区校友会");

  // An admin puts it on the public site. The organiser changing a detail afterwards leaves it there.
  await admin.goto(site("bay", new URL(zhang.url()).pathname));
  await admin.getByTestId("event-manage").getByRole("link", { name: "修改活动" }).click();
  await admin.getByTestId("event-form").getByLabel("谁能看到").selectOption("public");
  await admin.getByRole("button", { name: "保存" }).click();
  await expect(admin.getByTestId("event").getByText("公开")).toBeVisible();
  await zhang.reload();
  await zhang.getByTestId("event-manage").getByRole("link", { name: "修改活动" }).click();
  await expect(zhang.getByTestId("event-form").getByLabel("谁能看到")).toHaveValue("public");
  await zhang.getByTestId("event-form").getByLabel("地点").fill("Mission Peak 停车场");
  await zhang.getByRole("button", { name: "保存" }).click();
  await expect(zhang.getByTestId("event")).toContainText("Mission Peak 停车场");
  await expect(zhang.getByTestId("event").getByText("公开")).toBeVisible();

  await zhang.getByTestId("event-manage").getByRole("button", { name: "取消活动" }).click();
  await zhang.getByTestId("event-manage").getByRole("button", { name: "确认取消活动" }).click();
  await expect(zhang.getByRole("status")).toHaveText("活动已取消。");
  await expect(zhang.getByText("Mission Peak")).toHaveCount(0);
});

test("a member pastes their assistant's reply and the event form fills itself in", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/e/new"));
  const helper = admin.getByTestId("event-fill");
  await helper.getByText("让你的 AI 助手帮忙填表（选用）").click();
  await admin.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await helper.getByRole("button", { name: "复制给 AI 的说明" }).click();
  const prompt = await admin.evaluate(() => navigator.clipboard.readText());
  for (const part of ["示例大学湾区校友会", "JSON", "America/Los_Angeles", "不要猜"]) expect(prompt).toContain(part);

  // A reply with nothing usable says so and changes nothing.
  await helper.getByLabel("AI 的回复").fill("抱歉，我需要知道具体的日期。");
  await helper.getByRole("button", { name: "填入下面的表单" }).click();
  await expect(helper.getByRole("alert")).toContainText("没有在回复里找到可用的内容");

  await helper.getByLabel("AI 的回复").fill('整理好了：\n```json\n{"title": "读书会：三月共读", "start": "2027-03-14T14:00", "timezone": "America/New_York", "location": "线上", "summary": "一起读完第一章。", "details": "- 提前读完第一章\\n- 会议链接在群里", "signup_url": ""}\n```');
  await helper.getByRole("button", { name: "填入下面的表单" }).click();
  await expect(helper.getByRole("status")).toHaveText("已填入。请检查后再发布。");
  const form = admin.getByTestId("event-form");
  await expect(form.getByLabel("活动名称")).toHaveValue("读书会：三月共读");
  await expect(form.getByLabel("时间", { exact: true })).toHaveValue("2027-03-14T14:00");
  await expect(form.getByLabel("时区（活动所在地）")).toHaveValue("America/New_York");
  await expect(form.getByLabel("详情（选填，支持 Markdown）")).toHaveValue("- 提前读完第一章\n- 会议链接在群里");

  // The member still decides: they look it over and publish as usual.
  await form.getByRole("button", { name: "发布活动" }).click();
  await expect(admin.getByTestId("event")).toContainText("读书会：三月共读");
});

test("a public event has a page anyone can open, and shows on the chapter home page", async ({ browser, page }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/e/new"));
  const form = admin.getByTestId("event-form");
  await form.getByLabel("活动名称").fill("2027 新春联欢");
  await form.getByLabel("时间", { exact: true }).fill("2027-01-30T17:00");
  await form.getByLabel("地点").fill("Santa Clara");
  await form.getByLabel("报名链接（选填）").fill("https://lu.ma/bay-2027");
  await form.getByLabel("谁能看到").selectOption("public");
  await form.getByRole("button", { name: "发布活动" }).click();
  await expect(admin.getByTestId("event").getByText("公开")).toBeVisible();

  // A visitor finds it on the home page, which had no event list of its own.
  await page.goto(site("bay"));
  await expect(body(page).getByRole("heading", { name: "近期活动" })).toBeVisible();
  await body(page).getByRole("link", { name: "2027 新春联欢" }).click();
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]{36}$/);
  await expect(page).toHaveTitle("2027 新春联欢 - 示例大学湾区校友会");
  const event = page.getByTestId("public-event");
  await expect(event.getByRole("link", { name: "报名" })).toHaveAttribute("href", "https://lu.ma/bay-2027");
  await expect(event).toContainText("发起人 平台管理员");
  await expect(event.getByRole("link", { name: "登录" })).toHaveAttribute("href", /next=%2Fcommunity%2Fe%2F/);
  expect(await page.evaluate(async () => (await fetch(window.location.pathname + "/ics")).status)).toBe(200);

  // Events that are not public have no public page.
  await admin.goto(site("bay", "/community/s/events"));
  const membersOnly = await admin.getByTestId("event").filter({ hasText: "理事会年终聚餐" }).getByRole("link", { name: "理事会年终聚餐" }).getAttribute("href");
  const res = await page.goto(site("bay", membersOnly!.replace("/community/e/", "/events/")));
  expect(res?.status()).toBe(404);
});

test("the global community gathers what chapters shared, and only that", async ({ browser, page }) => {
  // A visitor gets the introduction.
  await page.goto(site("global"));
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "全球校友社区" }).click();
  await expect(page.getByRole("heading", { name: "全球校友社区" })).toBeVisible();
  await expect(page.getByTestId("how-to-join")).toContainText("发邮件给当地校友会的管理邮箱");
  await expect(page.getByTestId("topic")).toHaveCount(0);

  // A member of 医学院 sees 湾区's shared post, labelled with its chapter, and not the local one.
  const medAdmin = await signedIn(browser, "global", MED_ADMIN);
  await medAdmin.goto(site("global", "/community"));
  await expect(medAdmin.getByRole("heading", { name: "全球校友社区" })).toBeVisible();
  const header = medAdmin.getByRole("navigation", { name: "主导航" });
  await expect(header.locator('[aria-current="page"]')).toHaveText(["全球校友社区"]);
  await medAdmin.goto(site("global"));
  await expect(header.locator('[aria-current="page"]')).toHaveText(["各地校友会"]);
  await medAdmin.goto(site("global", "/directory"));
  await expect(header.locator('[aria-current="page"]')).toHaveText(["全球校友社区"]);
  await medAdmin.goto(site("global", "/community"));
  const shared = medAdmin.getByTestId("topic").filter({ hasText: "金门公园" });
  await expect(shared).toContainText("示例大学湾区校友会 · 论坛");
  // Its photo was uploaded in 湾区 and still loads here, on another site.
  await expect(shared.getByRole("img", { name: "帖子照片" })).toHaveJSProperty("naturalWidth", 1);
  await expect(medAdmin.getByText("年度预算")).toHaveCount(0);
  await expect(medAdmin.getByTestId("where-to-post").getByRole("link", { name: "去示例大学医学院湾区校友会" })).toHaveAttribute("href", `http://med.lianwang.localhost:${PORT}/community`);

  // Public events from every chapter are listed; a members-only one is not.
  await medAdmin.goto(site("global", "/community/s/events"));
  await expect(medAdmin.getByTestId("event").filter({ hasText: "医学院校友春季聚会" })).toContainText("示例大学医学院湾区校友会");
  await expect(medAdmin.getByText("理事会年终聚餐")).toHaveCount(0);

  // Filtering by chapter.
  await medAdmin.goto(site("global", "/community?chapter=med"));
  await expect(medAdmin.getByText("金门公园")).toHaveCount(0);

  // A chapter's own feed never shows another chapter's posts.
  const medHome = await signedIn(browser, "med", MED_ADMIN);
  await medHome.goto(site("med", "/community"));
  await expect(medHome.getByText("金门公园")).toHaveCount(0);
});

test("whoever can see a shared post can reply to it, from any chapter", async ({ browser }) => {
  const medAdmin = await signedIn(browser, "global", MED_ADMIN);
  await medAdmin.goto(site("global", "/community"));
  await medAdmin.getByTestId("topic").filter({ hasText: "金门公园" }).getByRole("link", { name: /回复/ }).click();
  await medAdmin.getByLabel("回复内容").fill("医学院的校友也来凑个热闹。");
  await medAdmin.getByRole("button", { name: "回复" }).click();
  await expect(medAdmin.getByTestId("replies")).toContainText("医学院的校友也来凑个热闹。");

  // The home chapter sees the reply on its own page.
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/s/forum"));
  await admin.getByTestId("topic").filter({ hasText: "金门公园" }).getByRole("link", { name: /条回复/ }).click();
  await expect(admin.getByTestId("replies")).toContainText("医学院的校友也来凑个热闹。");

  // 我会去 on another chapter's public event.
  const adminGlobal = await signedIn(browser, "global", ADMIN);
  await adminGlobal.goto(site("global", "/community/s/events"));
  const event = adminGlobal.getByTestId("event").filter({ hasText: "医学院校友春季聚会" });
  await event.getByRole("button", { name: "我会去" }).click();
  await expect(event.getByTestId("going-count")).toHaveText("1 位校友会去");
});

test("a member forwards another chapter's post and event into their own chapter", async ({ browser }) => {
  // 医学院's admin forwards 湾区's shared post into 医学院's 论坛.
  const medAdmin = await signedIn(browser, "global", MED_ADMIN);
  await medAdmin.goto(site("global", "/community"));
  await medAdmin.getByTestId("topic").filter({ hasText: "金门公园" }).getByRole("link", { name: "周末金门公园野餐，有人一起吗" }).click();
  const box = medAdmin.getByTestId("forward-box");
  await box.getByLabel("转发附言").fill("湾区校友会的野餐，离我们很近，一起去吧。");
  await box.getByRole("button", { name: "转发到示例大学医学院湾区校友会" }).click();
  await expect(medAdmin.getByRole("status")).toHaveText("已转发到本会的论坛，本会成员都能看到。");
  // A member of the chapter it came from is not offered a forward.
  const adminGlobal = await signedIn(browser, "global", ADMIN);
  await adminGlobal.goto(medAdmin.url().split("?")[0]);
  await expect(adminGlobal.getByTestId("forward-box")).toHaveCount(0);

  // It shows in 医学院's feed as a local post with a preview of the original.
  const medHome = await signedIn(browser, "med", MED_ADMIN);
  await medHome.goto(site("med", "/community"));
  const forward = medHome.getByTestId("topic").filter({ hasText: "离我们很近" });
  await expect(forward).toContainText("转发到 论坛");
  await expect(forward.getByText("仅本会")).toBeVisible();
  const embed = forward.getByTestId("forwarded");
  await expect(embed).toContainText("转发自 示例大学湾区校友会 · 平台管理员");
  await expect(embed).toContainText("周末金门公园野餐，有人一起吗");
  await expect(embed).toHaveAttribute("href", /^http:\/\/global\.lianwang\.localhost:\d+\/community\/t\//);

  // The forward is local: the global feed still has the original once, and no copy.
  await medAdmin.goto(site("global", "/community"));
  await expect(medAdmin.getByTestId("topic").filter({ hasText: "金门公园" })).toHaveCount(1);
  await expect(medAdmin.getByText("离我们很近")).toHaveCount(0);

  // An event: 湾区's admin forwards 医学院's public event into 湾区.
  await adminGlobal.goto(site("global", "/community/s/events"));
  await adminGlobal.getByTestId("event").filter({ hasText: "医学院校友春季聚会" }).getByRole("link", { name: "医学院校友春季聚会" }).click();
  await adminGlobal.getByTestId("forward-box").getByRole("button", { name: "转发到示例大学湾区校友会" }).click();
  await expect(adminGlobal.getByRole("status")).toContainText("已转发");
  const ncHome = await signedIn(browser, "bay", ADMIN);
  await ncHome.goto(site("bay", "/community"));
  const eventEmbed = ncHome.getByTestId("forwarded").filter({ hasText: "医学院校友春季聚会" });
  await expect(eventEmbed).toContainText("转发自 示例大学医学院湾区校友会");
  await expect(eventEmbed).toContainText("Palo Alto");
});

test("the author narrows a shared post and it leaves the global community at once", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/community/s/forum"));
  await admin.getByTestId("topic").filter({ hasText: "金门公园" }).getByRole("link", { name: "周末金门公园野餐，有人一起吗" }).click();
  await expect(admin.getByTestId("audience")).toContainText("各地校友都能看到和回复");
  await admin.getByRole("button", { name: "改为仅本会" }).click();
  await expect(admin.getByRole("status")).toHaveText("现在仅本会成员能看到和回复。");

  const medAdmin = await signedIn(browser, "global", MED_ADMIN);
  await medAdmin.goto(site("global", "/community"));
  await expect(medAdmin.getByText("金门公园")).toHaveCount(0);

  // And back again, since the space allows it.
  await admin.getByRole("button", { name: "改为全部校友会" }).click();
  await expect(admin.getByRole("status")).toHaveText("现在各地校友都能看到和回复。");
  await medAdmin.reload();
  await expect(medAdmin.getByTestId("topic").filter({ hasText: "金门公园" })).toBeVisible();
});

test("a platform admin posts an announcement, shown at the top of every chapter's feed", async ({ browser }) => {
  const medAdmin = await signedIn(browser, "global", MED_ADMIN);
  await medAdmin.goto(site("global", "/community/s/announcements"));
  await expect(medAdmin.getByTestId("announce-form")).toHaveCount(0); // chapter admins cannot announce

  const admin = await signedIn(browser, "global", ADMIN);
  await admin.goto(site("global", "/community/s/announcements"));
  await admin.getByTestId("announce-form").getByLabel("标题").fill("平台将于周日凌晨维护");
  await admin.getByTestId("announce-form").getByLabel("正文").fill("维护期间网站约有十分钟无法访问。");
  await admin.getByRole("button", { name: "发布公告" }).click();
  await expect(admin.getByRole("status")).toContainText("公告已发布");

  for (const [name, email] of [["med", MED_ADMIN], ["bay", ADMIN]] as const) {
    const member = await signedIn(browser, name, email);
    await member.goto(site(name, "/community"));
    const card = member.getByTestId("announcement");
    await expect(card).toContainText("平台将于周日凌晨维护");
    await expect(card).toContainText("全球公告");
  }
});

test("a platform admin can take a post out of the global community without deleting it", async ({ browser }) => {
  const admin = await signedIn(browser, "global", ADMIN);
  await admin.goto(site("global", "/community"));
  await admin.getByTestId("topic").filter({ hasText: "金门公园" }).getByRole("link", { name: "周末金门公园野餐，有人一起吗" }).click();
  await admin.getByRole("button", { name: "移出全球社区" }).click();
  await expect(admin.getByRole("status")).toContainText("已从全球校友社区移出");
  await expect(admin.getByText("金门公园")).toHaveCount(0);

  const home = await signedIn(browser, "bay", ADMIN);
  await home.goto(site("bay", "/community/s/forum"));
  await expect(home.getByTestId("topic").filter({ hasText: "金门公园" }).getByText("仅本会")).toBeVisible();
  await home.goto(site("bay", "/admin"));
  await expect(home.getByRole("cell", { name: "topic.narrowed" })).toBeVisible();

  // The forward in 医学院 stays, and says the original is no longer available.
  const medHome = await signedIn(browser, "med", MED_ADMIN);
  await medHome.goto(site("med", "/community"));
  await expect(medHome.getByTestId("topic").filter({ hasText: "离我们很近" }).getByTestId("forwarded")).toHaveText("原内容已删除，或不再对各地校友开放。");
});

test("a batch invitation sends one single-use, email-bound link per person", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  const since = mark();
  await admin.goto(site("bay", "/admin/members"));
  await admin.getByLabel("邀请名单").fill("李四 lisi@example.org\n王五 <wangwu@example.org>\n张三 zhangsan@example.org");
  await admin.getByRole("button", { name: "预览名单" }).click();
  await expect(admin.getByTestId("invite-preview").getByRole("row")).toHaveCount(4);
  await admin.getByRole("button", { name: "发送 3 封邀请" }).click();
  await expect(admin.getByRole("status")).toHaveText("已发出 2 封邀请，跳过 1 位已是成员的校友。");

  const mail = lastMail("lisi@example.org", since);
  const link = mail?.text.match(/http:\/\/bay\.lianwang\.localhost:\d+\/join\/[\w-]+/)?.[0] ?? "";
  expect(link).not.toBe("");

  // Someone else cannot use 李四's link.
  const other = await browser.newContext({ locale: "zh-CN" });
  const otherPage = await other.newPage();
  await otherPage.goto(link);
  await verifyEmail(otherPage, "intruder@example.org");
  await expect(otherPage.getByText("此邀请仅限 lisi@example.org 使用。")).toBeVisible();
  await expect(otherPage.getByTestId("profile-card")).toHaveCount(0);
  await other.close();
});

test("the platform admin creates a chapter, which is live at its own address", async ({ browser, page }) => {
  const admin = await signedIn(browser, "global", ADMIN);
  const since = mark();
  await admin.goto(site("global", "/platform"));
  await expect(admin.getByTestId("chapters").getByRole("row")).toHaveCount(4);
  await admin.getByLabel("名称").fill("示例大学纽约校友会");
  await admin.getByLabel("英文短名（用作子域名）").fill("nyc");
  await admin.getByLabel("首位管理员的邮箱").fill("nyc-owner@example.org");
  await admin.getByRole("button", { name: "创建" }).click();
  await expect(admin.getByRole("status")).toContainText("已创建 示例大学纽约校友会（nyc.lianwang.localhost）");

  await page.goto(site("nyc"));
  await expect(page).toHaveTitle("示例大学纽约校友会");

  // The emailed invitation makes them the new chapter's first admin.
  const link = lastMail("nyc-owner@example.org", since)?.text.match(/http:\/\/nyc\.lianwang\.localhost:\d+\/join\/[\w-]+/)?.[0] ?? "";
  expect(link).not.toBe("");
  await page.goto(link);
  await verifyEmail(page, "nyc-owner@example.org");
  const card = page.getByTestId("profile-card");
  await card.getByLabel("姓名").fill("纽约负责人");
  await card.getByLabel("入学年份").fill("2001");
  await card.getByLabel("专业").fill("金融");
  await card.getByRole("button", { name: "加入" }).click();
  await expect(page.getByRole("status")).toHaveText("欢迎加入示例大学纽约校友会！跟大家打个招呼吧。");
  await expect(page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "管理" })).toBeVisible();

  // A chapter admin is not a platform admin.
  expect((await page.goto(site("nyc", "/platform")))?.status()).toBe(404);
});

test("a chapter admin can export the chapter's data", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin"));
  const data = await admin.evaluate(async () => (await fetch("/admin/export")).json());
  expect(data.chapter.slug).toBe("bay");
  expect(data.pages).toHaveLength(4);
  expect(data.members.map((m: { name: string }) => m.name)).toEqual(expect.arrayContaining(["平台管理员", "张三"]));
  // The community is in it too, and news written with the editor keeps its body.
  expect(data.spaces.map((s: { slug: string }) => s.slug)).toEqual(expect.arrayContaining(["forum", "hello", "groups", "events"]));
  expect(data.community_posts.length).toBeGreaterThan(0);
  expect(data.community_posts[0]).toEqual(expect.objectContaining({ space: expect.any(String), author: expect.any(String), audience: expect.any(String) }));
  expect(data.replies.length).toBeGreaterThan(0);
  expect(data.events[0]).toEqual(expect.objectContaining({ timezone: expect.any(String), visibility: expect.any(String), going: expect.any(Array) }));
  expect(data.news.some((n: { html: string }) => n.html.length > 0)).toBe(true);
  expect(data.pictures.every((p: { path: string }) => p.path.startsWith("/files/"))).toBe(true);
  expect(JSON.stringify([data.community_posts, data.replies, data.events])).not.toContain("@example.org");
});

test("a removed member is locked out of the community at once", async ({ browser }) => {
  const zhang = await signedIn(browser, "bay", NEWCOMER);
  await zhang.goto(site("bay", "/community"));
  await expect(zhang.getByRole("heading", { name: "动态" })).toBeVisible();

  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin/members"));
  await admin.getByTestId("members").getByRole("row", { name: /张三/ }).getByRole("button", { name: "移出" }).click();
  await admin.getByTestId("members").getByRole("row", { name: /张三/ }).getByRole("button", { name: "确认移出" }).click();
  await expect(admin.getByRole("status")).toHaveText("已移出该成员。");

  await zhang.goto(site("bay", "/community"));
  await expect(zhang.getByRole("status")).toContainText("您还不是示例大学湾区校友会的成员");
  await expect(zhang.getByRole("navigation", { name: "社区导航" })).toHaveCount(0);
  await zhang.goto(site("bay", "/community/s/forum"));
  await expect(zhang.getByTestId("topic")).toHaveCount(0);
});

test("a platform admin can open any chapter's community and admin, and what they change is logged as platform", async ({ browser }) => {
  // ADMIN is the platform admin and is not a member of 示例大学医学院湾区校友会.
  const admin = await signedIn(browser, "med", ADMIN);
  await expect(admin.getByRole("heading", { name: "动态" })).toBeVisible();
  await expect(admin.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "管理", exact: true })).toBeVisible();

  await admin.goto(site("med", "/admin/posts"));
  await admin.getByLabel("标题").fill("平台管理员测试新闻");
  await admin.getByRole("button", { name: "发布", exact: true }).click();
  await expect(admin.getByRole("status")).toHaveText("新闻已发布。可以在下面补充摘要和正文。");

  await admin.goto(site("med", "/admin"));
  const row = admin.getByRole("row").filter({ hasText: "post.created" }).filter({ hasText: "平台管理员测试新闻" });
  await expect(row).toContainText("平台管理员（平台）");
});

test("an admin makes one invitation link for a whole WeChat group", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin/members"));
  await admin.getByLabel("用在哪个群").fill("湾区校友一群");
  await admin.getByLabel("人数上限").fill("500");
  await admin.getByRole("button", { name: "生成链接" }).click();
  const link = (await admin.getByTestId("group-link").innerText()).trim();
  expect(link).toMatch(/^http:\/\/bay\.lianwang\.localhost:\d+\/join\/[\w-]+$/);
  await expect(admin.getByRole("row").filter({ hasText: "湾区校友一群" })).toContainText("0 / 500");

  const ctx = await browser.newContext({ locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(link);
  await expect(page.getByText("平台管理员 邀请您加入。")).toBeVisible();
  await ctx.close();
});

test("an alumnus of another chapter applies to join, and the chapter's admin approves", async ({ browser }) => {
  const medAdminOnBay = await signedIn(browser, "bay", MED_ADMIN);
  await medAdminOnBay.goto(site("bay", "/community"));
  await expect(medAdminOnBay.getByRole("status")).toContainText("您已经是其他校友会的校友，可以申请加入示例大学湾区校友会");
  await expect(medAdminOnBay.getByTestId("intro-events")).toContainText("2027 新春联欢");
  const mark0 = mark();
  await medAdminOnBay.getByRole("button", { name: "申请加入示例大学湾区校友会" }).click();
  // Still outside until approved.
  await expect(medAdminOnBay.getByRole("status")).toContainText("申请已提交，正在等待本会管理员批准");
  await expect(medAdminOnBay.getByRole("navigation", { name: "社区导航" })).toHaveCount(0);
  await expect(medAdminOnBay.getByRole("button", { name: /申请加入/ })).toHaveCount(0);
  expect(lastMail("bay@example.org", mark0)?.subject).toBe("医学院管理员 申请加入示例大学湾区校友会");

  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin"));
  await admin.getByTestId("pending-notice").click();
  const request = admin.getByTestId("join-requests").getByRole("row", { name: /医学院管理员/ });
  await expect(request).toContainText("示例大学医学院湾区校友会");
  const mark1 = mark();
  await request.getByRole("button", { name: "批准" }).click();
  await expect(admin.getByRole("status")).toHaveText("已批准，对方会收到邮件通知。");
  await expect(admin.getByTestId("members").getByRole("row", { name: /医学院管理员/ })).toContainText("申请加入，管理员批准");
  expect(lastMail(MED_ADMIN, mark1)?.subject).toBe("您已加入示例大学湾区校友会");

  await medAdminOnBay.goto(site("bay", "/community"));
  await expect(medAdminOnBay.getByRole("navigation", { name: "社区导航" })).toBeVisible();
});

test("a chapter switches its site to English; other chapters stay as they were", async ({ browser }) => {
  const medAdmin = await signedIn(browser, "med", MED_ADMIN);
  await medAdmin.goto(site("med", "/admin/settings"));
  await medAdmin.getByLabel("界面语言").selectOption("en");
  await medAdmin.getByTestId("save-settings").click();
  await expect(medAdmin.getByRole("status")).toHaveText("Settings saved.");
  await expect(medAdmin.locator("html")).toHaveAttribute("lang", "en-US");
  const nav = medAdmin.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Community", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Admin", exact: true })).toBeVisible();

  // The community: headings, the spaces a chapter starts with, and times.
  await medAdmin.goto(site("med", "/community"));
  await expect(medAdmin.getByRole("heading", { name: "Feed" })).toBeVisible();
  const side = medAdmin.getByRole("navigation", { name: "Community navigation" });
  // Space names are content an admin can edit, so they stay as written.
  await expect(side.getByRole("link", { name: "打个招呼" })).toBeVisible();
  await expect(side.getByRole("link", { name: "My profile" })).toBeVisible();
  await expect(side.getByRole("link", { name: "Invite alumni" })).toBeVisible();
  await medAdmin.goto(site("med", "/community/s/events"));
  await expect(medAdmin.getByText("Pacific Time").first()).toBeVisible();
  await expect(medAdmin.getByText(/[一-鿿]+时间/)).toHaveCount(0);

  // A visitor: the sign-in page and its email are in English too.
  const ctx = await browser.newContext({ locale: "en-US" });
  const visitor = await ctx.newPage();
  await visitor.goto(site("med", "/signin"));
  const before = mark();
  await visitor.getByLabel("Email").fill(MED_ADMIN);
  await visitor.getByRole("button", { name: "Send code" }).click();
  await expect(visitor.getByLabel("Code")).toBeVisible();
  await expect.poll(() => lastMail(MED_ADMIN, before)?.subject ?? "").toMatch(/sign-in code: \d{6}$/);
  expect(lastMail(MED_ADMIN, before)?.text).toContain("It is valid for");
  // Another chapter is untouched.
  await visitor.goto(site("bay", "/"));
  await expect(visitor.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "校友社区" })).toBeVisible();
  await ctx.close();

  // And back again.
  await medAdmin.goto(site("med", "/admin/settings"));
  await medAdmin.getByLabel("Interface language").selectOption("zh");
  await medAdmin.getByTestId("save-settings").click();
  await expect(medAdmin.getByRole("status")).toHaveText("设置已保存。");
  await medAdmin.goto(site("med", "/community"));
  await expect(medAdmin.getByRole("navigation", { name: "社区导航" }).getByRole("link", { name: "打个招呼" })).toBeVisible();
});

test("the platform admin renames members, chapters and the community, and chooses what the profile asks for", async ({ browser }) => {
  const admin = await signedIn(browser, "global", ADMIN);
  const save = async (member: string, chapter: string, community: string, major: string) => {
    await admin.goto(site("global", "/platform"));
    const form = admin.getByTestId("platform-settings");
    await form.locator("#zh_member").fill(member);
    await form.locator("#zh_chapter").fill(chapter);
    await form.locator("#zh_community").fill(community);
    await form.locator('[name="pf_ask_1"]').selectOption(major); // the second field is the major
    await form.getByRole("button").click();
    await expect(admin.getByRole("status")).toHaveText("平台设置已保存。");
  };
  await save("会员", "分会", "会员社区", "optional");

  const member = await signedIn(browser, "bay", ADMIN);
  await member.goto(site("bay", "/"));
  await expect(member.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "会员社区" })).toBeVisible();
  await expect(member.getByRole("contentinfo").getByRole("link", { name: "各地分会" })).toBeVisible();
  // A chapter's own name is content, never reworded.
  await expect(member.getByRole("banner")).toContainText("示例大学湾区校友会");
  await member.goto(site("bay", "/me"));
  await expect(member.getByLabel("姓名")).toBeVisible();
  await expect(member.locator("#field_year")).toBeVisible();
  // No longer required, so it moves in with the optional fields.
  await expect(member.getByTestId("optional-fields").locator("#field_major")).toHaveCount(1);

  await save("校友", "校友会", "校友社区", "required");
  await member.goto(site("bay", "/me"));
  await expect(member.locator("#field_major")).toBeVisible();
  await expect(member.getByTestId("optional-fields").locator("#field_major")).toHaveCount(0);
  await expect(member.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "校友社区" })).toBeVisible();
});

test("a member chooses which chapters they see in the global community; all are shown until they do", async ({ browser }) => {
  const member = await signedIn(browser, "global", MED_ADMIN);
  await member.goto(site("global", "/community"));
  const fromBay = member.getByTestId("topic").filter({ hasText: "示例大学湾区校友会 ·" });
  const chips = member.getByRole("navigation", { name: "按校友会筛选" });
  const follow = member.getByTestId("follow");
  await expect(follow).toContainText("正在显示全部校友会的内容");
  await expect(fromBay.first()).toBeVisible();

  await follow.locator("summary").click();
  await follow.getByLabel("示例大学湾区校友会", { exact: true }).uncheck();
  await follow.getByRole("button", { name: "保存" }).click();
  await expect(member.getByRole("status")).toHaveText("已保存，现在只显示您选择的校友会。");
  await expect(fromBay).toHaveCount(0);
  await expect(follow).toContainText(/正在显示 \d+ \/ \d+ 个校友会的内容/);
  await expect(chips.getByRole("link", { name: "我关注的校友会" })).toBeVisible();
  await expect(chips.getByRole("link", { name: "示例大学湾区校友会", exact: true })).toHaveCount(0);
  // The choice holds in the spaces too, and a post opened by its link still opens.
  await member.goto(site("global", "/community/s/forum"));
  await expect(fromBay).toHaveCount(0);

  // Nothing at all is not a choice.
  await member.goto(site("global", "/community"));
  await follow.locator("summary").click();
  for (const box of await follow.getByRole("checkbox").all()) await box.uncheck();
  await follow.getByRole("button", { name: "保存" }).click();
  await expect(member.locator(".notice-err")).toHaveText("请至少选择一个校友会。");

  await follow.locator("summary").click();
  for (const box of await follow.getByRole("checkbox").all()) await box.check();
  await follow.getByRole("button", { name: "保存" }).click();
  await expect(member.getByRole("status")).toHaveText("已保存，现在显示全部校友会。");
  await expect(fromBay.first()).toBeVisible();
});

test("nobody owns a chapter: an admin makes another member an admin, who can then take over", async ({ browser }) => {
  const first = await signedIn(browser, "med", MED_ADMIN);
  await first.goto(site("med", "/admin/members"));
  const members = first.getByTestId("members");
  // A row is found by the member's own name; other rows can name the same person as inviter.
  const rowOf = (table: typeof members, name: string) => table.getByRole("row").filter({ has: table.page().getByRole("link", { name, exact: true }) });
  // Nobody changes their own role, so a chapter always keeps an admin.
  await expect(rowOf(members, "医学院管理员").getByRole("button")).toHaveCount(0);
  await rowOf(members, "张三").getByRole("button", { name: "设为管理员" }).click();
  await expect(first.getByRole("status")).toHaveText("角色已更新。");

  const second = await signedIn(browser, "med", NEWCOMER);
  await second.goto(site("med", "/admin/members"));
  await rowOf(second.getByTestId("members"), "医学院管理员").getByRole("button", { name: "取消管理员" }).click();
  await expect(second.getByRole("status")).toHaveText("角色已更新。");

  // The first admin is now an ordinary member: still in the community, no longer in the admin screens.
  await first.goto(site("med", "/community"));
  await expect(first.getByRole("navigation", { name: "社区导航" })).toBeVisible();
  await expect(first.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "管理", exact: true })).toHaveCount(0);
});

test("an interest group gathers the forum posts that name it", async ({ browser }) => {
  const member = await signedIn(browser, "bay", ADMIN);
  // A group starts as a post in 兴趣小组.
  await member.goto(site("bay", "/community/s/groups"));
  await member.getByRole("button", { name: "创建一个小组…" }).click();
  let box = member.getByTestId("composer");
  await box.getByLabel("小组名称").fill("AI 学习小组");
  await box.getByLabel("小组介绍").fill("每两周一次线上读论文，欢迎加入。");
  await box.getByRole("button", { name: "创建小组" }).click();
  await expect(member.getByRole("status")).toContainText("小组已创建。");
  // In the list the group leads; who started it is a quiet line.
  const groupCard = member.getByTestId("topic").filter({ hasText: "AI 学习小组" });
  await expect(groupCard).toContainText("0 个帖子 · 发起人 平台管理员");

  // Its page takes posts, which are ordinary forum posts that carry the group's name.
  await member.getByTestId("topic").filter({ hasText: "AI 学习小组" }).getByRole("link", { name: "AI 学习小组" }).click();
  const groupUrl = member.url();
  const posts = member.getByTestId("group-posts");
  await expect(posts).toContainText("还没有帖子");
  await posts.getByRole("button", { name: "在这个小组发帖…" }).click();
  box = member.getByTestId("composer");
  await box.getByLabel("标题").fill("本周论文：注意力机制");
  await box.getByLabel("正文").fill("周四晚八点，链接见群。");
  await box.getByRole("button", { name: "发布" }).click();
  await expect(posts.getByTestId("topic")).toContainText("本周论文：注意力机制");

  // From the forum, the group is one of the choices, and the post's chip leads back to the group.
  await member.goto(site("bay", "/community/s/forum"));
  await member.getByRole("button", { name: "发个帖子…" }).click();
  box = member.getByTestId("composer");
  await box.getByLabel("小组").selectOption({ label: "AI 学习小组" });
  await box.getByLabel("标题").fill("求推荐入门教材");
  await box.getByLabel("正文").fill("零基础，从哪本开始？");
  await box.getByRole("button", { name: "发布" }).click();
  const card = member.getByTestId("topic").filter({ hasText: "求推荐入门教材" });
  await card.getByTestId("group-chip").click();
  await expect(member.getByRole("heading", { name: "AI 学习小组", level: 1 })).toBeVisible();
  await expect(member.getByTestId("group-posts").getByTestId("topic")).toHaveCount(2);
  // A group is created in 兴趣小组, not from the feed's post box.
  await member.goto(site("bay", "/community"));
  await member.getByRole("button", { name: "发个帖子…" }).click();
  await expect(member.getByTestId("composer").getByLabel("发到").getByRole("option", { name: "兴趣小组" })).toHaveCount(0);
  await member.goto(groupUrl);

  // A member of another chapter sees the shared group and its posts in the global community, and replies there.
  const other = await signedIn(browser, "global", MED_ADMIN);
  await other.goto(site("global", "/community/s/groups"));
  await other.getByTestId("topic").filter({ hasText: "AI 学习小组" }).getByRole("link", { name: "AI 学习小组" }).click();
  await expect(other.getByTestId("group-posts").getByTestId("topic")).toHaveCount(2);
  await expect(other.getByRole("button", { name: "在这个小组发帖…" })).toHaveCount(0);

  // Ending the group closes it to new posts and takes it off the list of choices; its posts stay.
  await member.getByRole("button", { name: "结束小组" }).click();
  await expect(member.getByTestId("group-posts")).toContainText("这个小组已结束，不再接受新帖子。");
  await expect(member.getByTestId("group-posts").getByTestId("topic")).toHaveCount(2);
  await member.goto(site("bay", "/community/s/forum"));
  await member.getByRole("button", { name: "发个帖子…" }).click();
  await expect(member.getByTestId("composer").getByLabel("小组")).toHaveCount(0);
});

test("a group's details are kept up to date by whoever started it and by the chapter's admins", async ({ browser }) => {
  // 医学院管理员 joined 湾区 as an ordinary member, and starts a group there.
  const starter = await signedIn(browser, "bay", MED_ADMIN);
  await starter.goto(site("bay", "/community/s/groups"));
  await starter.getByRole("button", { name: "创建一个小组…" }).click();
  const box = starter.getByTestId("composer");
  await box.getByLabel("小组名称").fill("周末爬山");
  await box.getByLabel("小组介绍").fill("每周六早上。");
  await box.getByRole("button", { name: "创建小组" }).click();
  await starter.getByTestId("topic").filter({ hasText: "周末爬山" }).getByRole("link", { name: "周末爬山" }).click();
  const url = starter.url();
  await starter.getByRole("link", { name: "小组设置" }).click();
  let form = starter.getByTestId("edit-topic");
  await form.getByLabel("小组介绍").fill("每周六早上八点，Mission Peak 停车场集合。");
  await form.getByRole("button", { name: "保存" }).click();
  await expect(starter.getByRole("status")).toHaveText("小组信息已保存。");

  // An admin who did not start it can rename it too; an ordinary post stays its author's alone.
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(url);
  await admin.getByRole("link", { name: "小组设置" }).click();
  form = admin.getByTestId("edit-topic");
  await form.getByLabel("小组名称").fill("周末爬山小组");
  await form.getByRole("button", { name: "保存" }).click();
  await expect(admin.getByRole("heading", { name: "周末爬山小组", level: 1 })).toBeVisible();
  await expect(admin.getByText("Mission Peak 停车场集合")).toBeVisible();
  // An admin can also change who sees a group, in both directions.
  await admin.getByRole("button", { name: "改为仅本会" }).click();
  await expect(admin.getByRole("status")).toHaveText("现在仅本会成员能看到和回复。");
  await admin.getByRole("button", { name: "改为全部校友会" }).click();
  await expect(admin.getByRole("status")).toHaveText("现在各地校友都能看到和回复。");
  await admin.goto(site("bay", "/admin"));
  await expect(admin.getByRole("row").filter({ hasText: "group.edited" }).first()).toBeVisible();
});

test("on a phone: a bottom bar for the main places, and a photo opens full screen", async ({ browser }) => {
  const page = await signedIn(browser, "bay", ADMIN);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site("bay", "/community"));
  const bar = page.getByTestId("tabbar");
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("link")).toHaveText(["动态", "论坛", "兴趣小组", "活动", "我的"]);
  await bar.getByRole("link", { name: "论坛" }).click();
  await expect(page.getByRole("heading", { name: "论坛", level: 1 })).toBeVisible();
  await expect(bar.locator('[aria-current="page"]')).toHaveText("论坛");
  // Nothing spills past the edge of the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("button", { name: "查看照片 1" }).first().click();
  const viewer = page.getByRole("dialog", { name: "帖子照片" });
  await expect(viewer.getByRole("img")).toBeVisible();
  await viewer.getByRole("button", { name: "关闭" }).click();
  await expect(viewer).toBeHidden();

  // On a wide screen the bar is gone and the sidebar takes over.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(bar).toBeHidden();
});

test("one sign-in covers every site: signed in on one chapter, a person is signed in on the others", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("global", "/platform"));
  await expect(admin.getByRole("heading", { name: "平台管理" })).toBeVisible();
  // Every site is under the shared domain, so the console has nothing to warn about.
  await expect(admin.getByTestId("separate-sign-in")).toHaveCount(0);
  await admin.goto(site("med", "/signin"));
  await expect(admin.locator("input[name=email]")).toHaveCount(0);
});

test("a pasted video link plays in the post, and a pasted address becomes a link", async ({ browser }) => {
  const member = await signedIn(browser, "bay", ADMIN);
  await member.goto(site("bay", "/community/s/forum"));
  await member.getByRole("button", { name: "发个帖子…" }).click();
  const box = member.getByTestId("composer");
  await box.getByLabel("标题").fill("活动回顾视频");
  await box.getByLabel("正文").fill("上周的活动：\n\nhttps://youtu.be/jNQXAC9IVRw?t=1m5s\n\n报名表在 https://example.org/form。");
  await box.getByRole("button", { name: "发布" }).click();
  const card = member.getByTestId("topic").filter({ hasText: "活动回顾视频" });
  // Until it is tapped the video is a still tile: opening the feed loads no player.
  await expect(card.locator("iframe")).toHaveCount(0);
  await card.getByRole("button", { name: "播放来自 YouTube 的视频" }).click();
  await expect(card.locator(".video iframe")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1&start=65");
  await expect(card.getByRole("link", { name: "https://example.org/form" })).toHaveAttribute("href", "https://example.org/form");
});

test("photos: more than a post holds says so, a photo needs no words, and Post waits for an upload", async ({ browser }) => {
  const member = await signedIn(browser, "bay", ADMIN);
  await member.goto(site("bay", "/community/s/hello"));
  await member.getByRole("button", { name: "发个帖子…" }).click();
  const box = member.getByTestId("composer");
  const picture = (i: number) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: PNG });
  await box.locator('input[type="file"]').setInputFiles(Array.from({ length: 11 }, (_, i) => picture(i)));
  await expect(box.getByText("照片（9/9）")).toBeVisible();
  await expect(box.getByRole("alert")).toHaveText("一个帖子最多 9 张照片，其余的没有添加。");
  for (let i = 0; i < 8; i++) await box.getByRole("button", { name: "移除照片" }).first().click();

  // The second photo is held on its way; a tap on Post now must not send the post without it.
  let letGo = () => {};
  await member.route("**/community/upload", async (route) => { await new Promise<void>((done) => { letGo = done; }); await route.continue(); });
  await box.locator('input[type="file"]').setInputFiles(picture(99));
  await expect(box.getByText("上传中")).toBeVisible();
  await box.getByRole("button", { name: "发布" }).click();
  await expect(box).toBeVisible();
  letGo();
  await expect(box.getByText("照片（2/9）")).toBeVisible();
  await box.getByRole("button", { name: "发布" }).click();
  await expect(member.getByRole("status")).toHaveText("已发布。");
  await expect(member.getByTestId("topic").first().getByRole("img", { name: "帖子照片" })).toHaveCount(2);
});

test("a site of public pages only: no community, no sign-in link, not listed as a chapter", async ({ browser, page }) => {
  const admin = await signedIn(browser, "global", ADMIN);
  await admin.goto(site("global", "/platform"));
  await admin.getByLabel("名称").fill("示例大学校友总会");
  await admin.getByLabel("英文短名（用作子域名）").fill("home");
  await admin.getByLabel("类型").selectOption("site");
  await admin.getByRole("button", { name: "创建" }).click();
  await expect(admin.getByRole("status")).toContainText("已创建 示例大学校友总会（home.lianwang.localhost）。由平台管理员维护。");
  await expect(admin.getByTestId("chapters").getByRole("row").filter({ hasText: "示例大学校友总会" })).toContainText("仅网站");

  // Visitors see its pages and nothing about a community.
  await page.goto(site("home"));
  await expect(page).toHaveTitle("示例大学校友总会");
  const nav = page.getByRole("navigation", { name: "主导航" });
  await expect(nav.getByRole("link", { name: "校友社区" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "登录" })).toHaveCount(0);
  expect((await page.goto(site("home", "/community")))?.status()).toBe(404);

  // It is not one of the chapters.
  await page.goto(site("global"));
  await expect(page.getByTestId("chapter-list")).not.toContainText("示例大学校友总会");

  // A platform admin edits it like any other site, without the member and event screens.
  const onSite = await signedIn(browser, "home", ADMIN);
  await onSite.goto(site("home", "/admin"));
  const tabs = onSite.getByRole("navigation", { name: "管理导航" });
  await expect(tabs.getByRole("link", { name: "页面" })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "成员与邀请" })).toHaveCount(0);
});

// ---------- agent access: a person's own AI agent, connected to their chapter ----------

/** Asks the site the way an agent would, from a page on that site, and returns status, text and the fingerprint. */
async function ask(p: Page, url: string, init?: { method?: string; body?: unknown; etag?: string }) {
  return p.evaluate(async ([u, i]) => {
    const res = await fetch(u, {
      method: i?.method ?? "GET",
      headers: { ...(i?.body ? { "Content-Type": "application/json" } : {}), ...(i?.etag ? { "If-None-Match": i.etag } : {}) },
      body: i?.body ? JSON.stringify(i.body) : undefined,
    });
    return { status: res.status, text: await res.text(), etag: res.headers.get("etag") ?? "" };
  }, [url, init] as const);
}

async function connect(p: Page, where: string, name: string, mode: "read" | "prepare" | "act"): Promise<string> {
  await p.goto(site(where, "/me/agents"));
  await p.getByLabel("给这个连接起个名字").fill(name);
  await p.locator(`input[name=mode][value=${mode}]`).check();
  await p.getByRole("button", { name: "新建连接" }).click();
  const link = await p.getByTestId("agent-link").locator("code").innerText();
  expect(link).toMatch(new RegExp(`^http://${where}\\.lianwang\\.localhost:\\d+/agent/[A-Za-z0-9_-]{20,}$`));
  return link;
}

test("a member connects their own agent: it reads what they can read, efficiently, and nothing private", async ({ browser }) => {
  const member = await signedIn(browser, "bay", MED_ADMIN); // an ordinary member of 湾区
  const link = await connect(member, "bay", "我的早间助手", "prepare");
  await expect(member.getByTestId("agent-connections")).toContainText("我的早间助手");
  await expect(member.getByTestId("agent-connections")).toContainText("可以读，也可以准备");

  // The address itself tells the agent who it acts for, the rules, and what it can ask.
  const about = await ask(member, link);
  expect(about.status).toBe(200);
  for (const part of ["医学院管理员", "示例大学湾区校友会", "cannot send, publish or delete", "/events", "?since=", "/prepare", "forum"]) expect(about.text).toContain(part);
  expect(about.text).not.toMatch(/\/site\s/); // an admin's agent only

  // Coming events, with the time given three ways and whether its person is going.
  const events = await ask(member, `${link}/events`);
  const list = JSON.parse(events.text) as { title: string; starts_at: string; time_zone: string; local_time: string; you_are_going: boolean; url: string | null }[];
  const reading = list.find((e) => e.title === "读书会：三月共读")!;
  expect(reading).toMatchObject({ starts_at: "2027-03-14T18:00:00.000Z", time_zone: "America/New_York", local_time: "2027-03-14T14:00", you_are_going: false });
  // "Nothing new since" is an empty list, and an answer the agent already has costs nothing.
  expect((await ask(member, `${link}/events?since=2100-01-01T00:00:00Z`)).text).toBe("[]");
  expect((await ask(member, `${link}/events`, { etag: events.etag })).status).toBe(304);
  expect((await ask(member, `${link}/calendar.ics`)).text).toContain("SUMMARY:读书会：三月共读");

  // Posts and news, never an email address.
  const posts = await ask(member, `${link}/posts`);
  expect(JSON.parse(posts.text).length).toBeGreaterThan(0);
  expect(posts.text).toContain("周末金门公园野餐");
  for (const answer of [about, events, posts, await ask(member, `${link}/news`), await ask(member, `${link}/pages`)]) expect(answer.text).not.toContain("@example.org");
  // What only an admin's agent may read is refused, in a sentence.
  const site_ = await ask(member, `${link}/site`);
  expect(site_.status).toBe(403);
  expect(JSON.parse(site_.text).error).toContain("Only an admin");

  // The key works on its own chapter's address and nowhere else.
  const elsewhere = await signedIn(browser, "med", MED_ADMIN);
  await elsewhere.goto(site("med", "/community"));
  expect((await ask(elsewhere, link.replace("bay.lianwang.localhost", "med.lianwang.localhost"))).status).toBe(404);
});

test("an agent prepares; its person reviews in the ordinary form and sends", async ({ browser }) => {
  const member = await signedIn(browser, "bay", MED_ADMIN);
  const link = await connect(member, "bay", "发帖助手", "prepare");

  const made = await ask(member, `${link}/prepare`, { method: "POST", body: { kind: "post", title: "周六谁一起爬山", text: "打算去 Mission Peak，早上八点出发。" } });
  expect(made.status).toBe(201);
  expect(JSON.parse(made.text)).toMatchObject({ status: "waiting" });
  expect((await ask(member, `${link}/posts`)).text).not.toContain("周六谁一起爬山"); // nobody can see it yet

  // A mark in the menu says something is waiting; the member opens it, changes it, and sends it.
  await member.goto(site("bay", "/community"));
  await member.getByRole("navigation", { name: "社区导航" }).getByRole("link", { name: "待我确认（1）" }).first().click();
  await expect(member.getByTestId("waiting")).toContainText("周六谁一起爬山");
  await expect(member.getByTestId("waiting")).toContainText("发帖助手");
  await member.getByRole("link", { name: "查看并发出" }).click();
  const form = member.getByTestId("prepared-post");
  await expect(form.getByLabel("标题")).toHaveValue("周六谁一起爬山");
  await form.getByLabel("正文").fill("打算去 Mission Peak，早上八点出发，可以拼车。");
  await form.getByRole("button", { name: "发布" }).click();
  await expect(member.getByRole("status")).toHaveText("已发布。");
  await expect(member.getByTestId("topic").filter({ hasText: "周六谁一起爬山" })).toContainText("可以拼车");
  await expect(member.getByRole("navigation", { name: "社区导航" }).getByRole("link", { name: /待我确认/ })).toHaveCount(0);

  // An event and "I'm going" wait the same way; nothing is sent without the member.
  const events = JSON.parse((await ask(member, `${link}/events`)).text) as { id: string; title: string }[];
  const picnic = events.find((e) => e.title === "读书会：三月共读")!;
  expect((await ask(member, `${link}/prepare`, { method: "POST", body: { kind: "going", event_id: picnic.id } })).status).toBe(201);
  expect((await ask(member, `${link}/prepare`, { method: "POST", body: { kind: "event", title: "周日羽毛球", start: "2027-04-04 10:00", time_zone: "America/Los_Angeles", location: "Sunnyvale", summary: "双打，新手欢迎。" } })).status).toBe(201);
  expect((JSON.parse((await ask(member, `${link}/events`)).text) as { title: string; you_are_going: boolean }[]).find((e) => e.title === "读书会：三月共读")!.you_are_going).toBe(false);

  await member.goto(site("bay", "/community/waiting"));
  await member.getByTestId("waiting").getByRole("listitem").filter({ hasText: "读书会：三月共读" }).getByRole("link", { name: "查看并发出" }).click();
  await member.getByTestId("prepared-going").getByRole("button", { name: "我会去" }).click();
  await expect(member.getByTestId("going-list")).toContainText("医学院管理员");

  await member.goto(site("bay", "/community/waiting"));
  await member.getByRole("link", { name: "查看并发出" }).click();
  const eventForm = member.getByTestId("event-form");
  await expect(eventForm.getByLabel("活动名称")).toHaveValue("周日羽毛球");
  await expect(eventForm.getByLabel("时间", { exact: true })).toHaveValue("2027-04-04T10:00");
  await eventForm.getByRole("button", { name: "发布活动" }).click();
  await expect(member.getByTestId("event")).toContainText("周日羽毛球");
  await member.goto(site("bay", "/community/waiting"));
  await expect(member.getByText("没有等待确认的内容。")).toBeVisible();

  // A bad request is refused in one sentence the agent can act on.
  const bad = await ask(member, `${link}/prepare`, { method: "POST", body: { kind: "event", title: "没有时间的活动" } });
  expect(bad.status).toBe(400);
  expect(JSON.parse(bad.text).error).toContain("do not guess");
  // A read-only connection cannot prepare at all.
  const readOnly = await connect(member, "bay", "只读助手", "read");
  expect((await ask(member, `${readOnly}/prepare`, { method: "POST", body: { kind: "post", title: "x", text: "y" } })).status).toBe(403);
});

test("an admin mutes a member: neither they nor their agent can post until it is lifted", async ({ browser }) => {
  const member = await signedIn(browser, "bay", MED_ADMIN);
  const link = await connect(member, "bay", "话多的助手", "prepare");
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/admin/members"));
  const row = admin.getByTestId("members").getByRole("row").filter({ has: admin.getByRole("link", { name: "医学院管理员", exact: true }) });
  await row.getByRole("button", { name: "禁言", exact: true }).click();
  await expect(admin.getByRole("status")).toHaveText("已禁言。对方仍可以浏览，但不能发帖、回复或发起活动。");
  await expect(row.getByTestId("muted")).toBeVisible();

  const refused = await ask(member, `${link}/prepare`, { method: "POST", body: { kind: "post", title: "又一个帖子", text: "……" } });
  expect(refused.status).toBe(403);
  expect(JSON.parse(refused.text).error).toContain("muted");
  expect((await ask(member, `${link}/events`)).status).toBe(200); // reading still works
  // An agent that may act is stopped the same way, and can still say its person is going.
  const acts = await connect(member, "bay", "直接做的助手", "act");
  const stopped = await ask(member, `${acts}/act`, { method: "POST", body: { do: "post", title: "又一个帖子", text: "……" } });
  expect(stopped.status).toBe(403);
  const coming = (JSON.parse((await ask(member, `${acts}/events`)).text) as { id: string; url: string | null }[]).find((e) => e.url)!;
  expect((await ask(member, `${acts}/act`, { method: "POST", body: { do: "going", event_id: coming.id } })).status).toBe(201);

  // The member themselves is told why.
  await member.goto(site("bay", "/community"));
  await member.getByRole("button", { name: "发个帖子…" }).click();
  const composer = member.getByTestId("composer");
  await composer.getByLabel("标题").fill("试试看");
  await composer.getByLabel("正文").fill("还能发吗？");
  await composer.getByRole("button", { name: "发布" }).click();
  await expect(member.locator(".notice-err")).toContainText("你在本会已被管理员禁言");

  await row.getByRole("button", { name: "解除禁言" }).click();
  await expect(admin.getByRole("status")).toHaveText("已解除禁言。");
  expect((await ask(member, `${link}/prepare`, { method: "POST", body: { kind: "post", title: "又一个帖子", text: "……" } })).status).toBe(201);
});

test("an admin's agent drafts a page; the admin previews and publishes it; an ended connection is refused", async ({ browser, page }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  const link = await connect(admin, "bay", "建站助手", "prepare");

  // What it needs to write a page that fits the site.
  const about = JSON.parse((await ask(admin, `${link}/site`)).text) as { name: string; base_styles: string; page_rules: string; pictures: { name: string }[] };
  expect(about.name).toBe("示例大学湾区校友会");
  expect(about.base_styles).toContain(".columns-2");
  expect(about.page_rules).toContain("<site-embed");
  expect(about.pictures.map((p) => p.name)).toContain("emblem.png");

  const made = await ask(admin, `${link}/prepare`, { method: "POST", body: { kind: "page", title: "春季野餐", address: "picnic", html: '<section class="center"><h2>四月十日，中央公园</h2></section>' } });
  expect(made.status).toBe(201);
  expect((await page.goto(site("bay", "/picnic")))?.status()).toBe(404); // nothing exists yet

  await admin.goto(site("bay", "/community/waiting"));
  await admin.getByTestId("waiting").getByRole("listitem").filter({ hasText: "春季野餐" }).getByRole("button", { name: "打开预览" }).click();
  await expect(admin.getByText("下面是你的 AI 助手准备的内容，还没有保存。")).toBeVisible();
  await expect(admin.getByLabel("页面内容（HTML）")).toHaveValue('<section class="center"><h2>四月十日，中央公园</h2></section>');
  expect((await page.goto(site("bay", "/picnic")))?.status()).toBe(404); // a draft until the admin publishes
  await admin.getByRole("button", { name: "保存并发布" }).click();
  await expect(admin.getByRole("status")).toHaveText("已保存并发布。");
  await page.goto(site("bay", "/picnic"));
  await expect(body(page).getByRole("heading", { name: "四月十日，中央公园" })).toBeVisible();
  await admin.goto(site("bay", "/community/waiting"));
  await expect(admin.getByTestId("waiting").getByRole("listitem").filter({ hasText: "春季野餐" })).toHaveCount(0);

  // The same operations are offered as the Model Context Protocol, at one more address.
  const rpc = async (method: string, params: unknown, id = 1) => JSON.parse((await ask(admin, `${link}/mcp`, { method: "POST", body: { jsonrpc: "2.0", id, method, params } })).text);
  const hello = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  expect(hello.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "lianwang" }, capabilities: { tools: {} } });
  expect(hello.result.instructions).toContain("示例大学湾区校友会");
  const names = ((await rpc("tools/list", {})).result.tools as { name: string }[]).map((t) => t.name);
  expect(names).toEqual(expect.arrayContaining(["list_events", "list_posts", "read_site", "prepare"]));
  const called = await rpc("tools/call", { name: "list_events", arguments: {} });
  expect(called.result.content[0].text).toContain("读书会：三月共读");
  const refused = await rpc("tools/call", { name: "prepare", arguments: { kind: "event", title: "没有时间" } });
  expect(refused.result.isError).toBe(true);
  expect((await ask(admin, `${link}/mcp`, { method: "POST", body: { jsonrpc: "2.0", method: "notifications/initialized" } })).status).toBe(202);

  // The owner ends the connection, and the agent is told what happened and what to do.
  await admin.goto(site("bay", "/me/agents"));
  const mine = admin.getByTestId("agent-connections").getByRole("listitem").filter({ hasText: "建站助手" });
  await mine.getByRole("button", { name: "结束连接" }).click();
  await mine.getByRole("button", { name: "确认结束连接" }).click();
  await expect(admin.getByRole("status")).toHaveText("连接已结束，这个助手不能再访问了。");
  const after = await ask(admin, `${link}/events`);
  expect(after.status).toBe(401);
  expect(JSON.parse(after.text).error).toContain("ended by its owner");
});

test("a removed member comes back only when an admin invites their address", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  const zhang = await signedIn(browser, "bay", NEWCOMER); // removed from this chapter earlier
  // A link made for a whole group does not undo the removal.
  await admin.goto(site("bay", "/admin/members"));
  await admin.getByLabel("用在哪个群").fill("湾区校友二群");
  await admin.getByLabel("人数上限").fill("50");
  await admin.getByRole("button", { name: "生成链接" }).click();
  await zhang.goto((await admin.getByTestId("group-link").innerText()).trim());
  await zhang.getByRole("button", { name: "确认加入" }).click();
  await expect(zhang.getByText("您已被移出本校友会。只有管理员发到您邮箱的邀请才能让您重新加入。")).toBeVisible();

  // An invitation an admin sends to their address does.
  const since = mark();
  await admin.goto(site("bay", "/admin/members"));
  await admin.getByLabel("邀请名单").fill("张三 zhangsan@example.org");
  await admin.getByRole("button", { name: "预览名单" }).click();
  await admin.getByRole("button", { name: "发送 1 封邀请" }).click();
  await expect(admin.getByRole("status")).toHaveText("已发出 1 封邀请。");
  const link = lastMail(NEWCOMER, since)?.text.match(/http:\/\/bay\.lianwang\.localhost:\d+\/join\/[\w-]+/)?.[0] ?? "";
  await zhang.goto(link);
  await zhang.getByRole("button", { name: "确认加入" }).click();
  await expect(zhang).toHaveURL(/\/community\/s\/hello/);
  await expect(zhang.getByRole("navigation", { name: "社区导航" })).toBeVisible();
});

test("the weekly email: an admin switches it on, members get the week's posts once, and anyone can opt out", async ({ browser, request }) => {
  const weekly = async () => (await (await request.post(site("bay", "/api/weekly"))).json()) as { sent: number };
  const admin = await signedIn(browser, "bay", ADMIN);
  expect(await weekly()).toEqual({ sent: 0 });

  await admin.goto(site("bay", "/admin/settings"));
  await admin.getByLabel(/每周给校友发一封邮件/).check();
  await admin.getByTestId("save-settings").click();
  await expect(admin.getByRole("status")).toBeVisible();
  await expect(admin.getByLabel(/每周给校友发一封邮件/)).toBeChecked();

  let skip = mark();
  expect(await weekly()).toEqual({ sent: 1 });
  const mail = lastMail(ADMIN, skip)!;
  expect(mail.subject).toBe("示例大学湾区校友会本周动态");
  expect(mail.text).toContain("新帖子");
  expect(mail.text).toContain(site("bay", "/community/t/"));
  expect(mail.text).toContain(site("bay", "/me"));
  // Only this chapter's email: the other chapter did not switch it on.
  expect(new Set(outbox().slice(skip).map((m) => m.subject))).toEqual(new Set([mail.subject]));

  skip = mark();
  expect(await weekly()).toEqual({ sent: 0 });
  expect(mark()).toBe(skip);

  await admin.goto(site("bay", "/me"));
  const wanted = admin.getByLabel(/每周新内容邮件/);
  await expect(wanted).toBeChecked();
  await wanted.uncheck();
  await admin.locator("form", { has: wanted }).getByRole("button", { name: "保存" }).click();
  await expect(admin.getByRole("status")).toBeVisible();
  await expect(admin.getByLabel(/每周新内容邮件/)).not.toBeChecked();
});

test("an agent that may act posts with a picture, replies, organises, attends and deletes one post of its person's; other modes cannot", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  await admin.goto(site("bay", "/me/agents"));
  await expect(admin.locator("input[name=mode]")).toHaveCount(3);
  await expect(admin.locator("input[name=mode][value=prepare]")).toBeChecked();
  await expect(admin.getByText("网站无法确认它是否先问过你")).toBeVisible();
  const link = await connect(admin, "bay", "代办助手", "act");
  await expect(admin.getByTestId("agent-how")).toContainText("Claude、ChatGPT 或 Gemini");
  await expect(admin.getByTestId("agent-how")).toContainText(`${link}/calendar.ics`);
  await expect(admin.getByTestId("agent-connections").getByRole("listitem").filter({ hasText: "代办助手" })).toContainText("可以读，也可以直接做");

  type Answer = { status: number; done?: string; id?: string; url?: string; error?: string };
  const act = async (body: Record<string, unknown>, via = link): Promise<Answer> => {
    const res = await ask(admin, `${via}/act`, { method: "POST", body });
    return { status: res.status, ...(JSON.parse(res.text) as object) };
  };
  expect((await ask(admin, link)).text).toContain("wait for their yes");

  // A picture: the image itself, stored like an upload. An address on a private network is refused.
  const picture = await admin.evaluate(async ([to, image]) => {
    const res = await fetch(to, { method: "POST", headers: { "Content-Type": "image/png" }, body: Uint8Array.from(atob(image), (c) => c.charCodeAt(0)) });
    return { status: res.status, ...((await res.json()) as { url?: string }) };
  }, [`${link}/picture`, PNG.toString("base64")] as const);
  expect(picture.status).toBe(201);
  expect(picture.url).toMatch(/\/files\/[0-9a-f-]{36}\.png$/);
  for (const url of ["https://127.0.0.1/a.png", "https://localhost/a.png", "http://example.org/a.png"]) {
    expect((await ask(admin, `${link}/picture`, { method: "POST", body: { url } })).status).toBe(400);
  }

  const posted = await act({ do: "post", title: "助手代发：周日骑行", text: "周日早上骑行，有人一起吗？", pictures: [picture.url] });
  expect(posted).toMatchObject({ status: 201, done: "posted" });
  expect((await act({ do: "reply", post_id: posted.id, text: "我带打气筒。" })).status).toBe(201);
  const organised = await act({ do: "event", title: "助手代办：周日骑行", start: "2027-06-06T09:00", location: "Coyote Creek 步道" });
  expect(organised).toMatchObject({ status: 201, done: "organised" });
  expect((await act({ do: "not_going", event_id: organised.id })).status).toBe(201);

  // Another member sees all of it, as written by the person.
  const other = await signedIn(browser, "bay", MED_ADMIN);
  await other.goto(posted.url!);
  await expect(other.getByRole("heading", { name: "助手代发：周日骑行" })).toBeVisible();
  await expect(other.getByText("我带打气筒。")).toBeVisible();
  await expect(other.getByRole("img", { name: "帖子照片" })).toHaveJSProperty("naturalWidth", 1);
  await other.goto(organised.url!);
  await expect(other.getByRole("heading", { name: "助手代办：周日骑行" })).toBeVisible();
  await expect(other.getByTestId("going-list").getByText("平台管理员")).toHaveCount(0);
  expect((await act({ do: "going", event_id: organised.id })).status).toBe(201);
  await other.reload();
  await expect(other.getByTestId("going-list").getByText("平台管理员")).toHaveCount(1);

  // The chapter's log tells an admin the assistant did it.
  await admin.goto(site("bay", "/admin"));
  await expect(admin.getByRole("row").filter({ hasText: "agent.did.posted" })).toContainText("助手代发：周日骑行");

  // Deleting: one own item by its id. Never someone else's, never an event, never several.
  const theirs = (JSON.parse((await ask(admin, `${link}/posts`)).text) as { id: string; author: string }[]).find((p) => p.author !== "平台管理员")!;
  expect((await act({ do: "delete_post", id: theirs.id })).status).toBe(400);
  expect((await act({ do: "delete_post", id: organised.id })).status).toBe(400);
  expect((await act({ do: "delete_post", ids: [posted.id] })).status).toBe(400);
  const mine = await act({ do: "post", title: "助手发错了", text: "这条要删掉。" });
  expect((await act({ do: "delete_post", id: mine.id })).status).toBe(201);
  expect((await other.goto(mine.url!))?.status()).toBe(404);
  await other.goto(site("bay", "/community"));
  await expect(other.getByText("助手发错了")).toHaveCount(0);
  await expect(other.getByText("助手代发：周日骑行")).toBeVisible();

  // A connection that prepares, or only reads, cannot act; the answer says which it is.
  const prepares = await connect(admin, "bay", "只准备的助手", "prepare");
  const refused = await act({ do: "post", title: "x", text: "y" }, prepares);
  expect(refused.status).toBe(403);
  expect(refused.error).toContain("/prepare");
  expect((await ask(admin, `${prepares}/prepare`, { method: "POST", body: { kind: "going", event_id: organised.id } })).status).toBe(201);

  // The same address answers as a connector: each acting tool says it writes, so an assistant asks first.
  const rpc = async (method: string, params: unknown) => JSON.parse((await ask(admin, link, { method: "POST", body: { jsonrpc: "2.0", id: 1, method, params } })).text);
  const tools = (await rpc("tools/list", {})).result.tools as { name: string; annotations: { readOnlyHint: boolean; destructiveHint?: boolean } }[];
  expect(tools.find((t) => t.name === "list_events")!.annotations.readOnlyHint).toBe(true);
  expect(tools.find((t) => t.name === "post")!.annotations.readOnlyHint).toBe(false);
  expect(tools.find((t) => t.name === "delete_post")!.annotations.destructiveHint).toBe(true);
  const said = await rpc("tools/call", { name: "attend", arguments: { event_id: organised.id, going: false } });
  expect(said.result.content[0].text).toContain("not_going");
});

test("the inbox: a mention, a message, an admin's removal, and an agent that reads it for its person", async ({ browser }) => {
  const admin = await signedIn(browser, "bay", ADMIN);
  const member = await signedIn(browser, "bay", MED_ADMIN);
  await admin.goto(site("bay", "/community/inbox")); // looked, so the next thing sends one email

  // A member names the admin in a post. Only an exact name of one member becomes a link.
  await member.goto(site("bay", "/community"));
  await member.getByRole("button", { name: "发个帖子…" }).click();
  const composer = member.getByTestId("composer");
  await expect(composer).toContainText("写 @ 加校友的名字，可以提醒对方。");
  await composer.getByLabel("标题").fill("周六谁开车");
  await composer.getByLabel("正文").fill("@平台管理员 你周六开车吗？@查无此人 也问一下。");
  let skip = mark();
  await composer.getByRole("button", { name: "发布" }).click();
  await expect(member.getByRole("status")).toHaveText("已发布。");
  const post = member.getByTestId("topic").filter({ hasText: "周六谁开车" });
  await expect(post).toContainText("@查无此人 也问一下。");
  const named = post.getByRole("link", { name: "@平台管理员" });
  const adminId = (await named.getAttribute("href"))!.match(/^\/community\/members\/([0-9a-f-]{36})$/)![1];
  const mail = lastMail(ADMIN, skip)!;
  expect(mail.subject).toBe("示例大学湾区校友会有 1 条内容等你查看");
  expect(mail.text).toContain("医学院管理员 在“周六谁开车”里提到了你");

  // The mention opens the profile, which says the admin accepts messages; one is sent, and no second email goes out.
  await named.click();
  await expect(member).toHaveURL(new RegExp(`/community/members/${adminId}$`));
  skip = mark();
  await member.getByLabel("发私信").fill("周六早上八点，停车场见。");
  await member.getByRole("button", { name: "发送" }).click();
  await expect(member.getByRole("status")).toHaveText("私信已发送。");
  expect(lastMail(ADMIN, skip)).toBeUndefined();

  // The admin's own agent reads the inbox: both are there, with who sent them, and that counts as looking.
  const link = await connect(admin, "bay", "收件助手", "act");
  type Item = { kind: string; says: string; from: string; from_id: string; message?: string; url: string };
  const items = JSON.parse((await ask(admin, `${link}/inbox`)).text) as Item[];
  expect(items.slice(0, 2).map((i) => i.kind)).toEqual(["message", "mention"]);
  expect(items[0]).toMatchObject({ from: "医学院管理员", message: "周六早上八点，停车场见。" });
  expect(items[1].url).toMatch(/\/community\/t\/[0-9a-f-]{36}$/);
  expect(JSON.parse((await ask(admin, `${link}/inbox?since=${encodeURIComponent(new Date().toISOString())}`)).text)).toEqual([]);
  await admin.goto(site("bay", "/community"));
  await expect(admin.getByRole("navigation", { name: "社区导航" }).getByRole("link", { name: "收件箱", exact: true })).toBeVisible();

  // The agent answers for its person: a message back, and a reply that names the member.
  const act = async (body: Record<string, unknown>) => {
    const res = await ask(admin, `${link}/act`, { method: "POST", body });
    return { status: res.status, ...(JSON.parse(res.text) as { mentioned?: string[]; error?: string }) };
  };
  expect((await act({ do: "message", to: items[0].from_id, text: "好的，八点见。" })).status).toBe(201);
  expect((await act({ do: "message", to: adminId, text: "给自己" })).status).toBe(400);
  const postId = items[1].url.split("/").pop();
  expect(await act({ do: "reply", post_id: postId, text: "@医学院管理员 我开车。" })).toMatchObject({ status: 201, mentioned: [] }); // the post's author is told of the reply, once
  await member.goto(site("bay", "/community/inbox"));
  const theirs = member.getByTestId("inbox").getByRole("listitem");
  await expect(theirs.filter({ hasText: "管理员 平台管理员 给你发了一条私信" })).toContainText("好的，八点见。");
  await expect(theirs.filter({ hasText: "平台管理员 回复了“周六谁开车”" })).toHaveCount(1);
  await expect(theirs.filter({ hasText: "提到了你" }).filter({ hasText: "周六谁开车" })).toHaveCount(0);

  // The member stops messages at the top of the inbox. Others see that; an admin can still write.
  await member.getByTestId("messages-switch").getByRole("button", { name: "不再接收私信" }).click();
  await expect(member.getByTestId("messages-switch")).toContainText("你不接收私信");
  const memberId = items[0].from_id;
  const newcomer = await signedIn(browser, "bay", NEWCOMER);
  await newcomer.goto(site("bay", `/community/members/${memberId}`));
  await expect(newcomer.getByTestId("no-messages")).toHaveText("对方不接收私信。");
  await expect(newcomer.getByTestId("message-form")).toHaveCount(0);
  await admin.goto(site("bay", `/community/members/${memberId}`));
  await admin.getByLabel("以管理员身份发私信").fill("最近帖子有点多，注意一下。");
  await admin.getByRole("button", { name: "发送" }).click();
  await expect(admin.getByRole("status")).toHaveText("私信已发送。");

  // An admin removes the member's post, and the member is told which.
  await admin.goto(items[1].url);
  await admin.getByRole("button", { name: "删除", exact: true }).first().click();
  await admin.getByRole("button", { name: "确认删除" }).click();
  await expect(admin.getByRole("status")).toHaveText("帖子已删除。");
  await member.goto(site("bay", "/community/inbox"));
  await expect(member.getByTestId("inbox")).toContainText("最近帖子有点多，注意一下。");
  await expect(member.getByTestId("inbox")).toContainText("管理员删除了你的帖子“周六谁开车”");

  // A person can publish their own agent's address. The site only shows it: on their profile, and to other members' agents.
  await admin.goto(site("bay", "/me"));
  const save = admin.locator("form", { has: admin.locator("#agent_url") }).getByRole("button", { name: "保存" });
  await admin.locator("#agent_url").fill("http://agent.example.org/admin");
  await save.click();
  await expect(admin.locator(".notice-err")).toContainText("地址必须以 https:// 开头");
  await admin.locator("#agent_url").fill("https://agent.example.org/admin");
  await save.click();
  await expect(admin.getByRole("status")).toBeVisible();
  await newcomer.goto(site("bay", `/community/members/${adminId}`));
  await expect(newcomer.getByTestId("agent-address")).toContainText("https://agent.example.org/admin");
  expect(JSON.parse((await ask(admin, `${link}/members/${adminId}`)).text)).toMatchObject({ name: "平台管理员", accepts_messages: true, agent_address: "https://agent.example.org/admin" });
  expect(JSON.parse((await ask(admin, `${link}/members/${memberId}`)).text)).toMatchObject({ accepts_messages: false, agent_address: null });

  // The agent is given the plain facts about its own connection, such as when it ends.
  const connection = JSON.parse((await ask(admin, `${link}/connection`)).text) as { mode: string; ends_at: string; renew_at: string };
  expect(connection).toMatchObject({ mode: "act", renew_at: site("bay", "/me/agents") });
  expect(Date.parse(connection.ends_at)).toBeGreaterThan(Date.now() + 29 * 86400000);
});

test("a personal site: a template and data, opened by whom its person chooses, set up by an agent, sealed, and taken down", async ({ browser }) => {
  const zhang = await signedIn(browser, "bay", NEWCOMER);
  const visitor = await (await browser.newContext({ locale: "zh-CN" })).newPage();
  const frame = (p: Page) => p.frameLocator('[data-testid="page-frame"]');

  // Starting: a name and a template. A new site is open to everyone unless its person chooses otherwise; this one starts closed.
  await zhang.goto(site("bay", "/me/site"));
  await expect(zhang.getByLabel("谁可以打开")).toHaveValue("everyone");
  await zhang.getByLabel("谁可以打开").selectOption("nobody");
  await zhang.getByLabel("地址里的名字").fill("zhang");
  await zhang.getByRole("button", { name: "创建我的主页" }).click();
  await expect(zhang.getByRole("status")).toContainText("已保存。");
  await expect(zhang.getByTestId("site-address")).toHaveText(site("global", "/u/zhang")); // the address to share is the network home's
  await zhang.goto(site("bay", "/u/zhang")); // locally each site signs in by itself, so the owner looks on their own chapter's
  await expect(frame(zhang).getByRole("heading", { name: "张三" })).toBeVisible();
  await expect(zhang.getByTestId("site-hidden")).toContainText("现在只有你自己能打开");
  expect((await visitor.goto(site("bay", "/u/zhang")))?.status()).toBe(404);

  // Open to everyone: the owner line, the page drawn from the data as text, and the same facts as data.
  await zhang.goto(site("bay", "/me/site"));
  await zhang.getByLabel("谁可以打开").selectOption("everyone");
  await zhang.getByLabel("数据").fill(JSON.stringify({ name: "张三", line: "湾区的工程师", about: "<b>不是标签</b>", _phone: "不公开", links: [{ label: "我的项目", url: "https://example.org/zhang" }, { label: "坏链接", url: "javascript:alert(1)" }] }));
  await zhang.getByRole("button", { name: "保存", exact: true }).click();
  await expect(zhang.getByRole("status")).toContainText("已保存。");
  await visitor.goto(site("bay", "/u/zhang"));
  await expect(visitor.getByTestId("site-owner")).toContainText("张三 的个人主页。内容由本人撰写，不代表本站。");
  await expect(frame(visitor).getByText("湾区的工程师")).toBeVisible();
  await expect(frame(visitor).getByText("<b>不是标签</b>")).toBeVisible(); // data is text, never markup
  await expect(frame(visitor).getByRole("link", { name: "我的项目" })).toHaveAttribute("href", "https://example.org/zhang");
  await expect(frame(visitor).getByRole("link", { name: "坏链接" })).toHaveCount(0);
  const published = await visitor.request.get(site("bay", "/u/zhang/data.json"));
  expect(published.headers()["access-control-allow-origin"]).toBe("*");
  const facts = (await published.json()) as { template: string; data: Record<string, unknown> };
  expect(facts.template).toBe("card");
  expect(facts.data).toMatchObject({ line: "湾区的工程师" });
  expect(JSON.stringify(facts)).not.toContain("不公开");
  expect(await frame(visitor).locator("body").evaluate(() => JSON.stringify((window as unknown as { site: unknown }).site))).not.toContain("不公开");

  // Members only: a visitor is asked to sign in. The member's profile links to the site.
  await zhang.goto(site("bay", "/me/site"));
  await zhang.getByLabel("谁可以打开").selectOption("members");
  await zhang.getByRole("button", { name: "保存", exact: true }).click();
  await expect(zhang.getByRole("status")).toContainText("已保存。");
  await visitor.goto(site("bay", "/u/zhang"));
  await expect(visitor).toHaveURL(/\/signin/);
  expect((await visitor.request.get(site("bay", "/u/zhang/data.json"))).status()).toBe(404);

  // An agent sets a site up with data alone and is told what the template makes of it. The new site is open to
  // everyone, and the answer says so. Who can open it is never the agent's to change.
  const admin = await signedIn(browser, "bay", ADMIN);
  const link = await connect(admin, "bay", "主页助手", "act");
  const read = JSON.parse((await ask(admin, `${link}/my-site`)).text) as { site: unknown; templates: { key: string }[] };
  expect(read.site).toBeNull();
  expect(read.templates.map((t) => t.key)).toEqual(expect.arrayContaining(["card", "portfolio"]));
  const act = async (body: Record<string, unknown>) => {
    const res = await ask(admin, `${link}/act`, { method: "POST", body });
    return { status: res.status, ...(JSON.parse(res.text) as { url?: string; remarks?: string[]; note?: string; error?: string }) };
  };
  expect((await act({ do: "site", template: "portfolio", data: {} })).status).toBe(400); // a new site needs a name
  const made = await act({ do: "site", name: "platform-admin", template: "portfolio", audience: "nobody", data: { name: "平台管理员", projects: "应该是列表", hobby: "爬山" } });
  expect(made).toMatchObject({ status: 201, note: expect.stringContaining("open to everyone") });
  expect(made.remarks!.join(" ")).toMatch(/"projects" should be a list/);
  expect(made.remarks!.join(" ")).toMatch(/does not draw "hobby"/);
  expect((await act({ do: "site", set: { projects: [{ title: "联网平台", text: "各地校友会共用的平台。" }] }, remove: ["hobby"] })).remarks).toEqual(expect.not.arrayContaining([expect.stringMatching(/projects/)]));
  await visitor.goto(site("bay", "/u/platform-admin")); // the agent asked for "nobody"; that is not its to choose
  await expect(frame(visitor).getByRole("heading", { name: "联网平台" })).toBeVisible();
  await admin.goto(site("bay", "/u/platform-admin"));
  await expect(frame(admin).getByRole("heading", { name: "联网平台" })).toBeVisible();

  // A connection that prepares: the change waits, and the person sees it drawn before saving.
  const prepares = await connect(admin, "bay", "主页准备助手", "prepare");
  expect((await ask(admin, `${prepares}/prepare`, { method: "POST", body: { kind: "site", set: { line: "由助手准备的一句话" } } })).status).toBe(201);
  await admin.goto(site("bay", "/community/waiting"));
  await admin.getByTestId("waiting").getByRole("listitem").filter({ hasText: "Personal site" }).getByRole("link").first().click();
  const prepared = admin.getByTestId("prepared-site");
  await expect(prepared.frameLocator("iframe").getByText("由助手准备的一句话")).toBeVisible();
  await prepared.getByRole("button", { name: "保存到我的主页" }).click();
  await expect(admin.getByRole("status")).toHaveText("已保存。");
  await admin.goto(site("bay", "/u/platform-admin"));
  await expect(frame(admin).getByText("由助手准备的一句话")).toBeVisible();

  // Own code, branched from the template: it is a stranger to the site. It gets no sign-in, nothing
  // that is not public, and may load what is public.
  await zhang.goto(site("bay", "/me/site"));
  await zhang.getByLabel("谁可以打开").selectOption("everyone");
  await zhang.getByRole("button", { name: "保存", exact: true }).click();
  await expect(zhang.getByRole("status")).toContainText("已保存。");
  expect((await act({ do: "site", branch: true })).status).toBe(201);
  const probe = `<p id="out">…</p><script>
    Promise.all([
      fetch("${site("bay", "/community/members")}", { credentials: "include" }).then(function (r) { return r.text(); }).then(function () { return "read"; }, function () { return "refused"; }),
      fetch("${site("bay", "/u/zhang/data.json")}").then(function (r) { return r.json(); }).then(function (j) { return j.data.line; }, function () { return "refused"; })
    ]).then(function (got) { var cookie; try { cookie = "[" + document.cookie + "]"; } catch (e) { cookie = "refused"; }
      document.getElementById("out").textContent = "cookie:" + cookie + " members:" + got[0] + " public:" + got[1] + " owner:" + window.site.owner + " path:" + window.site.path; });
  </script>`;
  expect((await act({ do: "site", code: probe })).status).toBe(201);
  // The same code draws every address under the site's own, and is told which one was asked for.
  await admin.goto(site("bay", "/u/platform-admin/work/2026"));
  await expect(frame(admin).locator("#out")).toHaveText("cookie:refused members:refused public:湾区的工程师 owner:平台管理员 path:work/2026");

  // Publishing the branch as a template, which another person's agent finds by a word of its purpose.
  expect((await act({ do: "site_template", key: "probe", name: "探针", purpose: "用来测试封闭框架的模板" })).status).toBe(201);
  const found = JSON.parse((await ask(admin, `${link}/site-templates?q=${encodeURIComponent("封闭框架")}`)).text) as { key: string; by: string }[];
  expect(found).toMatchObject([{ key: "probe", by: "平台管理员" }]);
  await zhang.goto(site("bay", "/me/site"));
  await expect(zhang.getByLabel("模板").locator("option", { hasText: "探针" })).toHaveCount(1);
  // Going back is applying a template.
  expect((await act({ do: "site", template: "portfolio" })).status).toBe(201);
  await admin.goto(site("bay", "/u/platform-admin"));
  await expect(frame(admin).getByRole("heading", { name: "联网平台" })).toBeVisible();

  // An earlier version of the data can be put back.
  await zhang.getByTestId("site-versions").getByRole("listitem").first().getByRole("button", { name: "恢复这个版本" }).click();
  await zhang.getByTestId("site-versions").getByRole("button", { name: "确认恢复这个版本" }).click();
  await expect(zhang.getByRole("status")).toHaveText("已恢复。");

  // A platform admin takes a site down: gone for others, and its person is told.
  await admin.goto(site("bay", "/u/zhang"));
  await admin.getByRole("button", { name: "下线" }).click();
  await admin.getByRole("button", { name: "确认下线" }).click();
  await expect(admin.getByRole("status")).toContainText("个人主页“zhang”已下线");
  expect((await visitor.goto(site("bay", "/u/zhang")))?.status()).toBe(404);
  await zhang.goto(site("bay", "/community/inbox"));
  await expect(zhang.getByTestId("inbox")).toContainText("平台管理员已将你的个人主页“zhang”下线");
});
