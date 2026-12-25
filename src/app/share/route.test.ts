import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const post = async (fields: Record<string, string | File>) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const res = await POST(new NextRequest("http://localhost/share", { method: "POST", body }));
  expect(res.status).toBe(303);
  return res.headers.get("location");
};

describe("a share the service worker didn't take", () => {
  it("passes text on to the planner", async () => {
    expect(await post({ shared_title: "Funny", shared_url: "https://a.test/?x=1", other: "no" })).toBe("http://localhost/todos?shared_title=Funny&shared_url=https%3A%2F%2Fa.test%2F%3Fx%3D1");
  });
  it("asks for a file to be picked in Import, and drops it", async () => {
    expect(await post({ shared_text: "x", files: new File(["%PDF-"], "a.pdf", { type: "application/pdf" }) })).toBe("http://localhost/money/import?shared=0");
    const broken = await POST(new NextRequest("http://localhost/share", { method: "POST", body: "junk", headers: { "Content-Type": "multipart/form-data" } }));
    expect(broken.headers.get("location")).toBe("http://localhost/money/import?shared=0");
  });
  it("opened as a page goes home", () => {
    expect(GET(new NextRequest("http://localhost/share")).headers.get("location")).toBe("http://localhost/");
  });
});
