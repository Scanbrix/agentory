import Image from "next/image";

export const SOURCE_MARKS = [
  { name: "Gmail", src: "/logos/gmail.svg" },
  { name: "Google Drive", src: "/logos/googledrive.svg" },
  { name: "Slack", src: "/logos/slack.svg" },
  { name: "Notion", src: "/logos/notion.svg" },
  { name: "Granola", src: "/logos/granola.svg" },
  { name: "Linear", src: "/logos/linear.svg" },
  { name: "GitHub", src: "/logos/github.svg" },
  { name: "Figma", src: "/logos/figma.svg" },
  { name: "Google Calendar", src: "/logos/googlecalendar.svg" },
  { name: "Zoom", src: "/logos/zoom.svg" },
  { name: "Confluence", src: "/logos/confluence.svg" },
  { name: "Microsoft Teams", src: "/logos/microsoftteams.svg" },
  { name: "Jira", src: "/logos/jira.svg" },
  { name: "Intercom", src: "/logos/intercom.svg" },
] as const;

export const MODEL_MARKS = [
  { name: "OpenAI", src: "/logos/openai.svg" },
  { name: "Anthropic", src: "/logos/anthropic.svg" },
] as const;

export function BrandMark({ src, name, size = 20 }: { src: string; name: string; size?: number }) {
  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      className="story-brand-mark"
      style={{ width: size, height: size }}
      title={name}
      unoptimized
    />
  );
}

export function BrandChip({ src, name }: { src: string; name: string }) {
  return (
    <span className="story-brand-chip">
      <BrandMark src={src} name={name} size={18} />
      <span>{name}</span>
    </span>
  );
}
