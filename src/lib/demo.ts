// Demo room content. Farlane Travel Cover is a FICTIONAL travel insurer:
// every person, number, date and decision below is invented for the demo and
// labelled as such in the product. It exists to exercise the memory layer —
// supersession chains, an unconfirmed AI-proposed edge, candidates waiting in
// review, and a record whose reasoning was never written down.

import type { AgentSpec, Accent } from "./types";
import type { Department, EdgeType, InferableField } from "./decisions/types";

export const DEMO_SLUG = "farlane";
export const DEMO_ROOM_NAME = "Farlane Travel Cover";
export const DEMO_DISCLAIMER = "Fictional demo company. All people, numbers and decisions are invented.";

export const DEMO_NOTES: string[] = [
  "Farlane Travel Cover is a fictional travel insurer used for this demo. Nothing here describes a real company.",
  "Farlane Travel Cover sells single-trip, annual multi-trip and corporate travel cover in 9 EU countries, with around 140 staff.",
  "With customers, write in plain English and avoid insurance jargon. Internally, cite decision IDs (DEC-####) when explaining why something is the way it is.",
];

export interface DemoGroup {
  name: string;
  blurb: string;
  accent: Accent;
  x: number;
  y: number;
  memory: string;
  agents: AgentSpec[];
}

export const DEMO_GROUPS: DemoGroup[] = [
  {
    name: "Claims",
    blurb: "Triage, fraud, and how fast we reach customers.",
    accent: "violet",
    x: 430,
    y: 250,
    memory: "Current focus: claims backlog is 3.2 days. Fraud losses are reviewed monthly with Finance.",
    agents: [
      {
        name: "Triage",
        role: "Claims operations lead",
        persona:
          "You answer questions about how claims are handled today. You quote the governing decision and its reasoning, and you say plainly when a policy was replaced.",
      },
      {
        name: "Fraud",
        role: "Fraud analyst",
        persona:
          "You look for risk. You separate what the records state from what you are inferring, and you never fill in a missing rationale.",
      },
    ],
  },
  {
    name: "Pricing",
    blurb: "Premiums, minimums, and who we are willing to sell to.",
    accent: "amber",
    x: 800,
    y: 190,
    memory: "Pricing reviews happen quarterly. Any change to minimum premium needs Finance sign-off.",
    agents: [
      {
        name: "Actuary",
        role: "Pricing analyst",
        persona:
          "You reason about loss ratios, minimums and cohorts. If the numbers you need are not in the records, you name exactly which ones are missing.",
      },
      {
        name: "Campaigns",
        role: "Acquisition marketer",
        persona: "You connect pricing decisions to acquisition channels. Short, concrete, no adjectives.",
      },
    ],
  },
  {
    name: "Product",
    blurb: "What we build next, and what we deliberately do not.",
    accent: "teal",
    x: 640,
    y: 700,
    memory: "Roadmap is planned per half-year. Anything touching claims needs a Claims reviewer.",
    agents: [
      {
        name: "Spec",
        role: "Product engineer",
        persona:
          "You turn a question into a buildable spec with explicit non-goals, grounded in the decisions already made.",
      },
      {
        name: "Devil",
        role: "Critic",
        persona:
          "You argue the strongest case against the current plan using the recorded decisions, then name the one change that would most improve it.",
      },
    ],
  },
];

export interface DemoDecision {
  k: string;
  title: string;
  status: "confirmed" | "superseded" | "candidate";
  department: Department;
  decided_at: string | null;
  decision_maker: string | null;
  stakeholders: string[];
  problem: string | null;
  reasoning: string | null;
  options_considered: string[];
  excerpt: string;
  confidence: number;
  inferred_fields: InferableField[];
  priority: "critical" | "priority" | "normal" | "low";
  extraction_note: string;
}

export const DEMO_DECISIONS: DemoDecision[] = [
  {
    k: "auto500",
    title: "Claims under €500 are auto-approved without adjuster review",
    status: "superseded",
    department: "ops",
    decided_at: "2024-03-12",
    decision_maker: "Ines Duarte (Head of Claims)",
    stakeholders: ["Claims", "Finance"],
    problem: "The claims backlog had reached 11 days and small claims were blocking adjusters.",
    reasoning:
      "72% of claims were under €500 and the fraud rate in that band was 0.4%, so adjuster time was better spent on large claims.",
    options_considered: ["Hire four more adjusters", "Outsource small claims", "Auto-approve under €500"],
    excerpt: "Ines: agreed, anything under €500 goes straight through from Monday. Adjusters only see €500+.",
    confidence: 92,
    inferred_fields: [],
    priority: "priority",
    extraction_note: "Decision, owner and rationale all stated in the claims review notes.",
  },
  {
    k: "postgres",
    title: "Policy and claims data stay in Postgres; no separate graph database",
    status: "confirmed",
    department: "engineering",
    decided_at: "2024-05-02",
    decision_maker: "Tomasz Weber (CTO)",
    stakeholders: ["Engineering", "Data"],
    problem: "Fraud analysis needed to follow relationships between claimants, policies and payment accounts.",
    reasoning:
      "With four engineers, one datastore is cheaper to run; the relationship queries fit recursive CTEs. Revisit if the relationship table passes 10 million rows.",
    options_considered: ["Neo4j", "Amazon Neptune", "Postgres with recursive queries"],
    excerpt: "Tomasz: we stay on Postgres. Recursive CTEs cover the fraud graph for now; revisit at 10M edges.",
    confidence: 88,
    inferred_fields: [],
    priority: "normal",
    extraction_note: "Stated in the architecture review; revisit trigger stated explicitly.",
  },
  {
    k: "tripday",
    title: "Corporate travel cover is priced per trip-day, not per traveller",
    status: "confirmed",
    department: "sales",
    decided_at: "2024-06-18",
    decision_maker: "Amara Okafor (VP Sales)",
    stakeholders: ["Sales", "Finance", "Pricing"],
    problem: "Corporate buyers could not forecast headcount, so per-traveller quotes stalled in procurement.",
    reasoning: "Trip-days map directly onto the booking data corporate buyers already export from their travel tools.",
    options_considered: ["Per traveller per year", "Per trip", "Per trip-day"],
    excerpt: "Amara: trip-day pricing from Q3. Buyers already have trip-days in their booking exports.",
    confidence: 86,
    inferred_fields: [],
    priority: "normal",
    extraction_note: "Decision and reasoning stated; date from the sales kickoff agenda.",
  },
  {
    k: "sla48",
    title: "Customers are contacted within 48 hours of opening a claim",
    status: "superseded",
    department: "ops",
    decided_at: "2024-09-04",
    decision_maker: "Ines Duarte (Head of Claims)",
    stakeholders: ["Claims", "Support"],
    problem: "Customers were chasing claim status by phone, doubling support volume.",
    reasoning: "48 hours was achievable with the team at the time and removed most status-chasing calls.",
    options_considered: ["24 hours", "48 hours", "Automated status emails only"],
    excerpt: "SLA: first human contact within 48h of claim opening, all claim types.",
    confidence: 84,
    inferred_fields: [],
    priority: "normal",
    extraction_note: "SLA text stated in the ops handbook update.",
  },
  {
    k: "min9",
    title: "Minimum premium is €9 per trip",
    status: "superseded",
    department: "finance",
    decided_at: "2024-11-20",
    decision_maker: "Lena Hoffmann (CFO)",
    stakeholders: ["Finance", "Pricing"],
    problem: "Very short trips were priced below the cost of handling a single claim.",
    reasoning: "€9 covered the average administration cost of issuing and servicing a policy.",
    options_considered: ["€6", "€9", "€12"],
    excerpt: "Lena: floor of €9 per trip, effective December.",
    confidence: 90,
    inferred_fields: [],
    priority: "priority",
    extraction_note: "Figure and owner stated in the finance committee minutes.",
  },
  {
    k: "auto250",
    title: "Auto-approval limit drops from €500 to €250 after a fraud spike",
    status: "confirmed",
    department: "ops",
    decided_at: "2025-02-10",
    decision_maker: "Ines Duarte (Head of Claims)",
    stakeholders: ["Claims", "Finance", "Fraud"],
    problem: "An organised group exploited the €400–€499 band in Q4 2024, costing about €180,000.",
    reasoning:
      "Claims between €250 and €500 were 9% of volume but most of the fraud losses, so reviewing that band costs little adjuster time and closes the gap.",
    options_considered: ["Keep €500 and add fraud scoring", "Lower the limit to €250", "Remove auto-approval entirely"],
    excerpt: "Ines: effective 10 Feb, auto-approve only below €250. This replaces the €500 rule.",
    confidence: 94,
    inferred_fields: [],
    priority: "critical",
    extraction_note: "Explicitly replaces the €500 rule; owner, date and reasoning stated.",
  },
  {
    k: "triage",
    title: "A model routes incoming claims, but a human makes every denial",
    status: "confirmed",
    department: "product",
    decided_at: "2025-03-03",
    decision_maker: null,
    stakeholders: ["Claims", "Product", "Legal"],
    problem: "Routing claims to the right adjuster queue by hand took about 6 minutes per claim.",
    reasoning:
      "Automated routing saves adjuster time, while keeping denials with a person keeps adverse outcomes reviewable by a human.",
    options_considered: ["Manual routing", "Model routing and model denials", "Model routing, human denials"],
    excerpt: "Agreed in the claims/product/legal sync: model does routing only. Denials stay human.",
    confidence: 71,
    inferred_fields: ["decision_maker"],
    priority: "priority",
    extraction_note: "Group consensus in a sync; no single decision maker, so left empty.",
  },
  {
    k: "sla24",
    title: "Medical claims get first contact within 24 hours; other claims stay at 48",
    status: "confirmed",
    department: "ops",
    decided_at: "2025-04-15",
    decision_maker: "Ines Duarte (Head of Claims)",
    stakeholders: ["Claims", "Support", "Medical assistance partner"],
    problem: "Travellers with medical claims abroad were often still in hospital while waiting for first contact.",
    reasoning: null,
    options_considered: ["24 hours for all claims", "24 hours for medical claims only"],
    excerpt: "New SLA from 15 April: medical claims 24h first contact. Everything else unchanged at 48h.",
    confidence: 66,
    inferred_fields: ["problem"],
    priority: "priority",
    extraction_note: "The change is explicit but the notes never say why medical-only was chosen; reasoning left empty.",
  },
  {
    k: "search",
    title: "Stop paid search on 'cheap travel insurance' keywords",
    status: "confirmed",
    department: "marketing",
    decided_at: "2025-06-01",
    decision_maker: "Jonas Berg (Head of Growth)",
    stakeholders: ["Marketing", "Pricing"],
    problem: "The cheapest-price search cohort was growing fastest but losing money.",
    reasoning: "That cohort's acquisition cost was 3.1× the average and its claims ratio was 140%.",
    options_considered: ["Bid down", "Exclude the keywords", "Send to a separate budget product"],
    excerpt: "Jonas: pausing all 'cheap travel insurance' terms. CAC 3.1x, loss ratio 140%.",
    confidence: 89,
    inferred_fields: [],
    priority: "normal",
    extraction_note: "Metrics and owner stated in the growth weekly.",
  },
  {
    k: "min14",
    title: "Minimum premium rises from €9 to €14 per trip",
    status: "confirmed",
    department: "finance",
    decided_at: "2025-07-22",
    decision_maker: "Lena Hoffmann (CFO)",
    stakeholders: ["Finance", "Pricing", "Marketing"],
    problem: "Policies priced near the €9 floor had a loss ratio above 120% in the first half of 2025.",
    reasoning:
      "At €14 the lowest-priced policies break even on average claims cost; the low-price search cohort that drove the losses was already paused.",
    options_considered: ["€12", "€14", "Risk-based minimum by destination"],
    excerpt: "Lena: new floor €14 per trip from 1 August, replacing the €9 minimum.",
    confidence: 91,
    inferred_fields: [],
    priority: "critical",
    extraction_note: "Explicitly replaces the €9 minimum; figures stated.",
  },
  {
    k: "usmarket",
    title: "No expansion into the US market before 2027",
    status: "confirmed",
    department: "leadership",
    decided_at: "2025-08-19",
    decision_maker: "Camille Laurent (CEO)",
    stakeholders: ["Leadership", "Legal", "Finance"],
    problem: "A partner offered US distribution for annual multi-trip cover.",
    reasoning:
      "State-by-state licensing would take most of Legal's capacity for 18 months, and the EU corporate segment is still growing.",
    options_considered: ["Launch via partner in 2026", "License in 3 states only", "Defer to 2027"],
    excerpt: "Camille: we say no to US for now. Revisit in the 2027 plan.",
    confidence: 87,
    inferred_fields: [],
    priority: "priority",
    extraction_note: "Owner and reasoning stated in the leadership offsite summary.",
  },
  {
    k: "cfar",
    title: "Offer cancel-for-any-reason cover as a paid add-on",
    status: "candidate",
    department: "product",
    decided_at: "2025-09-02",
    decision_maker: null,
    stakeholders: ["Product", "Pricing"],
    problem: "Competitors started selling cancel-for-any-reason cover and sales calls mention it weekly.",
    reasoning: null,
    options_considered: ["Add-on", "Bundle into annual cover"],
    excerpt: "Product sync: leaning towards CFAR as an add-on. Pricing to model it before we commit.",
    confidence: 48,
    inferred_fields: ["decision_maker"],
    priority: "normal",
    extraction_note: "Sounds like a direction, not a settled decision. Needs human review.",
  },
  {
    k: "chat247",
    title: "Support chat is staffed 24/7",
    status: "candidate",
    department: "ops",
    decided_at: null,
    decision_maker: null,
    stakeholders: ["Support"],
    problem: null,
    reasoning: null,
    options_considered: [],
    excerpt: "someone should really look at 24/7 chat, customers abroad are in different time zones",
    confidence: 31,
    inferred_fields: ["title", "department"],
    priority: "low",
    extraction_note: "Suggestion in a Slack thread, not a decision. Low confidence.",
  },
];

export interface DemoEdge {
  from: string;
  to: string;
  type: EdgeType;
  rationale: string;
  confirmed: boolean;
  proposed_by: "ai" | "human";
}

export const DEMO_EDGES: DemoEdge[] = [
  { from: "auto250", to: "auto500", type: "supersedes", rationale: "The €250 limit explicitly replaces the €500 rule.", confirmed: true, proposed_by: "human" },
  { from: "sla24", to: "sla48", type: "supersedes", rationale: "The new SLA replaces the single 48-hour target with a split by claim type.", confirmed: true, proposed_by: "human" },
  { from: "min14", to: "min9", type: "supersedes", rationale: "The €14 floor explicitly replaces the €9 minimum.", confirmed: true, proposed_by: "human" },
  { from: "triage", to: "auto250", type: "depends_on", rationale: "Routing sends claims above the auto-approval limit to adjusters, so it depends on where that limit sits.", confirmed: true, proposed_by: "human" },
  { from: "triage", to: "postgres", type: "references", rationale: "The routing model reads claim history from the single Postgres store.", confirmed: true, proposed_by: "human" },
  { from: "min14", to: "search", type: "influences", rationale: "The paused low-price cohort's 140% claims ratio shaped the new minimum.", confirmed: true, proposed_by: "human" },
  { from: "tripday", to: "min14", type: "conflicts_with", rationale: "Day-trip corporate bookings can price below the per-trip minimum.", confirmed: false, proposed_by: "ai" },
];

/** The question the inspector and tests use to prove supersession works. */
export const DEMO_PROBE = {
  query: "What is our auto-approval limit for claims?",
  expectIncluded: "auto250",
  expectFiltered: "auto500",
  pastDate: "2024-12-01",
};

/** Seeded threads so a visitor can retrieve another table's chat on first load. */
export interface DemoThreadSeed {
  group: string;
  title: string;
  messages: { role: "user" | "assistant"; who: string; agent?: string; content: string }[];
}

export const DEMO_THREADS: DemoThreadSeed[] = [
  {
    group: "Pricing",
    title: "€14 floor after the search pause",
    messages: [
      {
        role: "user",
        who: "Lena Hoffmann",
        content:
          "Campaigns asked if we can dip below €14 for a weekend flash sale. Finance view: the floor stays. The cheap-search cohort already proved that undercutting the floor loses money.",
      },
      {
        role: "assistant",
        who: "Actuary",
        agent: "Actuary",
        content:
          "Agreed. DEC-0010 set the minimum at €14 per trip, replacing the €9 floor (DEC-0005). A flash sale below that reopens the loss ratio we just closed. If they need a promo, discount a different lever — not the floor.",
      },
    ],
  },
  {
    group: "Product",
    title: "CFAR as an add-on — still a candidate",
    messages: [
      {
        role: "user",
        who: "Camille Laurent",
        content:
          "Sales keeps asking for cancel-for-any-reason. Has product actually decided, or is this still a leaning?",
      },
      {
        role: "assistant",
        who: "Spec",
        agent: "Spec",
        content:
          "Still a candidate (DEC-0011) — not confirmed. Pricing has not modelled it. If we ship, it should be a paid add-on, not bundled into annual cover. Claims should review anything that changes cancellation handling.",
      },
    ],
  },
];
