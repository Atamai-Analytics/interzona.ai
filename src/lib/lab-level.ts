// The Decision Lab access rule on its own (no server imports), so it can be tested. See src/lib/lab.ts.
export type LabLevel = "all" | "lenses" | null;
export function labLevel(v: { owner: boolean; flag: boolean; invite?: { lenses?: boolean; active: boolean } | null }): LabLevel {
  if (v.owner || v.flag) return "all";
  return v.invite?.active && v.invite.lenses === true ? "lenses" : null;
}
