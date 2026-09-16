"use client";

/**
 * Browser-only document parsing — files never leave the device as raw bytes.
 * Parsed text is sent as plain text to /api/extract (never multipart).
 * Ported from Wecord's on-device ingest.
 */

export interface ClientParsedDocument {
  name: string;
  text: string;
  warnings: string[];
}

const TEXT_EXT = /\.(md|markdown|txt|text|csv|log|json)$/i;
const PDF_EXT = /\.pdf$/i;
const DOCX_EXT = /\.(docx|doc)$/i;
const TRANSCRIPT_EXT = /\.(vtt|srt)$/i;
const HTML_EXT = /\.(html|htm)$/i;
const EML_EXT = /\.eml$/i;

export const ACCEPT = ".pdf,.docx,.doc,.txt,.md,.markdown,.html,.htm,.csv,.json,.eml,.vtt,.srt";

export function isSupportedFileName(name: string): boolean {
  return (
    TEXT_EXT.test(name) ||
    PDF_EXT.test(name) ||
    DOCX_EXT.test(name) ||
    TRANSCRIPT_EXT.test(name) ||
    HTML_EXT.test(name) ||
    EML_EXT.test(name)
  );
}

export async function parseDocumentFile(file: File): Promise<ClientParsedDocument> {
  const warnings: string[] = [];
  const name = file.name;

  if (TEXT_EXT.test(name)) {
    return { name, text: await file.text(), warnings };
  }

  if (TRANSCRIPT_EXT.test(name)) {
    return { name, text: stripTranscript(await file.text()), warnings };
  }

  if (HTML_EXT.test(name)) {
    return { name, text: stripHtml(await file.text()), warnings };
  }

  if (EML_EXT.test(name)) {
    return { name, text: extractEmlBody(await file.text()), warnings };
  }

  if (PDF_EXT.test(name)) {
    const text = await parsePdfBrowser(await file.arrayBuffer());
    if (!text.trim()) {
      warnings.push("PDF appears empty or scanned — export a text version or paste the notes.");
    }
    return { name, text, warnings };
  }

  if (DOCX_EXT.test(name)) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return { name, text: result.value ?? "", warnings };
  }

  throw new Error(`${name}: unsupported format. Use PDF, Word, Markdown or plain text.`);
}

async function parsePdfBrowser(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  }
  const doc = await pdfjs.getDocument({ data }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    parts.push(
      content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" "),
    );
  }
  return parts.join("\n\n").trim();
}

function stripTranscript(raw: string): string {
  return raw
    .replace(/^WEBVTT[\s\S]*?\n\n/m, "")
    .replace(/\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[.,]\d{3}/g, "")
    .replace(/^\d+\s*$/gm, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extractEmlBody(raw: string): string {
  const plainMatch = raw.match(/Content-Type:\s*text\/plain[\s\S]*?\n\n([\s\S]*?)(?=\n--|\nContent-Type:|$)/i);
  if (plainMatch?.[1]) return plainMatch[1].trim();
  const parts = raw.split(/\r?\n\r?\n/);
  if (parts.length > 1) return parts.slice(1).join("\n\n").trim();
  return raw.trim();
}
