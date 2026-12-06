// Lokalt login (tests/lokal-login.mjs): med LOKAL_LOGIN=1 kan kun redaktionens adresse logge ind på testserveren
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { join } from "node:path";

const PORT = 4499, URL_ = `http://127.0.0.1:${PORT}/api/`;
let srv;
before(async () => {
  srv = spawn(process.execPath, [join(import.meta.dirname, "..", "server.mjs")], { env: { ...process.env, PORT: String(PORT), LOKAL_LOGIN: "1" }, stdio: "pipe" });
  await new Promise((ok) => srv.stdout.on("data", ok));
});
after(() => srv.kill());
const post = (fil, data, cookie = "") => fetch(URL_ + fil, { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(data) });

test("andre adresser kan ikke logge ind", async () => {
  assert.equal((await post("login.php", { email: "nogen@example.test", adgangskode: "x" })).status, 401);
  assert.equal((await fetch(URL_ + "mig.php")).status, 401);
});
test("mansa@sagsvagt.dk kan logge ind, ses som redaktionen og logge ud", async () => {
  const r = await post("login.php", { email: " Mansa@Sagsvagt.dk ", adgangskode: "hvad som helst" });
  assert.equal(r.status, 200);
  const cookie = r.headers.get("set-cookie").split(";")[0];
  const mig = await (await fetch(URL_ + "mig.php", { headers: { cookie } })).json();
  assert.equal(mig.email, "mansa@sagsvagt.dk");
  assert.equal(mig.admin, true);
  assert.equal((await post("profil.php", { navn: "Asger" }, cookie)).status, 200);
  assert.equal((await (await fetch(URL_ + "mig.php", { headers: { cookie } })).json()).profil.navn, "Asger");
  assert.match((await post("logud.php", {}, cookie)).headers.get("set-cookie"), /Max-Age=0/);
});
