import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSearch,
  searchItems,
  highlightParts,
  type SearchItem,
} from "../src/lib/admin/search-model.ts";
import {
  bookingSearchItem,
  customerSearchItems,
} from "../src/lib/admin/search-records.ts";
import type { Booking, Data } from "../src/lib/admin/model.ts";
const rows: SearchItem[] = [
  {
    id: "a",
    label: "André Shaughnessy",
    detail: "+1 (604) 358-2358",
    fields: [
      "2789 Shaughnessy St",
      "andré@example.com",
      "67560f6d-1234-4444-8888-123456789000",
    ],
  },
  { id: "b", label: "Anne Smith", fields: ["6045550100"] },
  { id: "c", label: "André Shaughnessy", archived: true },
];
for (const query of [
  "andRE",
  "  André   Shaughnessy ",
  "shaughnesy",
  "shaughnssy",
  "shaugnhessy",
  "604 358",
  "6043582358",
  "+1 (604) 358-2358",
  "#67560F6D",
  "2789 shaughnesy",
])
  test("forgiving match: " + query, () =>
    assert.equal(searchItems(rows, query)[0].id, "a"),
  );
test("substring matching, token order, short terms do not fuzzy match, numeric exactness", () => {
  assert.equal(normalizeSearch("  ÉCOLE   Straße "), "ecole straße");
  assert.equal(searchItems(rows, "nessy andre")[0].id, "a");
  assert.equal(searchItems(rows, "sx").length, 0);
  assert.equal(searchItems(rows, "6043582359").length, 0);
  assert.equal(searchItems(rows, "unrelated").length, 0);
  assert.equal(searchItems(rows, "an").at(-1)?.id, "c");
});
test("highlights retain original accented text and phone formatting", () => {
  for (const [text, query] of [
    ["André", "andre"],
    ["+1 (604) 358-2358", "604358"],
    ["Shaughnessy", "shaughnesy"],
  ]) {
    const parts = highlightParts(text, query);
    assert.equal(parts.map((p) => p.text).join(""), text);
    assert(parts.some((p) => p.match));
  }
  assert.equal(
    highlightParts("<img src=x onerror=alert(1)>", "img")
      .map((p) => p.text)
      .join(""),
    "<img src=x onerror=alert(1)>",
  );
});
test("booking fields cover ref, unit/city, ISO date and email; CRM addresses include saved places", () => {
  const b = {
    id: "67560f6d-1111-4444-8888-000000000001",
    customer_name: "Alex",
    customer_phone: "+16043582358",
    customer_email: "alex@example.com",
    address: "2789 Shaughnessy St",
    unit: "1205",
    city: "Port Coquitlam",
    visit_date: "2026-12-17",
    visit_time: "Midday",
    items: [{ svcName: "House cleaning", price: 205 }],
    kind: "booking",
    status: "confirmed",
    created_at: "2026-12-01",
    total: 205,
  } as Booking;
  const item = bookingSearchItem(b);
  for (const q of ["#67560f6d", "1205 coquitlam", "2026-12-17", "alex@example"])
    assert.equal(searchItems([item], q).length, 1);
  const data = {
    bookings: [b],
    customers: [],
    staff: [],
    places: [],
    details: [],
  } as Data;
  assert.equal(searchItems(customerSearchItems(data), "shaughnesy").length, 1);
  assert.equal(
    customerSearchItems({
      ...data,
      bookings: [{ ...b, archived_at: "2026-12-04" }],
    }).length,
    0,
  );
  assert.equal(
    customerSearchItems(
      { ...data, bookings: [{ ...b, archived_at: "2026-12-04" }] },
      true,
    ).length,
    1,
  );
});

test("references do not fuzzy-match neighboring booking IDs", () => {
  assert.deepEqual(
    searchItems(
      [
        { id: "one", label: "#67560F6D" },
        { id: "two", label: "#67560F6E" },
      ],
      "#67560f6d",
    ).map((i) => i.id),
    ["one"],
  );
});
