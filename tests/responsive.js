// Exercise the published homepage in real layout viewports. The iframe is same-origin.
const frame = document.querySelector("iframe");
const output = document.getElementById("result");
const run = document.getElementById("run");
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
  check(win.innerWidth===width && doc.documentElement.scrollWidth<=width,"Unexpected page width");
  const strip=byId("shield");
  check(strip && strip.querySelector('a[href="/platform/"]') && strip.querySelector('a[href="https://shield.ghostop.ai/"]'),"Shield links missing");
  check(!doc.querySelector('#demo, [data-demo-view], [data-demo-profile], #console'),"Obsolete console still present");
  const film=strip.querySelector('video[controls][playsinline]');
  check(film && film.src.includes('workspace-tour.mp4') && film.poster && film.getBoundingClientRect().right<=width,"Shield video missing or overflowing");
  for(const link of strip.querySelectorAll('.shield-actions a'))check(link.getBoundingClientRect().height>=44 && link.getBoundingClientRect().right<=width,"Shield action layout");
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
  const disclosures = doc.querySelectorAll(".coverage-item details");
  check(disclosures.length === 3, "Platform disclosures missing.");
  for (const disclosure of disclosures) {
    disclosure.querySelector("summary").click();
    check(disclosure.open && disclosure.querySelector(".logos").getBoundingClientRect().width > 0, "Platforms did not expand.");
    disclosure.querySelector("summary").click();
  }
  const quick = doc.querySelector(".mobile-tabs");
  check(quick.getBoundingClientRect().height > 0 === (width <= 760), "Quick navigation breakpoint");
  const login = "https://shield.ghostop.ai/";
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
      lines.push("PASS " + width + " × " + height + " · Shield walkthrough, navigation, links and images.");
      output.textContent = lines.join("\n");
    }
    output.textContent += "\nAll browser checks passed.";
  } catch (error) {
    output.textContent = [...lines,"FAIL · " + error.message].join("\n");
  } finally {
    run.disabled = false;
  }
});
