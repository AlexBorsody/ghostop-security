// Exercise the published homepage in real layout viewports. The iframe is same-origin.
// Download interception applies only to this test window, leaving the production page untouched.
const frame = document.querySelector("iframe");
const output = document.getElementById("result");
const run = document.getElementById("run");
const businesses = {store:[52,0],clinic:[56,0],agency:[56,0]};
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));

function check(condition, message) {
  if (!condition) throw new Error(message);
}
async function waitUntil(test, description) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (test()) return;
    await sleep(100);
  }
  throw new Error(description);
}
async function testViewport(width, height) {
  frame.width = width;
  frame.height = height;
  await new Promise(resolve => {
    frame.addEventListener("load",resolve,{once:true});
    frame.src = "../";
  });
  const win = frame.contentWindow, doc = frame.contentDocument;
  const byId = id => doc.getElementById(id);
  const metrics = () => [Number(byId("score").textContent), Number(byId("fixedCount").textContent.split(" ")[0])];
  await waitUntil(() => doc.querySelectorAll(".spot").length === 7,"Console did not initialize.");
  check(win.innerWidth === width,"Unexpected frame width.");
  function select(control, value) {
    control.value = value;
    control.dispatchEvent(new win.Event("change",{bubbles:true}));
  }
  const strip=doc.querySelector('.platform-strip a[href="/platform/"]');
  check(strip && strip.getBoundingClientRect().height >= 44 && strip.getBoundingClientRect().right <= width && strip.scrollWidth <= strip.clientWidth+1, "Product callout missing or overflowing");
  const menuToggle = byId("menuToggle"), mainMenu = byId("mainMenu");
  const mobileMenu = win.matchMedia("(max-width: 1100px)").matches;
  if (mobileMenu) {
    check(menuToggle.getBoundingClientRect().width > 0 && mainMenu.inert, "Mobile menu not collapsed.");
    menuToggle.click();
    check(menuToggle.getAttribute("aria-expanded") === "true" && !mainMenu.inert, "Mobile menu did not open.");
    await sleep(310);
    check(mainMenu.getBoundingClientRect().right <= width && doc.documentElement.scrollWidth <= width, "Menu overflow.");
    doc.dispatchEvent(new win.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    check(menuToggle.getAttribute("aria-expanded") === "false" && mainMenu.inert, "Escape did not close menu.");
    menuToggle.click();
    check(mainMenu.querySelector('a[href="/platform/"]'),"Missing product page link.");
    const services=mainMenu.querySelector('a[href="#solutions"]');
    check(services && byId('solutions'),"Missing services link or destination.");
    services.click();
    check(menuToggle.getAttribute("aria-expanded") === "false" && mainMenu.inert, "Navigation did not close menu.");
  } else {
    check(menuToggle.getBoundingClientRect().width === 0 && !mainMenu.inert, "Desktop navigation hidden.");
  }
  let report, filename;
  doc.addEventListener("click", event => {
    const link = event.target.closest("a[download]");
    if (!link) return;
    event.preventDefault();
    filename = link.download;
    report = win.fetch(link.href).then(response => response.text());
  });
  const box = byId("console");
  for (const [key, expected] of Object.entries(businesses)) {
    select(byId("tenant"),key);
    check(String(metrics())===String(expected),"Initial metrics for " + key);
    for (const spot of doc.querySelectorAll(".spot")) {
      spot.click();
      check(spot.getAttribute("aria-pressed")==="true" && byId("panel").querySelector("h3").textContent === spot.querySelector(".spot-label").textContent,"Spot view failed " + spot.dataset.view);
      check(box.getBoundingClientRect().right <= width && doc.documentElement.scrollWidth <= width,"Overflow on " + spot.dataset.view);
    }
    doc.querySelector(".bm-building").click();
    check(byId("panel").textContent.includes("Fix first"),"Overview missing");
    const verification = byId("panel").querySelector(".bm-finding details");
    verification.querySelector("summary").click();
    const checkText = verification.querySelector("p").textContent;
    check(verification.open && checkText.length > 20, "Missing verification step for " + key);
    const firstFix = byId("panel").querySelector(".fix");
    const id = firstFix.id;
    firstFix.click();
    check(String(metrics())===String([expected[0]+8,1]),"Resolution metrics mismatch for " + key);
    byId("export").click();
    const content = await report;
    check(content.includes(checkText), "Export missing verification step for " + key);
    check(filename === "ghostop-"+key+"-simulated-report.txt","Wrong file name");
    for (const label of ["SIMULATED EXECUTIVE REPORT","NEXT DECISIONS"," | Resolved | ","Posture "+(expected[0]+8)+"/100","AI tool register","Readiness evidence"])
      check(content.includes(label),"Report missing " + label);
    const issueSpot = [...doc.querySelectorAll(".spot")].find(spot => { spot.click(); return byId(id); });
    check(issueSpot && byId(id).textContent === "Reopen","Fixed finding not shown in its area");
    byId(id).click();
    check(String(metrics())===String(expected),"Reopen failed for " + key);
    doc.querySelector(".bm-building").click();
  }
  select(byId("tenant"),"store");
  byId("scan").click();
  check(byId("scan").disabled,"Scan in progress state missing");
  select(byId("tenant"),"clinic");
  await sleep(1600);
  check(!byId("scan").disabled && byId("panel").textContent.includes("No simulation run"),"Scan leaked between businesses");
  select(byId("tenant"),"store");
  check(byId("panel").textContent.includes("8 open at scan time"),"Scan outcome missing");
  byId("fix-plugin").click();
  select(byId("tenant"),"clinic");
  check(metrics()[1]===0,"Workflow leaked between businesses");
  select(byId("tenant"),"store");
  check(metrics()[1]===1,"Lost business workflow");
  doc.querySelector('[data-demo-view="Payments"]').click();
  check(doc.querySelector('.spot[data-view="Payments"]').getAttribute("aria-pressed")==="true","Service link did not open its map spot");
  const disclosures = doc.querySelectorAll(".coverage-item details");
  check(disclosures.length === 3, "Platform disclosures missing.");
  for (const disclosure of disclosures) {
    disclosure.querySelector("summary").click();
    check(disclosure.open && disclosure.querySelector(".logos").getBoundingClientRect().width > 0, "Platforms did not expand.");
    disclosure.querySelector("summary").click();
  }
  const quick = doc.querySelector(".mobile-tabs");
  check(quick.getBoundingClientRect().height > 0 === (width <= 760), "Quick navigation breakpoint");
  const login = "https://ghostop-workspace.asborsody.workers.dev/";
  const links = [...quick.querySelectorAll("a")];
  check(links.length === 4 && links.filter(a => a.href === login).length === 1 &&
    links.every(a => a.href === login || (a.origin === doc.location.origin && byId(a.hash.slice(1)))),
    "Expected customer login and three local quick navigation destinations");
  check(doc.querySelector('#mainMenu a[href="' + login + '"]'), "Missing desktop login");
  check(doc.querySelectorAll(".module-plate use").length === 9, "Service illustrations missing");
  const address = doc.querySelector("#contact .contact-email").textContent.trim();
  const mailLinks = [...doc.querySelectorAll('a[href^="mailto:"]')];
  check(mailLinks.length >= 3 && mailLinks.every(link => link.href.split("?")[0] === "mailto:" + address), "Contact email mismatch.");
  check(doc.querySelectorAll('.hero img[src*="business-cutaway"], .case-photo').length === 4, "Homepage illustrations or case photos missing.");
  check(doc.getElementById("about").contains(doc.getElementById("founder")), "Legacy founder link does not reach About.");
  check(/all data and scans are simulated/i.test(doc.getElementById("demo").textContent), "Simulation label missing.");
  const speakingPhotos = [...doc.querySelectorAll("#about figure a img")];
  check(speakingPhotos.length === 2 && speakingPhotos.every(img => img.closest("a").href === img.src), "Founder photos or full-size links missing.");
  for (const img of doc.images) img.loading = "eager";
  await waitUntil(() => [...doc.images].every(img => img.complete && img.naturalWidth > 0),"Page image failed to load.");
  for (const anchor of doc.querySelectorAll('a[href^="#"]')) check(doc.getElementById(anchor.hash.slice(1)), "Broken navigation " + anchor.hash);
}
run.addEventListener("click", async () => {
  run.disabled = true;
  output.textContent = "Running…";
  const lines = [];
  try {
    for (const [width,height] of [[1440,960],[768,1024],[390,844],[320,700]]) {
      await testViewport(width,height);
      lines.push("PASS " + width + " × " + height + " · 3 businesses, 7 map spots, scores, fixes, simulated scans, report contents, links and images.");
      output.textContent = lines.join("\n");
    }
    output.textContent += "\nAll browser checks passed.";
  } catch (error) {
    output.textContent = [...lines,"FAIL · " + error.message].join("\n");
  } finally {
    run.disabled = false;
  }
});
