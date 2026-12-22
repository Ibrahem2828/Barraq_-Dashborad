import { expect, test, type Page } from "@playwright/test";

// Creates users, so it must only ever run against an isolated, disposable
// Django database (the same gate as dashboard-access.spec.ts).
const adminEmail = process.env.E2E_DASHBOARD_ADMIN_EMAIL;
const managerEmail = process.env.E2E_DASHBOARD_MANAGER_EMAIL;
const adminPassword = process.env.E2E_DASHBOARD_ADMIN_PASSWORD;
const managerPassword = process.env.E2E_DASHBOARD_MANAGER_PASSWORD;

test.skip(
  !process.env.E2E_DASHBOARD_AVAILABLE ||
    !process.env.E2E_DASHBOARD_MUTATIONS_ALLOWED ||
    !adminEmail ||
    !managerEmail ||
    !adminPassword ||
    !managerPassword,
  "Requires an isolated Django backend, E2E credentials and E2E_DASHBOARD_MUTATIONS_ALLOWED=1.",
);

const homeOrganization = "مدرسة الاختبار المحلية";
const foreignOrganization = "E2E Other School";
const homeClass = "الصف التجريبي أ";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/ar/login");
  await page.getByLabel("البريد الإلكتروني").fill(email);
  await page.getByLabel("كلمة المرور").fill(password);
  await page.getByRole("button", { name: "دخول آمن" }).click();
  await page.waitForURL(
    (url) => url.pathname.startsWith("/ar") && url.pathname !== "/ar/login",
    { timeout: 10_000 },
  );
}

async function openCreateForm(page: Page) {
  await page.goto("/ar/users");
  await page.getByRole("button", { name: "إنشاء" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

test.describe("Creating users from the dashboard", () => {
  test("a super admin creates a staff user inside an organization and class", async ({ page }) => {
    await signIn(page, adminEmail!, adminPassword!);
    const dialog = await openCreateForm(page);

    const organization = dialog.getByLabel("المؤسسة");
    await expect(organization.locator("option", { hasText: homeOrganization })).toHaveCount(1);
    await expect(organization.locator("option", { hasText: foreignOrganization })).toHaveCount(1);
    await expect(dialog.getByLabel("دور في لوحة التحكم")).toBeVisible();
    await expect(dialog.getByLabel("كلمة المرور")).toHaveAttribute("minlength", "10");

    const email = uniqueEmail("e2e-created-by-super");
    await dialog.getByLabel("البريد الإلكتروني").fill(email);
    await dialog.getByLabel("الاسم").fill("E2E Created Staff");
    await dialog.getByLabel("كلمة المرور").fill(`Pw-${Date.now()}-long`);
    await organization.selectOption({ label: homeOrganization });
    // Class choices read "Organization — Class" so same-named classes stay distinct.
    const classroom = dialog.getByLabel("الصف");
    const classOption = classroom.locator("option", { hasText: homeClass });
    await expect(classOption).toHaveCount(1);
    await expect(classOption).toHaveText(`${homeOrganization} — ${homeClass}`);
    await classroom.selectOption((await classOption.getAttribute("value"))!);
    await dialog.getByLabel("نوع العضوية").selectOption("staff");
    await dialog.getByRole("button", { name: "إنشاء" }).click();

    await expect(dialog).toBeHidden({ timeout: 10_000 });
    await expect(page.getByRole("cell", { name: email })).toBeVisible({ timeout: 10_000 });
  });

  test("an organization manager is offered only their own organization and can create in it", async ({ page }) => {
    await signIn(page, managerEmail!, managerPassword!);
    const dialog = await openCreateForm(page);

    const organization = dialog.getByLabel("المؤسسة");
    await expect(organization).toHaveAttribute("required", "");
    await expect(organization.locator("option", { hasText: homeOrganization })).toHaveCount(1);
    await expect(organization.locator("option", { hasText: foreignOrganization })).toHaveCount(0);
    // Assigning dashboard roles needs admins.assign_roles, which a manager lacks.
    await expect(dialog.getByLabel("دور في لوحة التحكم")).toHaveCount(0);

    const email = uniqueEmail("e2e-created-by-manager");
    await dialog.getByLabel("البريد الإلكتروني").fill(email);
    await dialog.getByLabel("الاسم").fill("E2E Created Student");
    await dialog.getByLabel("كلمة المرور").fill(`Pw-${Date.now()}-long`);
    await organization.selectOption({ label: homeOrganization });
    await dialog.getByRole("button", { name: "إنشاء" }).click();

    await expect(dialog).toBeHidden({ timeout: 10_000 });
    await expect(page.getByRole("cell", { name: email })).toBeVisible({ timeout: 10_000 });
  });
});
