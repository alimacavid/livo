import test from "node:test";
import assert from "node:assert/strict";
import {
  adminReturnPath,
  adminLoginPath,
} from "../src/lib/admin/auth-routing.ts";
test("admin sign-in preserves the requested page and query", () => {
  const target = "/admin/bookings/detail?id=example";
  assert.equal(adminReturnPath(target), target);
  assert.equal(
    new URL(adminLoginPath(target), "https://test.invalid").searchParams.get(
      "next",
    ),
    target,
  );
});
test("return paths cannot leave admin or redirect to login again", () => {
  for (const path of [
    null,
    "//evil.example/admin",
    "https://evil.example/admin",
    "/admin/../../book",
    "/admin/login?next=/admin",
    "/book",
    "/admin\\evil",
  ])
    assert.equal(adminReturnPath(path), "/admin");
});
