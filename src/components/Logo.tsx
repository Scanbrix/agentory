/**
 * The Agentory mark: an agent's head from the office, helmet, visor and
 * antenna, reduced to a few exact shapes so it holds up at favicon size.
 */
export function Logo({ size = 22, tone = "ink" }: { size?: number; tone?: "ink" | "light" }) {
  const shell = tone === "ink" ? "#17171c" : "#ffffff";
  const visor = tone === "ink" ? "#ffffff" : "#17171c";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden style={{ display: "block", flex: "none" }}>
      <path d="M16 3.2v4.2" stroke={shell} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="3.4" r="2.6" fill="#5e63f0" />
      <circle cx="16" cy="18.4" r="12.2" fill={shell} />
      <rect x="7.2" y="15.4" width="17.6" height="8.4" rx="4.2" fill={visor} />
      <rect x="11.1" y="17.7" width="2.6" height="3.8" rx="1.3" fill="#5e63f0" />
      <rect x="18.3" y="17.7" width="2.6" height="3.8" rx="1.3" fill="#5e63f0" />
    </svg>
  );
}

export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <Logo size={size} />
      <span className="sign" style={{ fontSize: size * 0.78, letterSpacing: "-0.02em" }}>
        Agentory
      </span>
    </span>
  );
}
