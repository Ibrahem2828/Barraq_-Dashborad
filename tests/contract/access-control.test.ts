import { describe, expect, it } from "vitest";
import { navigation } from "@/lib/navigation";

/**
 * Access-control coherence between this dashboard and the API.
 *
 * `allowed_sections` is keyed by the backend's own section identifiers
 * (`SECTION_PERMISSIONS` in `apps/admin_dashboard/services.py`). A nav item
 * naming a key that does not exist there resolves to `undefined`, which is
 * falsy, so the item silently disappears for every non-superuser admin —
 * which is exactly what happened to education (`subjects`), study plans
 * (`study_plans` vs `study`) and audit logs (`audit` vs `audit_logs`).
 *
 * Hiding a nav item is never the security mechanism: the backend denies the
 * endpoint independently. This guards the *coherence* of the two.
 */

/** Mirrors SECTION_PERMISSIONS in apps/admin_dashboard/services.py. */
const BACKEND_SECTIONS = new Set([
  "dashboard",
  "users",
  "admins",
  "roles",
  "students",
  "library",
  "class_work",
  "journey",
  "knowledge",
  "organizations",
  "classes",
  "join_requests",
  "invitations",
  "subjects",
  "sources",
  "collections",
  "study",
  "quizzes",
  "character_interactions",
  "analytics",
  "ai",
  "support",
  "subscriptions",
  "subscription_plans",
  "audit_logs",
  "system",
]);

/** The permission each backend section is gated on, same source. */
const SECTION_PERMISSION: Record<string, string> = {
  dashboard: "dashboard.view",
  users: "users.view",
  admins: "admins.view",
  roles: "roles.view",
  students: "students.view",
  library: "library.view",
  class_work: "class_work.view",
  journey: "journey.view",
  knowledge: "knowledge.view",
  organizations: "organizations.view",
  classes: "classes.view",
  join_requests: "join_requests.view",
  invitations: "invitations.view",
  subjects: "subjects.view",
  sources: "sources.view",
  collections: "collections.view",
  study: "study_plans.view",
  quizzes: "quizzes.view",
  character_interactions: "character_interactions.view",
  analytics: "analytics.view",
  ai: "ai_jobs.view",
  support: "support.view",
  subscriptions: "subscriptions.view",
  subscription_plans: "subscription_plans.view",
  audit_logs: "audit_logs.view",
  system: "system.view",
};

/**
 * Permissions the backend's admin views require that are not a section gate
 * in SECTION_PERMISSIONS (verified against DEFAULT_PERMISSIONS and the
 * viewsets' `get_required_permission` / `required_permission`):
 * - `system.health`: SystemHealthView.
 * - `ai_feedback.view`: AdminAIFeedbackViewSet (the `ai` section only gates
 *   on `ai_jobs.view`).
 * - `education_stages.view`: AdminEducationStageViewSet (curriculum lives
 *   under the `subjects` section; there is no `education_stages` section).
 */
const NON_SECTION_GATE_PERMISSIONS = new Set([
  "system.health",
  "ai_feedback.view",
  "education_stages.view",
]);

/**
 * Items whose page route is gated on a permission outside their section's
 * prefix, with the family that permission legitimately belongs to:
 * - `system` is gated on `system.view` but its page reads health
 *   (`system.health`), so it asks for the stricter permission.
 * - `education` lands on the curriculum stages tab
 *   (`education_stages.view`) while its backend section is `subjects`.
 * - `aiFeedback` reads AdminAIFeedbackViewSet (`ai_feedback.view`) while the
 *   `ai` section gate is `ai_jobs.view`.
 */
const CROSS_FAMILY_FAMILY: Record<string, string> = {
  system: "system",
  education: "education_stages",
  aiFeedback: "ai_feedback",
};

/** The route permission each navigation item must carry, pinned to the view that serves its landing tab. */
const EXPECTED_NAV_ACCESS: Record<string, { permission: string; section: string }> = {
  overview: { permission: "dashboard.view", section: "dashboard" },
  insights: { permission: "analytics.view", section: "analytics" },
  aiUsage: { permission: "analytics.view", section: "analytics" },
  users: { permission: "users.view", section: "users" },
  studentPerformance: { permission: "students.view", section: "students" },
  organizations: { permission: "organizations.view", section: "organizations" },
  classes: { permission: "classes.view", section: "classes" },
  joinRequests: { permission: "join_requests.view", section: "join_requests" },
  supervisors: { permission: "admins.view", section: "admins" },
  invitations: { permission: "invitations.view", section: "invitations" },
  admins: { permission: "admins.view", section: "admins" },
  roles: { permission: "roles.view", section: "roles" },
  // AdminEducationStageViewSet -> education_stages.view; section `subjects`.
  education: { permission: "education_stages.view", section: "subjects" },
  // AdminSourceViewSet -> sources.view.
  sources: { permission: "sources.view", section: "sources" },
  // library_api -> library.view.
  classLibrary: { permission: "library.view", section: "library" },
  // AdminStudyPlanViewSet -> study_plans.view; section `study`.
  studyPlans: { permission: "study_plans.view", section: "study" },
  // AdminQuizViewSet -> quizzes.view (quiz attempts require quiz_attempts.view).
  quizzes: { permission: "quizzes.view", section: "quizzes" },
  // AdminAIJobViewSet -> ai_jobs.view; section `ai`.
  aiJobs: { permission: "ai_jobs.view", section: "ai" },
  // AdminAIFeedbackViewSet -> ai_feedback.view; section `ai`.
  aiFeedback: { permission: "ai_feedback.view", section: "ai" },
  // AdminAIResultMixin (recommendations/summaries/transcriptions) -> ai_jobs.view.
  aiResults: { permission: "ai_jobs.view", section: "ai" },
  // AdminUserSubscriptionViewSet list -> subscriptions.view.
  subscriptions: { permission: "subscriptions.view", section: "subscriptions" },
  // AdminSupportTicketViewSet -> support.view.
  support: { permission: "support.view", section: "support" },
  auditLogs: { permission: "audit_logs.view", section: "audit_logs" },
  // SystemHealthView -> system.health (stricter than the section's system.view).
  system: { permission: "system.health", section: "system" },
};

const backendVocabulary = new Set([
  ...Object.values(SECTION_PERMISSION),
  ...NON_SECTION_GATE_PERMISSIONS,
]);

describe("navigation access rules", () => {
  it("has navigation entries to check", () => {
    expect(navigation.length).toBeGreaterThan(5);
  });

  it("declares explicit permission and section metadata on every navigation item", () => {
    const missing = navigation
      .filter((item) => !item.permission || !item.section)
      .map((item) => item.key);
    expect(missing).toEqual([]);
  });

  it("pins every navigation item to the backend route permission that serves it", () => {
    for (const item of navigation) {
      expect(
        { permission: item.permission, section: item.section },
        `${item.key} access metadata`,
      ).toEqual(EXPECTED_NAV_ACCESS[item.key]);
    }
    expect(Object.keys(EXPECTED_NAV_ACCESS).sort()).toEqual(navigation.map((item) => item.key).sort());
  });

  it.each(navigation.filter((item) => item.section))(
    "$key uses a section the backend actually publishes",
    (item) => {
      expect(BACKEND_SECTIONS.has(item.section as string)).toBe(true);
    },
  );

  it.each(navigation.filter((item) => item.permission && item.section))(
    "$key names a permission from its own section's family",
    (item) => {
      // An item may legitimately demand a *stricter* permission than the
      // section gate — `system` is gated on `system.view` but its page reads
      // health, so it asks for `system.health`; `education` lands on the
      // curriculum stages endpoint (`education_stages.view`) under the
      // `subjects` section. What it must never do is name a permission from
      // an unrelated family by accident, which is how `audit.view` on the
      // `audit` section silently matched nothing at all.
      const sectionPermission = SECTION_PERMISSION[item.section as string];
      const family = (code: string) => code.split(".")[0];
      const expectedFamily = CROSS_FAMILY_FAMILY[item.key] ?? family(sectionPermission);
      expect(family(item.permission as string)).toBe(expectedFamily);
    },
  );

  it("never names a permission outside the backend's vocabulary", () => {
    for (const item of navigation) {
      expect(
        backendVocabulary.has(item.permission as string),
        `${item.key} → ${item.permission}`,
      ).toBe(true);
    }
  });

  it("keeps the newly guarded pages on their backend route permissions", () => {
    const byKey = Object.fromEntries(navigation.map((item) => [item.key, item]));
    const newlyGuarded = [
      "education",
      "sources",
      "classLibrary",
      "studyPlans",
      "quizzes",
      "aiJobs",
      "aiFeedback",
      "aiResults",
      "subscriptions",
      "support",
    ] as const;
    for (const key of newlyGuarded) {
      expect(byKey[key]?.permission, key).toBeTruthy();
      expect(byKey[key]?.section, key).toBeTruthy();
    }
    // AI feedback has its own view permission even though its section gates
    // on ai_jobs.view; AI results share ai_jobs.view with AI jobs.
    expect(byKey.aiFeedback?.permission).toBe("ai_feedback.view");
    expect(byKey.aiFeedback?.section).toBe("ai");
    expect(byKey.aiResults?.permission).toBe("ai_jobs.view");
    expect(byKey.classLibrary?.section).toBe("library");
  });
});
