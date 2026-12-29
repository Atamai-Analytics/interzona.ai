// The tools as the front page and its Tools menu list them, grouped by what people want to do. A tool without an href opens the
// side panel of the front page instead of a page of its own.
export type Tool = { title: string; text: string; href?: string };

export const TOOL_GROUPS: { title: string; tools: Tool[] }[] = [
  {
    title: "Explore the ground",
    tools: [
      { href: "/tools/geochemistry", title: "Geochemistry", text: "Classify samples and spot alteration" },
      { href: "/tools/intercepts", title: "Drill intercepts", text: "Rank intercepts by grade and length" },
      { href: "/tools/geostatistics", title: "Geostatistics", text: "Map a survey between its sample points" },
      { href: "/tools/multivariate", title: "Multivariate", text: "Find patterns across many elements" },
    ],
  },
  {
    title: "Understand supply",
    tools: [
      { href: "/tools/risk", title: "Supply risk", text: "Who controls each mineral, and what if they stop" },
      { href: "/tools/exposure", title: "Country exposure", text: "How much a country depends on others" },
      { href: "/tools/capacity-gaps", title: "Capacity gaps", text: "Where planned supply falls short of demand" },
      { href: "/tools/restrictions", title: "Restriction history", text: "What happened after past export limits" },
    ],
  },
  {
    title: "Test a project or deal",
    tools: [
      { href: "/tools/price-war", title: "Price-war test", text: "Would a project survive a price cut?" },
      { href: "/tools/deals", title: "Deal check", text: "Who gives what, and who can walk away" },
    ],
  },
  {
    title: "Look things up",
    tools: [
      { href: "/tools/graph", title: "Knowledge graph", text: "Who owns what, and how they connect" },
      { href: "/tools/coverage", title: "World coverage", text: "What the database holds by country" },
      { href: "/tools/compare", title: "Policy and source comparison", text: "Compare national lists and published figures" },
      { title: "Company snapshot", text: "A one to two page profile to share" },
    ],
  },
];

/** The demo cards offered under the question box, by title (src/lib/demo-cards.ts holds the questions and the saved answers). */
export const FRONT_EXAMPLES = [
  "Where does Rio Tinto operate?",
  "Producing lithium sites in Argentina",
  "Who is most exposed to the uranium price?",
  "Greenland rare earths: from anomalies to owners",
];
