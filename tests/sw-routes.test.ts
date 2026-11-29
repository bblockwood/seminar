import { describe, expect, it } from "vitest";
import { classify, staleBins, withoutQuery } from "../src/core/sw-routes";

const id = "0123456789abcdef0123456789abcdef";
const k = (path: string) => classify(path, "/onslide/").kind;

describe("service worker routing", () => {
  it("treats app pages as pages", () => {
    for (const path of ["/onslide/", "/onslide", "/onslide/remote", "/onslide/remote/", "/onslide/presenter/", "/onslide/index.html", "/onslide/some/page/"]) {
      expect(k(path)).toBe("page");
    }
  });

  it("treats hashed bundle files and PDF.js files as assets", () => {
    expect(k("/onslide/assets/index-BQyVypf9.js")).toBe("asset");
    expect(k("/onslide/assets/pdf.worker.min-CIqJB0yW.mjs")).toBe("asset");
    expect(k("/onslide/pdfjs/cmaps/UniJIS-UTF16-H.bcmap")).toBe("asset");
    expect(k("/onslide/pdfjs/wasm/openjpeg.wasm")).toBe("asset");
  });

  it("recognises a deck's two files and nothing else under d/", () => {
    expect(classify(`/onslide/d/${id}/current.json`, "/onslide/")).toEqual({ kind: "current", deckDir: `d/${id}/` });
    expect(classify(`/onslide/d/${id}/0123456789abcdef.bin`, "/onslide/")).toEqual({ kind: "bin", deckDir: `d/${id}/` });
    expect(k(`/onslide/d/${id}/notes.txt`)).toBe("pass");
    expect(k(`/onslide/d/${id}/`)).toBe("pass");
    expect(k("/onslide/d/short/current.json")).toBe("pass");
    expect(k(`/onslide/d/${id}/XYZ.bin`)).toBe("pass");
  });

  it("leaves everything else to the browser", () => {
    expect(k("/onslide/sw.js")).toBe("pass");
    expect(k("/onslide/favicon.ico")).toBe("pass");
    expect(k("/")).toBe("pass");
    expect(k("/research.html")).toBe("pass");
    expect(k("/onslideextra/")).toBe("pass");
  });

  it("works under another base path", () => {
    expect(classify("/", "/").kind).toBe("page");
    expect(classify(`/d/${id}/current.json`, "/").kind).toBe("current");
  });

  it("keys current.json without its cache-buster", () => {
    expect(withoutQuery("https://x.example/onslide/d/a/current.json?t=123")).toBe("https://x.example/onslide/d/a/current.json");
    expect(withoutQuery("https://x.example/onslide/")).toBe("https://x.example/onslide/");
  });

  it("finds a deck's superseded files, and only that deck's", () => {
    const dir = `https://x.example/onslide/d/${id}/`;
    const other = "https://x.example/onslide/d/ffffffffffffffffffffffffffffffff/";
    const cached = [`${dir}current.json`, `${dir}aaaaaaaaaaaaaaaa.bin`, `${dir}bbbbbbbbbbbbbbbb.bin`, `${other}cccccccccccccccc.bin`];
    expect(staleBins(cached, dir, "bbbbbbbbbbbbbbbb.bin")).toEqual([`${dir}aaaaaaaaaaaaaaaa.bin`]);
    expect(staleBins(cached, dir, "aaaaaaaaaaaaaaaa.bin")).toEqual([`${dir}bbbbbbbbbbbbbbbb.bin`]);
  });
});
