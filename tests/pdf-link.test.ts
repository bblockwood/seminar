import { describe, expect, it } from "vitest";
import { looksLikePdf, nameFromUrl, parsePdfUrl, pdfLink, pdfUrlFromHash } from "../src/core/pdf-link";

describe("slides from a web address", () => {
  it("takes https addresses, and puts https in front of a bare one", () => {
    expect(parsePdfUrl(" https://example.org/talks/a.pdf ")?.href).toBe("https://example.org/talks/a.pdf");
    expect(parsePdfUrl("example.org/a.pdf")?.href).toBe("https://example.org/a.pdf");
    expect(parsePdfUrl("https://example.org/a.pdf#page=3")?.href).toBe("https://example.org/a.pdf");
  });

  it("refuses anything else", () => {
    for (const bad of ["", "   ", "http://example.org/a.pdf", "javascript:alert(1)", "file:///etc/passwd", "data:application/pdf;base64,AAAA", "https://user:pw@example.org/a.pdf", "two words.pdf", "slides", "blob:https://example.org/x"])
      expect(parsePdfUrl(bad)).toBeNull();
  });

  it("allows plain http only for this computer itself", () => {
    expect(parsePdfUrl("http://localhost:5173/samples/tour.pdf")?.href).toBe("http://localhost:5173/samples/tour.pdf");
    expect(parsePdfUrl("http://127.0.0.1:8000/a.pdf")).not.toBeNull();
  });

  it("turns a GitHub file page into the file", () => {
    expect(parsePdfUrl("https://github.com/someone/talks/blob/main/slides/a.pdf")?.href).toBe("https://raw.githubusercontent.com/someone/talks/main/slides/a.pdf");
    expect(parsePdfUrl("https://github.com/someone/talks")?.href).toBe("https://github.com/someone/talks");
  });

  it("makes a link that loads the deck, and reads it back", () => {
    const pdf = "https://example.org/my talks/a.pdf?v=2&x=1";
    const link = pdfLink("https://seminar.show/", parsePdfUrl(pdf.replace(" ", "%20"))?.href ?? "");
    expect(link).toBe("https://seminar.show/#pdf=https%3A%2F%2Fexample.org%2Fmy%2520talks%2Fa.pdf%3Fv%3D2%26x%3D1");
    expect(pdfUrlFromHash(new URL(link).hash)?.href).toBe("https://example.org/my%20talks/a.pdf?v=2&x=1");
    expect(pdfLink("https://seminar.show/#pdf=old", "https://example.org/b.pdf")).toBe("https://seminar.show/#pdf=https%3A%2F%2Fexample.org%2Fb.pdf");
  });

  it("ignores a hash that is not such a link, or names an address it will not fetch", () => {
    expect(pdfUrlFromHash("")).toBeNull();
    expect(pdfUrlFromHash("#c=word")).toBeNull();
    expect(pdfUrlFromHash("#pdf=")).toBeNull();
    expect(pdfUrlFromHash("#pdf=javascript%3Aalert(1)")).toBeNull();
    expect(pdfUrlFromHash("#pdf=%E0%A4%A")).toBeNull();
  });

  it("names the talk after the file", () => {
    expect(nameFromUrl(new URL("https://example.org/talks/My%20Talk.pdf"))).toBe("My Talk.pdf");
    expect(nameFromUrl(new URL("https://example.org/"))).toBe("example.org");
  });

  it("knows a PDF by its first bytes", () => {
    const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
    expect(looksLikePdf(bytes("%PDF-1.7\n..."))).toBe(true);
    expect(looksLikePdf(bytes("<!doctype html><title>Not found</title>"))).toBe(false);
    expect(looksLikePdf(new Uint8Array(0))).toBe(false);
  });
});
