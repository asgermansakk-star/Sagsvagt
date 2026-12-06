// Lokalt login (Asger 6/12-2026): "Mansa@sagsvagt.dk skal altid kunne logge ind, også når den køres lokalt".
// Testserveren kører ikke PHP, så med LOKAL_LOGIN=1 svarer den selv på de få api-kald, der skal til for at være logget ind:
// login.php, mig.php, logud.php, og gemmer profilen i hukommelsen. Kun redaktionens adresse kan logge ind, og adgangskoden
// tjekkes ikke, for der er ingen database lokalt. Er LOKAL_LOGIN ikke sat (som i E2E-testene), sker der intet her.
// Start: npm run lokal   (http://127.0.0.1:4400/min/)
export const LOKAL_EMAIL = "mansa@sagsvagt.dk";
const COOKIE = "sv_lokal";
const PAKKER = { gratis: { navn: "Gratis", pris: 0, kommuner: 1 }, plus: { navn: "Plus", pris: 29, kommuner: 3 }, pro: { navn: "Pro", pris: 99, kommuner: 10 } };
let profil = null, mails = { mandag: true, andre: false };

const laesKrop = (req) => new Promise((ok) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => { try { ok(JSON.parse(d || "{}")); } catch { ok({}); } }); });
const json = (res, kode, data, cookie) => {
  const krop = Buffer.from(JSON.stringify(data));
  res.writeHead(kode, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Length": krop.length, ...(cookie ? { "Set-Cookie": cookie } : {}) });
  res.end(krop);
};

// Svarer på kaldet og giver true, eller giver false, så serveren selv tager det
export async function lokalLogin(req, res, sti) {
  if (process.env.LOKAL_LOGIN !== "1" || !sti.startsWith("/api/")) return false;
  const inde = new RegExp(`(?:^|;\\s*)${COOKIE}=1(?:;|$)`).test(req.headers.cookie || "");
  const fil = sti.slice(5);
  if (fil === "login.php" && req.method === "POST") {
    const { email } = await laesKrop(req);
    if (String(email || "").trim().toLowerCase() !== LOKAL_EMAIL) { json(res, 401, { fejl: `Lokalt kan kun ${LOKAL_EMAIL} logge ind.` }); return true; }
    json(res, 200, { ok: true }, `${COOKIE}=1; Path=/; HttpOnly; SameSite=Lax`); return true;
  }
  if (fil === "logud.php") { json(res, 200, { ok: true }, `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`); return true; }
  if (fil === "mig.php") {
    if (!inde) { json(res, 401, { fejl: "Ikke logget ind" }); return true; }
    json(res, 200, { email: LOKAL_EMAIL, bekraeftet: true, bekraeft_senest: null, profil, tilmelding: { kommuner: "København", emner: "", rolle: "" },
      mails, admin: true, pakke: "gratis", fortryd_til: null, pakker: { aaben: false, liste: PAKKER } });
    return true;
  }
  if (!inde || req.method !== "POST") return false;
  // Logget ind: gem det, Min avis sender, så siden opfører sig som på sagsvagt.dk
  const data = await laesKrop(req);
  if (fil === "profil.php") profil = data;
  if (fil === "samtykke.php") mails = { mandag: !!data.mandag, andre: !!data.andre };
  json(res, 200, { ok: true });
  return true;
}
