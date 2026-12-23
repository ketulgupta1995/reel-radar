import { describe, expect, it } from "vitest";
import { articleUrlIn, cleanArticleUrl, isPrivateAddress, sharedTextIn } from "./articleUrl";

describe("cleanArticleUrl", () => {
  it("keeps http(s) addresses without their #part", () => {
    expect(cleanArticleUrl(" https://example.com/story?id=1#top ")).toBe("https://example.com/story?id=1");
    expect(cleanArticleUrl("http://example.com")).toBe("http://example.com/");
  });

  it("refuses other schemes, credentials, junk and very long addresses", () => {
    for (const bad of ["ftp://example.com/x", "javascript:alert(1)", "file:///etc/passwd", "https://user:pw@example.com/", "not a link", "https://"]) {
      expect(cleanArticleUrl(bad)).toBeNull();
    }
    expect(cleanArticleUrl(`https://example.com/${"a".repeat(2000)}`)).toBeNull();
  });
});

describe("articleUrlIn", () => {
  it("finds the first link in shared text, without trailing punctuation", () => {
    expect(articleUrlIn("Worth reading: https://example.com/a-story. Also http://other.org")).toBe("https://example.com/a-story");
    expect(articleUrlIn("(see https://example.com/x)")).toBe("https://example.com/x");
    expect(articleUrlIn("No link here")).toBeNull();
  });
});

describe("sharedTextIn", () => {
  it("keeps text with its line breaks, without links or a title the text already starts with", () => {
    expect(sharedTextIn("Notes", "One.\n\nTwo https://x.example/a end.")).toBeNull(); // a link and a few words: the page is meant
    const long = "A passage picked on a page. ".repeat(5).trim();
    expect(sharedTextIn("The Page", `"${long}"\n https://x.example/a#:~:text=A`)).toEqual({ title: "The Page", text: `"${long}"` });
    expect(sharedTextIn("One.", "One.\n\nTwo.")).toEqual({ title: "", text: "One.\n\nTwo." });
    expect(sharedTextIn(null, "Just this")).toEqual({ title: "", text: "Just this" });
  });

  it("is null when only a link, or nothing, was shared", () => {
    for (const text of ["https://x.example/a", " ... ", "", null]) expect(sharedTextIn("Title", text)).toBeNull();
  });
});

describe("isPrivateAddress", () => {
  it("flags this machine, private networks, link-local and reserved ranges", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "192.0.0.8", "198.18.0.1", "::1", "::", "fc00::1", "fd12::1", "fe80::1", "ff02::1", "::ffff:127.0.0.1", "64:ff9b::1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  it("lets public addresses through", () => {
    for (const ip of ["93.184.216.34", "172.32.0.1", "100.128.0.1", "8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });
});
