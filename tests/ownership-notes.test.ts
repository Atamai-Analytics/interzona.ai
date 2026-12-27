import { test } from "node:test";
import assert from "node:assert/strict";
import { matchOwnershipNotes, ownershipNoteText, siteKey, type NoteRow } from "../src/lib/ownership-notes.ts";

const row = (site: string, note = "Sold to X (2025). Source: https://example.org", owner_name = "Y"): NoteRow => ({ site, country: "Z", owner_name, as_of_year: 2024, note });
const rows = [row("Plant in Taranto"), row("Steel plant in Taranto"), row("Sable Copper Leach and Electrowinning Plant"), row("Union Mine"), row("Araxá Mine"), row("New Zealand Gold Project"), row("Boddington-Worsley open pit bauxite mine"), row("Nkana Mine (Mindola- open Pit)"), row("Athi River Plant", "Different company with a similar name")];
const hit = (q: string) => matchOwnershipNotes(q, rows).map((r) => r.site);

test("site names are reduced to the part people use", () => {
  assert.equal(siteKey("(Facility) Cerro Matoso Ferronickel Smelter"), "cerro matoso");
  assert.equal(siteKey("Porgera Open Pit Mine, Underground mine, and Beneficiation Plant"), "porgera");
  assert.equal(siteKey("Nkana Mine (Area E- open pit), southwest of Kitwe"), "nkana");
  assert.equal(siteKey("Other mines in Bushveld Complex"), "");
});
test("an ownership question finds the note, once per note", () => {
  assert.deepEqual(hit("Does ArcelorMittal still own the Taranto steel plant?"), ["Plant in Taranto"]);
  assert.deepEqual(hit("who owns the sable plant in kabwe"), ["Sable Copper Leach and Electrowinning Plant"]);
  assert.deepEqual(hit("Who bought Araxa?"), ["Araxá Mine"]);
  assert.deepEqual(hit("Is the Araxá mine still producing?"), ["Araxá Mine"]);
});
test("no note without an ownership word, for common words, or for a different site", () => {
  assert.deepEqual(hit("How much steel does Taranto make?"), []);
  assert.deepEqual(hit("Which mines are owned by European Union companies in New Zealand?"), []);
  assert.deepEqual(hit("Who owns the Boddington gold mine?"), []);
  assert.deepEqual(hit("Who owns the Athi River plant?"), []);
  assert.deepEqual(hit("Who owns Union mine?"), ["Union Mine"]);
});
test("the text carries the note and is empty when nothing matched", () => {
  assert.equal(ownershipNoteText([]), "");
  assert.match(ownershipNoteText([rows[0]]), /Plant in Taranto, Z: owner as published for 2024: Y\. Our note: Sold to X/);
});
