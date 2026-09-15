export default function DecisionGraph() {
  return (
    <div className="story-card relative h-full min-h-[340px] overflow-hidden p-6">
      <div className="story-card-rule" />
      <div className="mb-6 flex items-center justify-between border-b border-[var(--story-border)] pb-4">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--story-border-strong)]" />
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--story-subtle)]">
            Context graph
          </span>
        </div>
      </div>
      <svg className="h-[260px] w-full" viewBox="0 0 400 300" aria-hidden>
        <style>{`
          .signal-path {
            stroke-dasharray: 60 400;
            stroke-dashoffset: 60;
            animation: signal-flow 6s linear infinite;
          }
          @keyframes signal-flow {
            0% { stroke-dashoffset: 60; opacity: 0; }
            5% { opacity: 1; }
            90% { stroke-dashoffset: -360; opacity: 1; }
            95%, 100% { stroke-dashoffset: -360; opacity: 0; }
          }
          .node-sources { animation: pulse-node 6s infinite ease-out; transform-origin: 50px 150px; }
          .node-decisions { animation: pulse-box 6s infinite ease-out 1.5s; transform-origin: 190px 80px; }
          .node-model { animation: pulse-box 6s infinite ease-out 3.3s; transform-origin: 280px 120px; }
          .node-memory { animation: pulse-node 6s infinite ease-out 5.1s; transform-origin: 320px 150px; }
          @keyframes pulse-node {
            0% { transform: scale(1); }
            5% { transform: scale(1.35); }
            15% { transform: scale(1); }
          }
          @keyframes pulse-box {
            0%, 24% { transform: scale(1); }
            30% { transform: scale(1.05); }
            40% { transform: scale(1); }
          }
          .outcome-check {
            stroke-dasharray: 12;
            stroke-dashoffset: 12;
            animation: check-draw 6s linear infinite;
          }
          @keyframes check-draw {
            0%, 88% { stroke-dashoffset: 12; opacity: 0; }
            92%, 100% { stroke-dashoffset: 0; opacity: 1; }
          }
          @media (prefers-reduced-motion: reduce) {
            .signal-path, .node-sources, .node-decisions, .node-model, .node-memory, .outcome-check {
              animation: none !important;
            }
            .signal-path, .outcome-check { opacity: 1; stroke-dashoffset: 0; }
          }
        `}</style>
        <path d="M50,150 C100,150 100,80 150,80" fill="none" stroke="#E5E5E5" strokeWidth="2" />
        <path d="M50,150 C100,150 100,220 150,220" fill="none" stroke="#E5E5E5" strokeWidth="2" />
        <path d="M150,80 C200,80 200,120 250,120" fill="none" stroke="#E5E5E5" strokeWidth="2" />
        <path d="M150,220 C200,220 200,180 250,180" fill="none" stroke="#E5E5E5" strokeWidth="2" />
        <path d="M250,120 L320,150" fill="none" stroke="#E5E5E5" strokeWidth="2" />
        <path d="M250,180 L320,150" fill="none" stroke="#E5E5E5" strokeWidth="2" />
        <path
          d="M50,150 C100,150 100,80 150,80 C200,80 200,120 250,120 L320,150"
          fill="none"
          stroke="#111"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="signal-path"
        />
        <circle cx="50" cy="150" r="6" fill="#111" className="node-sources" />
        <text x="50" y="175" textAnchor="middle" fontSize="10" fontWeight="600" fill="#111">
          Sources
        </text>
        <rect x="150" y="70" width="80" height="20" rx="4" fill="white" stroke="#111" strokeWidth="1.5" className="node-decisions" />
        <text x="190" y="84" textAnchor="middle" fontSize="9" fontWeight="600" fill="#111">
          Decisions
        </text>
        <rect x="150" y="210" width="80" height="20" rx="4" fill="#F5F5F7" stroke="#E5E5E5" />
        <text x="190" y="224" textAnchor="middle" fontSize="9" fontWeight="500" fill="#A3A3A3">
          Review
        </text>
        <rect x="250" y="110" width="60" height="20" rx="4" fill="white" stroke="#111" strokeWidth="1.5" className="node-model" />
        <text x="280" y="124" textAnchor="middle" fontSize="9" fontWeight="600" fill="#111">
          Model
        </text>
        <rect x="250" y="170" width="60" height="20" rx="4" fill="#F5F5F7" />
        <circle cx="320" cy="150" r="12" fill="#111" className="node-memory" />
        <path d="M316 150l3 3 5-5" stroke="white" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" className="outcome-check" />
        <text x="320" y="178" textAnchor="middle" fontSize="10" fontWeight="600" fill="#111">
          Memory
        </text>
      </svg>
      <div className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 rounded bg-[var(--story-obsidian)] px-3 py-1.5 text-[10px] font-medium text-white shadow-xl">
        Confirmed · in force
      </div>
    </div>
  );
}
