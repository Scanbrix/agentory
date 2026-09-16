import { isSupportedFileName, parseDocumentFile } from "./parseDocument";

const MAX_CHARS = 40_000;

export interface AttachedDoc {
  name: string;
  text: string;
}

export async function ingestFiles(list: FileList | File[]): Promise<{ docs: AttachedDoc[]; warnings: string[] }> {
  const incoming = Array.from(list);
  const warnings: string[] = [];
  const docs: AttachedDoc[] = [];
  for (const file of incoming) {
    if (!isSupportedFileName(file.name)) {
      warnings.push(`${file.name}: use PDF, Word, Markdown or plain text.`);
      continue;
    }
    const parsed = await parseDocumentFile(file);
    warnings.push(...parsed.warnings.map((w) => `${parsed.name}: ${w}`));
    const text = parsed.text.trim();
    if (!text) {
      warnings.push(`${parsed.name}: no text could be read.`);
      continue;
    }
    docs.push({
      name: parsed.name,
      text: text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n\n[truncated]` : text,
    });
  }
  return { docs, warnings };
}

export function composeWithFiles(text: string, files: AttachedDoc[]) {
  const body = text.trim();
  if (!files.length) return body;
  const blocks = files.map((f) => `--- ${f.name} ---\n${f.text}`).join("\n\n");
  if (!body) return `Please read ${files.map((f) => f.name).join(", ")}.\n\n${blocks}`;
  return `${body}\n\n${blocks}`;
}
