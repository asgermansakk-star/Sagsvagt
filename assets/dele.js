// Dele af Sagsvagt (Asger 21/12-2026, api/_dele.php). Ligger på forsiden, Erhverv, shoppen, sektorsiderne og Min avis: kommer man ind ad vejen til Erhverv eller shoppen (?del=erhverv),
// huskes det i browseren, og når man er logget ind, gemmes det på kontoen (api/dele.php). Så ser man kun de dele i menuen,
// man selv er kommet ind ad. Sæt Dagsordenen ligger på sit eget domæne og må sende ?del=sd videre til Sagsvagt.
(() => {
  const DELE = ["sd", "erhverv", "shop"];
  let venter = [];
  try { venter = JSON.parse(localStorage.getItem("sv-del-venter") || "[]").filter((d) => DELE.includes(d)); } catch {}
  const ny = new URLSearchParams(location.search).get("del");
  if (DELE.includes(ny) && !venter.includes(ny)) venter.push(ny);
  const gem = () => { try { venter.length ? localStorage.setItem("sv-del-venter", JSON.stringify(venter)) : localStorage.removeItem("sv-del-venter"); } catch {} };
  gem();
  let inde = false;
  try { inde = !!localStorage.getItem("sv-inde"); } catch {}
  if (!inde || !venter.length) return;
  for (const del of venter.slice()) {
    fetch("/api/dele.php", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Sagsvagt": "api" }, body: JSON.stringify({ del, til: true }) })
      .then((r) => { if (r.status === 401) { try { localStorage.removeItem("sv-inde"); localStorage.removeItem("sv-hvem"); } catch {} return; } if (r.ok || r.status === 400) { venter = venter.filter((d) => d !== del); gem(); }
        // Siden er måske allerede tegnet med den gamle liste (Min avis): den får den nye
        if (r.ok) r.json().then((j) => document.dispatchEvent(new CustomEvent("sv-dele", { detail: j.dele }))).catch(() => {}); })
      .catch(() => {});
  }
})();

