// Exercise the published homepage in real layout viewports. The iframe is same-origin.
// Download interception applies only to this test window, leaving the production page untouched.
const frame = document.querySelector("iframe");
const output = document.getElementById("result");
const run = document.getElementById("run");
const businesses = {store:[52,8,4,0],clinic:[56,7,4,0],agency:[56,8,3,0]};
const views = ["Overview","Patches","Configuration","Identity","Payments","Awareness","Compliance","AI","Remediation"];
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
  const metrics = () => [...doc.querySelectorAll(".metric strong")].map(node => Number(node.textContent));
  function select(control, value) {
    control.value = value;
    control.dispatchEvent(new win.Event("change",{bubbles:true}));
  }
  await waitUntil(() => metrics().length === 4,"Console did not initialize.");
  check(win.innerWidth === width,"Unexpected frame width.");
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
    mainMenu.querySelector('a[href="#platforms"]').click();
    check(menuToggle.getAttribute("aria-expanded") === "false" && mainMenu.inert, "Navigation did not close menu.");
  } else {
    check(menuToggle.getBoundingClientRect().width === 0 && !mainMenu.inert, "Desktop navigation hidden.");
  }
  const compact = win.matchMedia("(max-width: 720px)").matches;
  function choose(view) {
    const control = compact ? doc.querySelector(".mobile-view select") : doc.querySelector('[data-view="'+view+'"]');
    check(control.getBoundingClientRect().width > 0,"Hidden navigation at " + width);
    if (compact) select(control,view);
    else control.click();
    check(doc.querySelector('[data-view="'+view+'"]').getAttribute("aria-pressed")==="true","View selection failed.");
  }
  for (const [key, expected] of Object.entries(businesses)) {
    select(byId("tenant"),key);
    check(String(metrics())===String(expected),"Initial metrics for " + key);
    for (const view of views) {
      choose(view);
      check(byId("detail").innerText.trim() && byId("findings").rows.length > 0,"Empty view " + view);
      check(doc.documentElement.scrollWidth <= width,"Document overflow on " + view);
    }
    const first = () => byId("findings").querySelector("select");
    select(first(),"In progress");
    check(String(metrics())===String(expected),"In-progress score changed");
    select(first(),"Resolved");
    const resolved = [expected[0]+8,expected[1]-1,expected[2]-1,1];
    check(String(metrics())===String(resolved),"Resolution metrics mismatch");
    select(first(),"Open");
    check(String(metrics())===String(expected),"Reopen failed");
  }
  choose("Overview");
  select(byId("tenant"),"store");
  byId("scan").click();
  check(byId("scan").disabled,"Scan in progress state missing");
  select(byId("tenant"),"clinic");
  await sleep(1050);
  check(!byId("scan").disabled && !byId("status").textContent.includes("Scan complete"),"Scan leaked between businesses");
  select(byId("tenant"),"store");
  check(byId("status").textContent === "Scan complete · 8 open findings.","Scan outcome missing");
  select(byId("workflow-plugin"),"Resolved");
  select(byId("tenant"),"clinic");
  check(metrics()[3]===0,"Workflow leaked between businesses");
  select(byId("tenant"),"store");
  check(metrics()[3]===1,"Lost business workflow");
  const disclosures = doc.querySelectorAll(".coverage-item details");
  check(disclosures.length === 3, "Platform disclosures missing.");
  for (const disclosure of disclosures) {
    disclosure.querySelector("summary").click();
    check(disclosure.open && disclosure.querySelector(".logos").getBoundingClientRect().width > 0, "Platforms did not expand.");
    disclosure.querySelector("summary").click();
  }
  const quick = doc.querySelector(".mobile-tabs");
  check(quick.getBoundingClientRect().height > 0 === (width <= 760), "Quick navigation breakpoint");
  check(quick.querySelectorAll("a").length === 4 && [...quick.querySelectorAll("a")].every(a => byId(a.hash.slice(1))), "Quick navigation destinations");
  check(doc.querySelectorAll(".module-plate use").length === 9, "Service illustrations missing");
  const address = doc.querySelector("#contact .contact-email").textContent.trim();
  const mailLinks = [...doc.querySelectorAll('a[href^="mailto:"]')];
  check(mailLinks.length >= 3 && mailLinks.every(link => link.href.split("?")[0] === "mailto:" + address), "Contact email mismatch.");
  check(doc.querySelectorAll('.hero img[src*="business-cutaway"], .case-photo').length === 4, "Homepage illustrations or case photos missing.");
  check(doc.getElementById("about").contains(doc.getElementById("founder")), "Legacy founder link does not reach About.");
  check(/sample dashboard/i.test(doc.getElementById("demo").textContent), "Sample label missing.");
  check(!byId("export") && !/need a speaker/i.test(doc.body.textContent), "Removed export button or speaker offer is back.");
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
      lines.push("PASS " + width + " × " + height + " · 3 businesses, 9 views, scores, workflows, simulated scans, links and images.");
      output.textContent = lines.join("\n");
    }
    output.textContent += "\nAll browser checks passed.";
  } catch (error) {
    output.textContent = [...lines,"FAIL · " + error.message].join("\n");
  } finally {
    run.disabled = false;
  }
});
