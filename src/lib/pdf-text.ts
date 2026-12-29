import { MAX_PAGES, MAX_PDF, tidy } from "./contract";

// Reads the text of a PDF in the visitor's browser with Mozilla's PDF.js. The file is not uploaded. The library is loaded only when a file is chosen.

export async function pdfPages(file: File): Promise<string[]> {
  if (file.size > MAX_PDF) throw new Error("That file is too large. Please use one under 40 MB, or paste the text.");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise.catch((e: unknown) => { throw new Error((e as { name?: string } | null)?.name === "PasswordException" ? "That PDF is locked with a password. Save an unlocked copy, or paste the text." : "That file could not be opened as a PDF."); });
    if (doc.numPages > MAX_PAGES) throw new Error(`That PDF has more than ${MAX_PAGES} pages. Please use a shorter one, or paste the part you need.`);
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i), { items } = await page.getTextContent();
      pages.push(tidy(items.map((t) => ("str" in t ? t.str + (t.hasEOL ? "\n" : "") : "")).join("")));
      page.cleanup();
    }
    // A scan has pictures of pages and almost no text.
    if (pages.join("").length < 100 * pages.length) throw new Error("That PDF looks like a scan: there is little or no text in it. Please use a version with real text, or paste the text.");
    return pages;
  } finally { await task.destroy(); }
}
