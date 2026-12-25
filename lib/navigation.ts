import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { AdminMe } from "@/types/api";

export type IconName = "grid" | "users" | "shield" | "book" | "file" | "calendar" | "quiz" | "spark" | "star" | "gem" | "credit" | "support" | "history" | "health";

export interface NavItem {
  key: keyof Dictionary;
  href: string;
  icon: IconName;
  permission?: string;
  section?: string;
}

/**
 * `section` and `permission` must use the backend's own identifiers --
 * SECTION_PERMISSIONS and DEFAULT_PERMISSIONS in
 * apps/admin_dashboard/services.py. A key that does not exist there
 * resolves to `undefined` in `allowed_sections` and silently hides the item
 * from every non-superuser admin, which is how education, study plans and
 * audit logs became invisible.
 */
export const navigation: NavItem[] = [
  { key: "overview", href: "", icon: "grid", permission: "dashboard.view", section: "dashboard" },
  { key: "insights", href: "/analytics", icon: "grid", permission: "analytics.view", section: "analytics" },
  { key: "aiUsage", href: "/ai-usage", icon: "spark", permission: "analytics.view", section: "analytics" },
  { key: "users", href: "/users", icon: "users", permission: "users.view", section: "users" },
  { key: "studentPerformance", href: "/student-performance", icon: "quiz", permission: "students.view", section: "students" },
  { key: "organizations", href: "/organizations", icon: "shield", permission: "organizations.view", section: "organizations" },
  { key: "classes", href: "/classes", icon: "book", permission: "classes.view", section: "classes" },
  { key: "joinRequests", href: "/join-requests", icon: "users", permission: "join_requests.view", section: "join_requests" },
  { key: "supervisors", href: "/supervisors", icon: "shield", permission: "admins.view", section: "admins" },
  { key: "invitations", href: "/invitations", icon: "file", permission: "invitations.view", section: "invitations" },
  { key: "admins", href: "/admins", icon: "shield", permission: "admins.view", section: "admins" },
  { key: "roles", href: "/roles", icon: "shield", permission: "roles.view", section: "roles" },
  // Education lands on the curriculum stages tab (education_stages.view);
  // the backend publishes no `education_stages` section -- curriculum sits
  // under the `subjects` section.
  { key: "education", href: "/education", icon: "book", permission: "education_stages.view", section: "subjects" },
  { key: "sources", href: "/sources", icon: "file", permission: "sources.view", section: "sources" },
  { key: "classLibrary", href: "/class-library", icon: "file", permission: "library.view", section: "library" },
  { key: "studyPlans", href: "/study-plans", icon: "calendar", permission: "study_plans.view", section: "study" },
  { key: "quizzes", href: "/quizzes", icon: "quiz", permission: "quizzes.view", section: "quizzes" },
  { key: "aiJobs", href: "/ai-jobs", icon: "spark", permission: "ai_jobs.view", section: "ai" },
  { key: "aiFeedback", href: "/ai-feedback", icon: "star", permission: "ai_feedback.view", section: "ai" },
  { key: "aiResults", href: "/ai-results", icon: "gem", permission: "ai_jobs.view", section: "ai" },
  {
    key: "subscriptions",
    href: "/subscriptions",
    icon: "credit",
    permission: "subscriptions.view",
    section: "subscriptions"
  },
  { key: "support", href: "/support", icon: "support", permission: "support.view", section: "support" },
  { key: "auditLogs", href: "/audit-logs", icon: "history", permission: "audit_logs.view", section: "audit_logs" },
  { key: "system", href: "/system", icon: "health", permission: "system.health", section: "system" }
];

/**
 * Sidebar grouping.
 *
 * Lives here rather than in the Sidebar because an item present in
 * `navigation` but absent from every group is never rendered -- the
 * sidebar looks items up *by group*, so the omission is silent. That is
 * how the entire organization section shipped unreachable while its
 * permissions, sections, routes and pages all existed. `navigationGroups`
 * and `navigation` are now one file and one test apart.
 */
export const navigationGroups: Array<{
  id: string;
  labelKey: "navHome" | "navAccounts" | "navOrganizations" | "navAccess" | "navContent" | "navLearning" | "navAi" | "navOps" | "navSystem";
  keys: Array<NavItem["key"]>;
}> = [
  { id: "home", labelKey: "navHome", keys: ["overview", "insights"] },
  { id: "accounts", labelKey: "navAccounts", keys: ["users", "admins"] },
  {
    id: "organizations",
    labelKey: "navOrganizations",
    keys: ["organizations", "classes", "studentPerformance", "supervisors", "invitations", "joinRequests"]
  },
  { id: "access", labelKey: "navAccess", keys: ["roles"] },
  { id: "content", labelKey: "navContent", keys: ["education", "sources", "classLibrary"] },
  { id: "learning", labelKey: "navLearning", keys: ["studyPlans", "quizzes"] },
  { id: "ai", labelKey: "navAi", keys: ["aiUsage", "aiJobs", "aiFeedback", "aiResults"] },
  { id: "ops", labelKey: "navOps", keys: ["subscriptions", "support", "auditLogs"] },
  { id: "system", labelKey: "navSystem", keys: ["system"] }
];

/**
 * Whether a navigation item is reachable for the signed-in admin.
 *
 * Mirrors AdminProvider's `can(permission, section)` rule exactly:
 * - no loaded profile: closed;
 * - superuser: open;
 * - a named permission is decisive;
 * - otherwise a named section decides (an absent section is closed);
 * - an item carrying neither `permission` nor `section` is open to every
 *   signed-in admin, preserving the historic `can(undefined, undefined)`
 *   behavior. Every shipped navigation item now declares both fields (the
 *   contract test enforces it), so no menu entry relies on that fallback.
 */
export function canAccessNavItem(
  admin: AdminMe | null | undefined,
  item: Pick<NavItem, "permission" | "section">
): boolean {
  if (!admin) return false;
  if (admin.is_superuser) return true;
  if (item.permission) return admin.permissions.includes(item.permission);
  if (item.section) return Boolean(admin.allowed_sections[item.section]);
  return true;
}

/** Resolve the navigation access rule for a dashboard pathname. */
export function matchNavItem(pathname: string, locale: string): NavItem | undefined {
  const base = `/${locale}`;
  const normalized = pathname.replace(/\/+$/, "") || base;

  if (normalized === base) {
    return navigation.find((item) => item.href === "");
  }

  const matches = navigation
    .filter((item) => item.href)
    .map((item) => ({ item, full: `${base}${item.href}` }))
    .filter(({ full }) => normalized === full || normalized.startsWith(`${full}/`))
    .sort((a, b) => b.full.length - a.full.length);

  return matches[0]?.item;
}
