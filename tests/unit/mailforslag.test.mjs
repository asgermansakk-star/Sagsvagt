// "Mente du …?" ved tastefejl i e-mailens domæne (assets/konto.js, 22/12-2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const js = readFileSync(join(import.meta.dirname, "..", "..", "assets", "konto.js"), "utf8");
const del = js.slice(js.indexOf("  const DOMAENER ="), js.indexOf("  window.svMail ="));
const forslag = new Function(`${del}; return mailForslag;`)();

test("kendte tastefejl får et forslag", () => {
  for (const [skrevet, ment] of [["a@gmail.com.com", "a@gmail.com"], ["a@gmial.com", "a@gmail.com"], ["a@gmail.con", "a@gmail.com"], ["a@gmai.com", "a@gmail.com"], ["a@hotmial.com", "a@hotmail.com"],
    ["a@hotmail.dk.dk", "a@hotmail.dk"], ["a@outlok.dk", "a@outlook.dk"], ["a@iclod.com", "a@icloud.com"], ["Mette@GMAIL.CON", "Mette@gmail.com"], ["a@firma.dkk", "a@firma.dk"], ["a@gmail..com", "a@gmail.com"]]) assert.equal(forslag(skrevet), ment, skrevet);
});

test("rigtige adresser får intet forslag", () => {
  for (const m of ["a@gmail.com", "a@hotmail.dk", "a@mail.dk", "a@mail.com", "a@kk.dk", "a@aarhus.dk", "a@ku.dk", "a@email.dk", "a@live.dk", "a@firma.com", "a@stofanet.dk", "a@tdcadsl.dk", "a@webspeed.dk", "a@youmail.dk", "a@proton.me", "a@sagsvagt.dk", "ikke en mail", ""]) assert.equal(forslag(m), "", m);
});

test("udenlandske adresser hos de store udbydere er ikke tastefejl", () => {
  for (const m of ["a@hotmail.se", "a@yahoo.de", "a@outlook.de", "a@live.no", "a@hotmail.co.uk", "a@live.nl", "a@yahoo.com.br", "a@icloud.com"]) assert.equal(forslag(m), "", m);
});
