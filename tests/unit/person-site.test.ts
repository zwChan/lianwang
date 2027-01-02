import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SiteError, changedData, publicData, remarksOn, shapeOf, siteHead } from "@/lib/person-site";

describe("a personal site", () => {
  it("hands a page and the public the data without the keys kept private", () => {
    expect(publicData({ name: "Lin", _draft: "not yet", links: [] })).toEqual({ name: "Lin", links: [] });
  });

  it("puts the data into the page so that nothing in it can end the script or start another", () => {
    const head = siteHead({ data: { name: "</script><script>alert(1)</script>", _secret: "x" }, name: "lin", owner: "Lin", updated_at: new Date("2027-01-01T00:00:00Z") }, "notes/a", "https://example.org/u/lin");
    expect(head.match(/<\/script>/g)).toHaveLength(1);
    expect(head).not.toContain("_secret");
    expect(head).toContain('"path":"notes/a"');
  });

  it("changes the data whole or in parts, and refuses what is not an object or is too large", () => {
    const data = { name: "Lin", notes: [{ slug: "a" }], links: [] };
    expect(changedData(data, { set: { line: "Hiker" } })).toMatchObject({ name: "Lin", line: "Hiker" });
    expect(changedData(data, { add: { notes: { slug: "b" } } }).notes).toEqual([{ slug: "b" }, { slug: "a" }]);
    expect(changedData(data, { remove: ["links"] })).not.toHaveProperty("links");
    expect(changedData(data, { data: { name: "New" } })).toEqual({ name: "New" });
    expect(() => changedData(data, { data: ["not", "an", "object"] })).toThrow(SiteError);
    expect(() => changedData(data, { set: { big: "x".repeat(1_000_001) } })).toThrow(/1 MB/);
  });

  it("says what a template makes of the data, as remarks", () => {
    const shape = { name: "text", notes: [{ slug: "text" }] };
    expect(remarksOn({ name: "Lin", notes: [] }, shape)).toEqual([]);
    const remarks = remarksOn({ name: "Lin", notes: "one note", hobby: "hiking", _private: 1 }, shape);
    expect(remarks).toHaveLength(2);
    expect(remarks.join(" ")).toMatch(/"notes" should be a list/);
    expect(remarks.join(" ")).toMatch(/does not draw "hobby"/);
  });

  it("takes the shape of a person's data for a template, and none of its values", () => {
    const shape = shapeOf({ name: "Lin Example", age: 40, notes: [{ title: "My secret plan" }], _private: "x" });
    expect(shape).toEqual({ name: "text", age: "number", notes: [{ title: "text" }] });
    expect(JSON.stringify(shape)).not.toMatch(/Lin|secret/);
  });

  it("ships ready-made templates whose sample fits the shape they describe and which never write data as HTML", () => {
    const dir = join(process.cwd(), "templates", "sites");
    const keys = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));
    expect(keys.sort()).toEqual(["card", "notes", "portfolio"]);
    for (const key of keys) {
      const about = JSON.parse(readFileSync(join(dir, `${key}.json`), "utf8")) as { name: string; purpose: string; shape: Record<string, unknown>; sample: Record<string, unknown> };
      const code = readFileSync(join(dir, `${key}.html`), "utf8");
      expect(about.name && about.purpose, key).toBeTruthy();
      expect(remarksOn(about.sample, about.shape), key).toEqual([]);
      expect(code, key).not.toMatch(/innerHTML|outerHTML|document\.write|insertAdjacentHTML/);
    }
  });
});
