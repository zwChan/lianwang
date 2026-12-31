import { describe, expect, it } from "vitest";
import { linkMentions, mentionedIn } from "@/lib/mentions";

const lin = { id: "11111111-1111-4111-8111-111111111111", name: "林晓彤" };
const park = { id: "22222222-2222-4222-8222-222222222222", name: "David Park" };
const david = { id: "33333333-3333-4333-8333-333333333333", name: "David" };
const twins = [{ id: "44444444-4444-4444-8444-444444444444", name: "王伟" }, { id: "55555555-5555-4555-8555-555555555555", name: "王伟" }];
const me = { id: "66666666-6666-4666-8666-666666666666", name: "我自己" };
const members = [lin, park, david, ...twins, me];
const link = (m: { id: string; name: string }) => `[@${m.name}](/community/members/${m.id})`;

describe("mentions", () => {
  it("links a member's exact name after @, longest name first", () => {
    expect(linkMentions("@林晓彤你周六来吗", members, me.id)).toEqual({ text: `${link(lin)}你周六来吗`, ids: [lin.id] });
    expect(linkMentions("ask @David Park and @David.", members, me.id)).toEqual({ text: `ask ${link(park)} and ${link(david)}.`, ids: [park.id, david.id] });
  });

  it("leaves alone a name nobody has, one two members share, a longer word, and the writer's own", () => {
    for (const text of ["@张三 你好", "@王伟 你好", "@Davidson called", "@我自己", "an email@林.example"]) {
      expect(linkMentions(text, members, me.id), text).toMatchObject({ text: text.includes("@林") ? text : text, ids: [] });
    }
  });

  it("names at most five people, counting those already linked, and never links a name twice over", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `77777777-7777-4777-8777-77777777777${i}`, name: `成员${i}号` }));
    const all = linkMentions(six.map((m) => `@${m.name}`).join(" "), six, me.id);
    expect(all.ids).toHaveLength(5);
    expect(all.text.endsWith("@成员5号")).toBe(true);
    const again = linkMentions(`${link(lin)} 和 @林晓彤`, members, me.id);
    expect(again.ids).toEqual([lin.id]);
    expect(mentionedIn(again.text)).toEqual([lin.id]);
    expect(again.text).toBe(`${link(lin)} 和 ${link(lin)}`);
  });
});
