// Largest-first NPV order for project_brief's list mode, worked out in code: the model once put US$917M above US$1,325M when it sorted by itself.
// One ranking per currency and tax basis, because NPVs in different currencies or before/after tax must not share a ranking.
export type NpvRow = { project?: unknown; npv_posttax?: unknown; npv_pretax?: unknown; npv_tax_basis_unlabelled?: unknown };

const LABEL = /^(fs_npv\w*):\s*(-?[\d.]+(?:e[+-]?\d+)?)\s+(.+?)(?:\s+at\s+[\d.]+%)?(?:\s+\(study base case\))?$/i;

export function npvRanking(rows: NpvRow[]): Record<string, string[]> {
  const groups = new Map<string, { v: number; text: string }[]>();
  for (const r of rows) {
    const [basis, label] = r.npv_posttax ? ["after tax", r.npv_posttax] : r.npv_pretax ? ["before tax", r.npv_pretax] : ["tax basis not labelled", r.npv_tax_basis_unlabelled];
    const m = label ? LABEL.exec(String(label).trim()) : null;
    if (!m || !Number.isFinite(Number(m[2]))) continue;
    const billions = /B$/.test(m[3]);   // 'US$B' ranks with 'US$M'
    const key = `${m[3].replace(/B$/, "M")}, ${basis}`;
    groups.set(key, [...(groups.get(key) ?? []), { v: Number(m[2]) * (billions ? 1000 : 1), text: `${r.project}: ${String(label)}` }]);
  }
  return Object.fromEntries([...groups].map(([k, g]) => [k, g.sort((a, b) => b.v - a.v).map((x, i) => `${i + 1}. ${x.text}`)]));
}
