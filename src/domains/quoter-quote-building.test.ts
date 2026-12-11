/**
 * Quote-building request shapes for the Quoter domain (WYREAI-2092, issue #33).
 *
 * These tests drive the real @wyre-technology/node-scalepad client with a
 * mocked global fetch, so they assert the exact HTTP method, path and JSON
 * body that ScalePad's Quoter v1 API receives:
 *   - POST  /v1/quotes/{quote_id}/sections                              (array body)
 *   - POST  /v1/quotes/{quote_id}/sections/{section_id}/line-items      (array body)
 *   - PATCH /v1/quotes/{quote_id}/sections/{section_id}/line-items/{id} (object body)
 *   - POST  /v1/contacts                                                (billing_address object)
 * Nothing here talks to ScalePad, and no test publishes or sends a quote.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ScalePadClient } from "@wyre-technology/node-scalepad";
import { handler } from "./quoter.js";
import { getClient } from "../utils/client.js";

vi.mock("../utils/client.js", () => ({
  getClient: vi.fn(),
}));

const BASE = "https://api.scalepad.com/quoter";

interface Captured {
  method: string;
  url: string;
  body: unknown;
}

let calls: Captured[];
let responses: unknown[];

beforeEach(() => {
  calls = [];
  responses = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init?: { method?: string; body?: string }) => {
      calls.push({
        method: init?.method ?? "GET",
        url: String(url),
        body: init?.body ? JSON.parse(init.body) : undefined,
      });
      const payload = responses.shift() ?? { id: "ok" };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    })
  );
  vi.mocked(getClient).mockResolvedValue(
    new ScalePadClient({ apiKey: "test-key", maxRetries: 0 })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const lineItem = {
  name: "Managed firewall",
  description: "<p>Firewall</p>",
  category: { id: "cat_1" },
  manufacturer: { id: "manu_1" },
  supplier: { id: "sup_1" },
  sku: "FW-100",
  code: "FW",
  quantity_decimal: "3.0000",
  unit_price_decimal: "750.00",
  unit_cost_decimal: "500.00",
  taxable: true,
  discount: { input_type: "amount", input_decimal: "100.00" },
  recurring_interval: "monthly",
};

describe("quoter quote building: request shapes", () => {
  it("create_section sends an ARRAY body for a single name", async () => {
    await handler.handleCall("scalepad_quoter_quotes_create_section", {
      quote_id: "q-1",
      name: "Hardware",
    });

    expect(calls).toEqual([
      { method: "POST", url: `${BASE}/v1/quotes/q-1/sections`, body: [{ name: "Hardware" }] },
    ]);
  });

  it("create_section sends several sections in one array body", async () => {
    await handler.handleCall("scalepad_quoter_quotes_create_section", {
      quote_id: "q-1",
      sections: [{ name: "Hardware" }, { name: "Services" }],
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${BASE}/v1/quotes/q-1/sections`);
    expect(calls[0].body).toEqual([{ name: "Hardware" }, { name: "Services" }]);
  });

  it("create_section rejects missing, empty or ambiguous section input without calling the API", async () => {
    await expect(
      handler.handleCall("scalepad_quoter_quotes_create_section", { quote_id: "q-1" })
    ).rejects.toThrow(/name.*sections/);
    await expect(
      handler.handleCall("scalepad_quoter_quotes_create_section", { quote_id: "q-1", sections: [] })
    ).rejects.toThrow(/at least one/);
    await expect(
      handler.handleCall("scalepad_quoter_quotes_create_section", {
        quote_id: "q-1",
        name: "A",
        sections: [{ name: "B" }],
      })
    ).rejects.toThrow(/either name or sections/);
    expect(calls).toEqual([]);
  });

  it("create_section_line_item POSTs an ARRAY with object refs and decimal strings to the section route", async () => {
    await handler.handleCall("scalepad_quoter_quotes_create_section_line_item", {
      quote_id: "q-1",
      section_id: "s-1",
      ...lineItem,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toBe(`${BASE}/v1/quotes/q-1/sections/s-1/line-items`);
    expect(calls[0].body).toEqual([lineItem]);
    const [sent] = calls[0].body as Array<Record<string, unknown>>;
    // Path parameters never leak into the body.
    expect(sent).not.toHaveProperty("quote_id");
    expect(sent).not.toHaveProperty("section_id");
    expect(typeof sent.quantity_decimal).toBe("string");
    expect(typeof sent.unit_price_decimal).toBe("string");
  });

  it("deprecated line_items_create routes to the section endpoint, never POST /v1/line-items", async () => {
    await handler.handleCall("scalepad_quoter_line_items_create", {
      quote_id: "q-1",
      section_id: "s-1",
      name: "Support",
      category: { id: "cat_2" },
      quantity_decimal: "1",
      unit_price_decimal: "99.00",
    });

    expect(calls).toEqual([
      {
        method: "POST",
        url: `${BASE}/v1/quotes/q-1/sections/s-1/line-items`,
        body: [
          {
            name: "Support",
            category: { id: "cat_2" },
            quantity_decimal: "1",
            unit_price_decimal: "99.00",
          },
        ],
      },
    ]);
    expect(calls.some((c) => c.url.endsWith("/v1/line-items"))).toBe(false);
  });

  it("update_line_item PATCHes a single object (not an array) with the same field shapes", async () => {
    await handler.handleCall("scalepad_quoter_quotes_update_line_item", {
      quote_id: "q-1",
      section_id: "s-1",
      line_item_id: "li-9",
      unit_price_decimal: "800.00",
      manufacturer: null,
      discount: { input_type: "percentage", input_decimal: "10" },
      category: { id: "cat_3" },
    });

    expect(calls).toEqual([
      {
        method: "PATCH",
        url: `${BASE}/v1/quotes/q-1/sections/s-1/line-items/li-9`,
        body: {
          unit_price_decimal: "800.00",
          manufacturer: null,
          discount: { input_type: "percentage", input_decimal: "10" },
          category: { id: "cat_3" },
        },
      },
    ]);
  });

  it("contacts_create sends billing_address as an object plus the required billing fields", async () => {
    const contact = {
      billing_first_name: "Pat",
      billing_last_name: "Example",
      billing_email: "pat@example.test",
      billing_organization: "Example Org",
      billing_address: {
        address_line_1: "1 Test St",
        city: "Austin",
        state_prov_code: "TX",
        postal_code: "78701",
        country_code: "US",
      },
      client: { id: "client-1" },
    };
    await handler.handleCall("scalepad_quoter_contacts_create", contact);

    expect(calls).toEqual([{ method: "POST", url: `${BASE}/v1/contacts`, body: contact }]);
  });

  it("contacts_update passes address objects through as a single-object PATCH", async () => {
    await handler.handleCall("scalepad_quoter_contacts_update", {
      id: "c-1",
      shipping_address: { city: "Dallas", country_code: "US" },
    });

    expect(calls).toEqual([
      {
        method: "PATCH",
        url: `${BASE}/v1/contacts/c-1`,
        body: { shipping_address: { city: "Dallas", country_code: "US" } },
      },
    ]);
  });

  it("quotes_create keeps the email + client_id contact route", async () => {
    await handler.handleCall("scalepad_quoter_quotes_create", {
      contact: { email: "pat@example.test", client_id: "client-1" },
      template_id: "tpl-1",
    });

    expect(calls).toEqual([
      {
        method: "POST",
        url: `${BASE}/v1/quotes`,
        body: { contact: { email: "pat@example.test", client_id: "client-1" }, template_id: "tpl-1" },
      },
    ]);
  });

  it("quotes_create forwards billing_address so an inline-created contact has a country", async () => {
    const body = {
      contact: {
        email: "pat@example.test",
        client_id: "client-1",
        first_name: "Pat",
        last_name: "Example",
      },
      billing_address: { country_code: "US" },
      template_id: "tpl-1",
    };
    await handler.handleCall("scalepad_quoter_quotes_create", body);

    expect(calls).toEqual([{ method: "POST", url: `${BASE}/v1/quotes`, body }]);
  });

  it("builds a draft end to end (create, section, priced line, read back) without publishing", async () => {
    responses = [
      { id: "q-1", draft: true, sections: [] },
      { id: "q-1", draft: true, sections: [{ id: "s-1", name: "Hardware", line_items: null }] },
      {
        id: "q-1",
        draft: true,
        sections: [{ id: "s-1", name: "Hardware", line_items: [{ id: "li-1" }] }],
        totals: { total: "2250.00" },
      },
      { id: "q-1", draft: true, totals: { total: "2250.00" } },
    ];

    await handler.handleCall("scalepad_quoter_quotes_create", {
      contact: { email: "pat@example.test", client_id: "client-1" },
      template_id: "tpl-1",
    });
    const sectionResult = await handler.handleCall("scalepad_quoter_quotes_create_section", {
      quote_id: "q-1",
      name: "Hardware",
    });
    const sectionId = JSON.parse(sectionResult.content[0].text).sections[0].id;
    await handler.handleCall("scalepad_quoter_quotes_create_section_line_item", {
      quote_id: "q-1",
      section_id: sectionId,
      name: "Managed firewall",
      category: { id: "cat_1" },
      quantity_decimal: "3",
      unit_price_decimal: "750.00",
    });
    const readBack = await handler.handleCall("scalepad_quoter_quotes_get", { quote_id: "q-1" });

    expect(calls.map((c) => `${c.method} ${c.url.replace(BASE, "")}`)).toEqual([
      "POST /v1/quotes",
      "POST /v1/quotes/q-1/sections",
      "POST /v1/quotes/q-1/sections/s-1/line-items",
      "GET /v1/quotes/q-1",
    ]);
    expect(JSON.parse(readBack.content[0].text).totals.total).toBe("2250.00");
    expect(calls.some((c) => /publish|send/.test(c.url))).toBe(false);
  });
});

describe("quoter quote building: tool schemas", () => {
  const byName = new Map(handler.getTools().map((t) => [t.name, t]));
  const schema = (name: string) => {
    const tool = byName.get(name);
    if (!tool) throw new Error(`missing tool ${name}`);
    return tool.inputSchema as {
      required?: string[];
      properties: Record<string, Record<string, unknown>>;
    };
  };

  it.each([
    "scalepad_quoter_quotes_create_section_line_item",
    "scalepad_quoter_line_items_create",
  ])("%s requires section_id, category, quantity_decimal and unit_price_decimal", (name) => {
    const s = schema(name);
    for (const field of ["quote_id", "section_id", "name", "category", "quantity_decimal", "unit_price_decimal"]) {
      expect(s.required).toContain(field);
    }
    expect(s.properties.quantity_decimal.type).toBe("string");
    expect(s.properties.unit_price_decimal.type).toBe("string");
  });

  it.each([
    "scalepad_quoter_quotes_create_section_line_item",
    "scalepad_quoter_quotes_update_line_item",
  ])("%s models category/manufacturer/supplier as {id} objects and discount/recurring per the API", (name) => {
    const p = schema(name).properties;
    for (const ref of ["category", "manufacturer", "supplier"]) {
      expect(JSON.stringify(p[ref].type)).toContain("object");
      expect(p[ref].required).toEqual(["id"]);
    }
    expect(p.discount.required).toEqual(["input_type", "input_decimal"]);
    expect(p.recurring_interval.enum).toEqual(["monthly", "quarterly", "semi_annual", "annual", null]);
    expect(p).toHaveProperty("unit_price_decimal");
    expect(p).toHaveProperty("quantity_decimal");
  });

  it("create_section accepts name or sections and requires only quote_id", () => {
    const s = schema("scalepad_quoter_quotes_create_section");
    expect(s.required).toEqual(["quote_id"]);
    expect(s.properties.sections.type).toBe("array");
  });

  it("contacts_create requires the billing fields and declares address objects", () => {
    const s = schema("scalepad_quoter_contacts_create");
    expect(s.required).toEqual([
      "billing_first_name",
      "billing_last_name",
      "billing_email",
      "billing_organization",
      "billing_address",
    ]);
    expect(s.properties.billing_address.type).toBe("object");
    expect(s.properties.billing_address.required).toEqual(["country_code"]);
    expect(s.properties.shipping_address.type).toBe("object");
  });

  it("quotes_create documents the email + client_id contact and the build order", () => {
    const tool = byName.get("scalepad_quoter_quotes_create");
    const s = schema("scalepad_quoter_quotes_create");
    expect(s.properties.contact.required).toEqual(["email"]);
    expect(tool?.description).toMatch(/client_id/);
    expect(tool?.description).toMatch(/create_section.*create_section_line_item.*publish/s);
  });

  it("quotes_create declares an optional billing_address object", () => {
    const s = schema("scalepad_quoter_quotes_create");
    expect(s.properties.billing_address.type).toBe("object");
    expect(s.required).not.toContain("billing_address");
    expect(byName.get("scalepad_quoter_quotes_create")?.description).toMatch(/billing_address with country_code/);
  });

  it("section tools tell callers to read sections[].id and pass it as section_id", () => {
    for (const name of [
      "scalepad_quoter_quotes_create",
      "scalepad_quoter_quotes_create_section",
      "scalepad_quoter_quotes_create_section_line_item",
    ]) {
      const desc = byName.get(name)?.description ?? "";
      expect(desc).toMatch(/sections\[\](\.id)?/);
      expect(desc).not.toMatch(/read each new section_id|section's section_id/);
    }
    expect(byName.get("scalepad_quoter_quotes_create_section")?.description).toMatch(
      /id from sections\[\].*pass that value as section_id/
    );
  });

  it("contacts_get does not promise a lookup from a null id", () => {
    const desc = byName.get("scalepad_quoter_contacts_get")?.description ?? "";
    expect(desc).toMatch(/existing contact ID/);
    expect(desc).toMatch(/id: null/);
    expect(byName.get("scalepad_quoter_contacts_list")?.description).toMatch(
      /cannot look up a contact from a null id/
    );
  });

  it("contacts_list explains null ids and the billing_email + client lookup", () => {
    const desc = byName.get("scalepad_quoter_contacts_list")?.description ?? "";
    expect(desc).toMatch(/id: null/);
    expect(desc).toMatch(/filter_billing_email/);
  });

  it("deprecated line_items_create says so", () => {
    expect(byName.get("scalepad_quoter_line_items_create")?.description).toMatch(/DEPRECATED/);
  });
});
