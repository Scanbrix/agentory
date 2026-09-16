import { describe, expect, it } from "vitest";
import { parseBotMarkdown, toMarkdown } from "../bots/portable";
import type { BotDraft } from "../bots/types";

const bot: BotDraft = {
  name: "Night Watch",
  avatar: "🦉",
  accent: "amber",
  blurb: "Reads the room each morning.",
  instructions: "File a candidate for anything a person actually settled.\nNever invent a reason.",
  model: "kira-3.5-pro",
  tools: ["search_memory", "read_room", "propose_decision"],
  autonomy: "ask",
  max_steps: 6,
  group_id: null,
  schedule: "daily 09:00",
  schedule_task: "Summarise yesterday.",
};

describe("portable bots", () => {
  it("survives a round trip through Markdown", () => {
    const back = parseBotMarkdown(toMarkdown(bot));
    expect(back.error).toBeNull();
    expect(back.warnings).toEqual([]);
    expect(back.bot).toEqual(bot);
  });

  it("reads a hand-written file with a list block", () => {
    const { bot: parsed, error } = parseBotMarkdown(
      ["---", "name: Scout", "tools:", "  - search_memory", "  - read_notes", "---", "", "Find things."].join("\n"),
    );
    expect(error).toBeNull();
    expect(parsed?.tools).toEqual(["search_memory", "read_notes"]);
    expect(parsed?.instructions).toBe("Find things.");
  });

  it("drops a tool this build does not have, and says which", () => {
    const { bot: parsed, warnings } = parseBotMarkdown(
      ["---", "name: Roamer", "tools: [search_memory, launch_missiles]", "---", "Hello."].join("\n"),
    );
    expect(parsed?.tools).toEqual(["search_memory"]);
    expect(warnings.join(" ")).toContain("launch_missiles");
  });

  it("keeps an unreadable schedule out of the bot and warns instead", () => {
    const { bot: parsed, warnings } = parseBotMarkdown(
      ["---", "name: Roamer", "schedule: every 4 seconds", "---", "Hello."].join("\n"),
    );
    expect(parsed?.schedule).toBeNull();
    expect(warnings.join(" ")).toContain("every 4 seconds");
  });

  it("refuses a file with no frontmatter or no name", () => {
    expect(parseBotMarkdown("just some prose").error).toContain("frontmatter");
    expect(parseBotMarkdown("---\nblurb: no name\n---\nbody").error).toContain("no name");
  });
});
