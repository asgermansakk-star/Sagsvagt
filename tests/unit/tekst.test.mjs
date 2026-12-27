import { test } from "node:test";
import assert from "node:assert/strict";
import { listeDek } from "../../avis/tekst.mjs";

test("punkttegn fra kommunens opstilling hører ikke til i et resumé", () => {
  assert.equal(listeDek("Det foreslås, • at Borgerrepræsentationen pålægger forvaltningen at undersøge det"), "Det foreslås, at Borgerrepræsentationen pålægger forvaltningen at undersøge det");
  assert.equal(listeDek("Det foreslås at, 1. at Børne- og Ungdomsforvaltningen udarbejder en sag"), "Det foreslås, at Børne- og Ungdomsforvaltningen udarbejder en sag");
  assert.equal(listeDek("Forvaltningen indstiller • at Rådet giver afslag"), "Forvaltningen indstiller, at Rådet giver afslag");
  assert.equal(listeDek("Ændringer: • Honorar • Transport"), "Ændringer: Honorar Transport");
  assert.equal(listeDek("Forslaget er sendt i høring til den 4. januar."), "Forslaget er sendt i høring til den 4. januar.");
  assert.equal(listeDek("Fristen er rykket til den 4. at dømme efter referatet"), "Fristen er rykket til den 4. at dømme efter referatet", "en dato er ikke et punktnummer");
  assert.equal(listeDek(undefined), "");
});
