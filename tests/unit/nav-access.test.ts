import { describe, expect, it } from "vitest";
import { canAccessNavItem } from "@/lib/navigation";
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
