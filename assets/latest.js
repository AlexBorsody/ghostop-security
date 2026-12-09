// Homepage "Latest" list: the four newest field notes from feed.xml (date, category, title).
// Feed text is written with textContent only.
const list = document.getElementById("latestList");
fetch("/feed.xml").then(r => r.text()).then(xml => {
  const items = [...new DOMParser().parseFromString(xml, "application/xml").querySelectorAll("item")].slice(0, 4);
  if (!items.length) return;
  list.replaceChildren(...items.map(item => {
    const li = document.createElement("li"), time = document.createElement("time"), tag = document.createElement("span"), a = document.createElement("a");
    const date = new Date(item.querySelector("pubDate").textContent);
    time.textContent = date.toISOString().slice(0, 10);
    tag.textContent = item.querySelector("category")?.textContent || "Field note";
    tag.className = "tag";
    a.textContent = item.querySelector("title").textContent;
    a.href = new URL(item.querySelector("link").textContent).pathname;
    li.append(time, tag, a);
    return li;
  }));
}).catch(() => {});
