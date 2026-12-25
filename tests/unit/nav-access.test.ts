import { describe, expect, it } from "vitest";
import { canAccessNavItem, matchNavItem, navigation } from "@/lib/navigation";
import type { AdminMe } from "@/types/api";

function admin(overrides: Partial<AdminMe> = {}): AdminMe {
  return {
    id: 1,
    email: "operator@example.com",
    full_name: "Operator",
    role: "staff",
    roles: [],
    permissions: [],
    is_superuser: false,
    is_staff: true,
    allowed_sections: {},
    allowed_apps: [],
    ...overrides
  };
}

/**
 * The rule mirrors AdminProvider.can(permission, section) exactly, including
 * the legacy `can(undefined, undefined) === true` case for nav items that
 * carry no permission/section metadata.
 */
describe("canAccessNavItem", () => {
  it("closes navigation when no admin profile is loaded", () => {
    expect(canAccessNavItem(null, { permission: "users.view", section: "users" })).toBe(false);
    expect(canAccessNavItem(undefined, {})).toBe(false);
  });

  it("keeps an item without metadata reachable for any signed-in admin (can(undefined, undefined) behavior)", () => {
    expect(canAccessNavItem(admin(), {})).toBe(true);
    expect(canAccessNavItem(admin(), { permission: undefined, section: undefined })).toBe(true);
  });

  it("checks only the permission when an item names one", () => {
    const withPermission = admin({ permissions: ["users.view"] });
    expect(canAccessNavItem(withPermission, { permission: "users.view" })).toBe(true);
    expect(canAccessNavItem(withPermission, { permission: "users.create" })).toBe(false);
  });

  it("checks only the section when an item names a section and no permission", () => {
    const withSection = admin({ allowed_sections: { users: true, roles: false } });
    expect(canAccessNavItem(withSection, { section: "users" })).toBe(true);
    expect(canAccessNavItem(withSection, { section: "roles" })).toBe(false);
    expect(canAccessNavItem(withSection, { section: "unknown" })).toBe(false);
  });

  it("treats a named permission as decisive when an item carries both", () => {
    const permitted = admin({ permissions: ["users.view"], allowed_sections: { users: false } });
    expect(canAccessNavItem(permitted, { permission: "users.view", section: "users" })).toBe(true);

    const sectionOnly = admin({ permissions: [], allowed_sections: { users: true } });
    expect(canAccessNavItem(sectionOnly, { permission: "users.view", section: "users" })).toBe(false);

    const both = admin({ permissions: ["users.view"], allowed_sections: { users: true } });
    expect(canAccessNavItem(both, { permission: "users.view", section: "users" })).toBe(true);
  });

  it("denies a missing entitlement to a regular admin but allows a superuser", () => {
    const plain = admin();
    expect(canAccessNavItem(plain, { permission: "system.health", section: "system" })).toBe(false);
    expect(canAccessNavItem(admin({ is_superuser: true }), { permission: "system.health", section: "system" })).toBe(
      true
    );
    expect(canAccessNavItem(admin({ is_superuser: true }), {})).toBe(true);
  });
});

describe("every shipped navigation item after the metadata backfill", () => {
  const reachableKeys = (profile: AdminMe) =>
    navigation.filter((item) => canAccessNavItem(profile, item)).map((item) => item.key);

  it("closes every menu entry for an admin with no grants", () => {
    expect(reachableKeys(admin())).toEqual([]);
  });

  it("opens every menu entry for a superuser even with empty grants", () => {
    const superAdmin = admin({ is_superuser: true, permissions: [], allowed_sections: {} });
    expect(reachableKeys(superAdmin)).toEqual(navigation.map((item) => item.key));
  });

  it("shows classLibrary only to an admin holding library.view", () => {
    const none = admin({ allowed_sections: { library: false } });
    const manager = admin({ permissions: ["library.view"], allowed_sections: { library: true } });
    expect(reachableKeys(none)).not.toContain("classLibrary");
    expect(reachableKeys(manager)).toEqual(["classLibrary"]);
  });

  it("gates sources, study plans, quizzes and support on their view permissions", () => {
    expect(reachableKeys(admin({ permissions: ["sources.view"] }))).toEqual(["sources"]);
    expect(reachableKeys(admin({ permissions: ["study_plans.view"] }))).toEqual(["studyPlans"]);
    expect(reachableKeys(admin({ permissions: ["quizzes.view"] }))).toEqual(["quizzes"]);
    expect(reachableKeys(admin({ permissions: ["support.view"] }))).toEqual(["support"]);
  });

  it("separates AI feedback (ai_feedback.view) from AI jobs and results (ai_jobs.view)", () => {
    const jobsAdmin = admin({ permissions: ["ai_jobs.view"], allowed_sections: { ai: true } });
    expect(reachableKeys(jobsAdmin)).toEqual(["aiJobs", "aiResults"]);

    const feedbackAdmin = admin({ permissions: ["ai_feedback.view"], allowed_sections: { ai: true } });
    expect(reachableKeys(feedbackAdmin)).toEqual(["aiFeedback"]);
  });

  it("gates subscriptions on subscriptions.view even when another section is allowed", () => {
    const allowedElsewhere = admin({
      permissions: [],
      allowed_sections: { subscriptions: true, support: true }
    });
    expect(reachableKeys(allowedElsewhere)).toEqual([]);
    expect(reachableKeys(admin({ permissions: ["subscriptions.view"] }))).toEqual(["subscriptions"]);
  });

  it("gates education on the curriculum-stages permission, not the subjects section flag alone", () => {
    const stagesAdmin = admin({
      permissions: ["education_stages.view"],
      allowed_sections: { subjects: true }
    });
    expect(reachableKeys(stagesAdmin)).toEqual(["education"]);

    // A named permission is decisive: holding only the section-gate permission
    // does not pass an item that demands a stricter route permission.
    const subjectOnly = admin({
      permissions: ["subjects.view"],
      allowed_sections: { subjects: true }
    });
    expect(reachableKeys(subjectOnly)).not.toContain("education");
  });

  it("resolves the newly guarded routes through matchNavItem", () => {
    expect(matchNavItem("/ar/education", "ar")?.key).toBe("education");
    expect(matchNavItem("/en/class-library", "en")?.key).toBe("classLibrary");
    expect(matchNavItem("/ar/ai-feedback/12", "ar")?.key).toBe("aiFeedback");
    expect(matchNavItem("/en/ai-results", "en")?.key).toBe("aiResults");
    expect(matchNavItem("/ar/subscriptions", "ar")?.key).toBe("subscriptions");
    expect(matchNavItem("/en/support/7", "en")?.key).toBe("support");
  });
});
