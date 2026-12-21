import { expect, test } from "@playwright/test";

const email = process.env.E2E_DASHBOARD_ADMIN_EMAIL;
const password = process.env.E2E_DASHBOARD_ADMIN_PASSWORD;

test.skip(!email || !password || !process.env.E2E_DASHBOARD_AVAILABLE, "Use an isolated dashboard and synthetic global reviewer");

for (const width of [360, 768, 1440]) {
  test("student analytics keyboard, direction and overflow at " + width, async ({page, baseURL}) => {
    if (!baseURL || !["localhost","127.0.0.1"].includes(new URL(baseURL).hostname)) throw Error("Local QA only");
    await page.setViewportSize({width,height:820});
    await page.goto("/ar/login");
    await page.getByLabel("البريد الإلكتروني").fill(email!);
    await page.getByLabel("كلمة المرور").fill(password!);
    await page.getByRole("button",{name:"دخول آمن"}).click();
    await page.waitForURL(u=>u.pathname.startsWith("/ar") && u.pathname!=="/ar/login");
    for (const locale of ["ar","en"]) {
      const ar=locale==="ar";
      await page.goto("/"+locale+"/analytics");
      await expect(page.locator("html")).toHaveAttribute("dir",ar?"rtl":"ltr");
      await expect(page.getByText(ar?"حسابات الطلاب":"Student accounts",{exact:true})).toBeVisible();
      const ops=page.getByRole("button",{name:ar?"عمليات الذكاء الاصطناعي":"AI operations"});
      await ops.focus();
      await page.keyboard.press("Enter");
      await expect(ops).toHaveAttribute("aria-pressed","true");
      await expect(page.getByText(ar?"حالات الطلبات":"Job states")).toBeVisible();
      await page.getByRole("button",{name:ar?"ملف الطالب":"Student 360",exact:true}).click();
      await expect(page.locator(".insight select")).toBeVisible();
      await page.locator(".insight select").selectOption("inactive");
      await page.getByRole("button",{name:ar?"تصفية الطلاب":"Filter students"}).click();
      await expect(page.locator(".insight [aria-busy=true]")).toHaveCount(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
    }
  });
}
