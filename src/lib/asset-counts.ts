// One ready-made sentence with the totals of a company's assets, for the answer to copy. The tool used to return the map's marker count beside the
// asset count without saying why they differ (Rio Tinto: 85 placed assets, 86 markers, because a sold site is drawn in its own group), and an answer
// on 31 Dec 2026 then said 86 placed and 15 not placed.
const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
export function countSentence(c: { company: number; companyPlaced: number; usgs: number; usgsPlaced: number; markers: number }): string {
  const total = c.company + c.usgs, placed = c.companyPlaced + c.usgsPlaced, extra = c.markers - placed;
  const kinds = c.usgs && c.company
    ? `${n(total, "asset", "assets")}: ${n(c.company, "company asset record", "company asset records")} (${c.companyPlaced} with a position) and ${n(c.usgs, "USGS-listed site", "USGS-listed sites")} (${c.usgsPlaced} with a position)`
    : n(total, c.usgs ? "USGS-listed site" : "company asset record", c.usgs ? "USGS-listed sites" : "company asset records");
  const left = total - placed;
  return `${kinds}. ${placed} of the ${total} ${placed === 1 ? "has" : "have"} a position` + (left ? `; ${left} could not be placed` : "") + "." +
    (extra > 0 ? ` The map also marks ${n(extra, "site", "sites")} under a similar company name, in a separate group, so it shows ${c.markers} markers; ${extra === 1 ? "that site is" : "those sites are"} not among the ${total}.` : "");
}
