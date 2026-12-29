import test from "node:test";
import assert from "node:assert/strict";
import { can } from "../src/lib/permissions";

test("RBAC matrix: admin has full access", () => {
  assert.equal(can("admin", "settings:manage"), true);
  assert.equal(can("admin", "loans:disburse"), true);
  assert.equal(can("admin", "erp:expenses"), true);
  assert.equal(can("admin", "automations:manage"), true);
});

test("RBAC matrix: caja can disburse and manage treasury but not approve leads or manage settings", () => {
  assert.equal(can("caja", "loans:disburse"), true);
  assert.equal(can("caja", "payments:verify"), true);
  assert.equal(can("caja", "erp:treasury"), true);
  assert.equal(can("caja", "leads:approve"), false);
  assert.equal(can("caja", "settings:manage"), false);
});

test("RBAC matrix: asesor cannot disburse loans, verify payments, or manage automations", () => {
  assert.equal(can("asesor", "leads:read"), true);
  assert.equal(can("asesor", "leads:write"), true);
  assert.equal(can("asesor", "loans:disburse"), false);
  assert.equal(can("asesor", "payments:verify"), false);
  assert.equal(can("asesor", "automations:manage"), false);
});

test("RBAC matrix: unknown role has zero permissions", () => {
  assert.equal(can("desconocido", "leads:read"), false);
  assert.equal(can("", "reports:read"), false);
});
