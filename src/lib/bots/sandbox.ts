/**
 * A bot's computer.
 *
 * An E2B sandbox: a real Linux box with a shell and a filesystem, isolated
 * from this app and its database. One per run, created on first use rather
 * than on every run, so a bot that never touches a file never pays for a
 * machine.
 *
 * A run paused for approval is resumed by a later request, in a different
 * process, so the sandbox id is written to the run row and reconnected to.
 * Without that, an approved command would land in a fresh machine that had
 * never seen the work leading up to it.
 */

import { Sandbox } from "e2b";
import { describe } from "../errors";

/** Long enough for real work, short enough that a forgotten box stops billing. */
export const SANDBOX_TIMEOUT_MS = 10 * 60_000;
/** A single command cannot hold the whole run hostage. */
export const COMMAND_TIMEOUT_MS = 60_000;
/** Tool output goes into a prompt, so it has to stay a sensible size. */
export const MAX_OUTPUT_CHARS = 12_000;
export const MAX_FILE_CHARS = 20_000;

export const apiKey = () => process.env.E2B_API_KEY?.trim() || "";
export const sandboxAvailable = () => apiKey().length > 0;

export interface SandboxHandle {
  /** Creates the box, or reconnects to this run's existing one. */
  get(): Promise<Sandbox>;
  /** The id once there is one, for writing onto the run. */
  id(): string | null;
  /** Kill it, or leave it running for whoever resumes this run. */
  release(keepAlive: boolean): Promise<void>;
}

export function sandboxHandle(opts: {
  existingId: string | null;
  /** Called once, when a box is first created, so the run row can remember it. */
  onCreated: (sandboxId: string) => Promise<void>;
}): SandboxHandle {
  let sandbox: Sandbox | null = null;
  let sandboxId = opts.existingId;
  let opening: Promise<Sandbox> | null = null;

  const open = async (): Promise<Sandbox> => {
    const key = apiKey();
    if (!key) throw new Error("No E2B_API_KEY on this deployment, so bots have no computer.");

    if (sandboxId) {
      try {
        const existing = await Sandbox.connect(sandboxId, { apiKey: key });
        // The pause may have eaten most of the clock; give the rest of the run
        // a full window rather than a few seconds.
        await existing.setTimeout(SANDBOX_TIMEOUT_MS);
        return existing;
      } catch (err) {
        // Expired or killed while the run was waiting on a person. A fresh box
        // is better than a dead run, and the bot is told the state is gone.
        console.warn("[bot] sandbox %s could not be reopened: %s", sandboxId, describe(err));
        sandboxId = null;
      }
    }

    const created = await Sandbox.create({ apiKey: key, timeoutMs: SANDBOX_TIMEOUT_MS });
    sandboxId = created.sandboxId;
    await opts.onCreated(created.sandboxId);
    return created;
  };

  return {
    async get() {
      if (sandbox) return sandbox;
      // Two tool calls in one step must not race into two machines.
      opening ??= open();
      sandbox = await opening;
      return sandbox;
    },
    id: () => sandboxId,
    async release(keepAlive: boolean) {
      if (!sandbox) return;
      try {
        if (keepAlive) await sandbox.setTimeout(SANDBOX_TIMEOUT_MS);
        else await sandbox.kill();
      } catch (err) {
        console.warn("[bot] could not release sandbox: %s", describe(err));
      }
      sandbox = null;
      opening = null;
    },
  };
}

/* ── The work itself ──────────────────────────────────────────────────── */

export async function runCommand(sandbox: Sandbox, command: string, cwd?: string) {
  const result = await sandbox.commands.run(command, {
    timeoutMs: COMMAND_TIMEOUT_MS,
    ...(cwd ? { cwd } : {}),
  });
  return {
    exit_code: result.exitCode,
    stdout: clip(result.stdout, MAX_OUTPUT_CHARS),
    stderr: clip(result.stderr, MAX_OUTPUT_CHARS),
    ...(result.error ? { error: clip(result.error, 400) } : {}),
  };
}

export async function readFile(sandbox: Sandbox, path: string) {
  const text = await sandbox.files.read(path);
  return { path, truncated: text.length > MAX_FILE_CHARS, content: clip(text, MAX_FILE_CHARS) };
}

export async function writeFile(sandbox: Sandbox, path: string, content: string) {
  await sandbox.files.write(path, content);
  return { path, bytes: Buffer.byteLength(content, "utf8"), written: true };
}

export async function listFiles(sandbox: Sandbox, path: string) {
  const entries = await sandbox.files.list(path);
  return {
    path,
    entries: entries.slice(0, 200).map((e) => ({ name: e.name, type: e.type })),
    truncated: entries.length > 200,
  };
}

function clip(s: string, max: number) {
  const t = s ?? "";
  return t.length <= max ? t : `${t.slice(0, max)}\n…[truncated at ${max} characters]`;
}
