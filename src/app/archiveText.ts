import type { DeleteOutcome } from "../repositories/archive";

/** What a person is told after Delete permanently, by what was done. */
export function deleteOutcomeText(name: string, outcome: DeleteOutcome) {
  if (outcome === "anonymized") return `${name}'s details were erased. Their past sales stay.`;
  if (outcome === "hidden") return `${name} is hidden for good. Its past sales stay.`;
  return `${name} was deleted.`;
}
