import { afterEach, describe, expect, it } from "vitest";
import { signedInSeparately } from "@/lib/tenant";

const sites = [
  { name: "home", hosts: ["global.example.org"] },
  { name: "bay", hosts: ["bay.example.org", "localhost"] },
  { name: "own", hosts: ["hikers.example.net"] },
];

describe("one sign-in for every site", () => {
  afterEach(() => { delete process.env.COOKIE_DOMAIN; });

  it("covers the sites under the shared domain and names the ones outside it", () => {
    process.env.COOKIE_DOMAIN = ".example.org";
    expect(signedInSeparately(sites).map((s) => s.name)).toEqual(["own"]);
    expect(signedInSeparately([{ hosts: ["notexample.org"] }, { hosts: ["example.org"] }])).toEqual([{ hosts: ["notexample.org"] }]);
  });

  it("covers none when the shared domain is not set, and a single site needs none", () => {
    expect(signedInSeparately(sites).map((s) => s.name)).toEqual(["home", "bay", "own"]);
    expect(signedInSeparately(sites.slice(0, 1))).toEqual([]);
  });
});
