// ============================================================
// search.js — Search, filter, render item cards via Express API
// ============================================================
import { fetchPosts } from "./posts.js";
import {
  escapeHtml,
  safeImageUrl,
  createStatusBadge,
  statusBadge,
  formatDate,
  createCategoryIcon,
  categoryIcon,
  renderEmptyState,
} from "./ui.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function buildMetaIcon(paths) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "w-3.5 h-3.5 shrink-0");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("viewBox", "0 0 24 24");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

function getPlaceholderUrl(title) {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(String(title || "Item"))}&background=EAE3D2&color=24231F&size=400`;
}

// ── DOM Item Card Builder (XSS-Safe) ──────────────────────────
export function createItemCard(item, type) {
  const placeholder = getPlaceholderUrl(item.title);
  const safeSrc = safeImageUrl(item.imageUrl, placeholder);
  const typeLabel = type === "lost" ? "Lost" : "Found";
  const typeBg    = type === "lost" ? "#EAE3D2" : "#24231F";
  const typeText  = type === "lost" ? "#24231F" : "#F8F5E9";

  const article = document.createElement("article");
  article.className = "editorial-card overflow-hidden flex flex-col group min-w-0";

  // Media header
  const media = document.createElement("div");
  media.className = "relative h-48 overflow-hidden bg-[#EAE3D2] border-b border-[#D8D0BE]";

  const img = document.createElement("img");
  img.src = safeSrc;
  img.alt = String(item.title || "");
  img.className = "w-full h-full object-cover editorial-photo group-hover:scale-[1.03]";
  img.addEventListener("error", () => {
    if (img.src !== placeholder) img.src = placeholder;
  });

  const typeWrap = document.createElement("div");
  typeWrap.className = "absolute top-3 left-3";
  const typeSpan = document.createElement("span");
  typeSpan.style.cssText = `display:inline-block;padding:3px 9px;border-radius:2px;font-size:10px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;background:${typeBg};border:1px solid #24231F;color:${typeText};font-family:'DM Sans',sans-serif;`;
  typeSpan.textContent = typeLabel;
  typeWrap.appendChild(typeSpan);

  const statusWrap = document.createElement("div");
  statusWrap.className = "absolute top-3 right-3";
  statusWrap.appendChild(createStatusBadge(item.status));

  const catIconWrap = document.createElement("div");
  catIconWrap.className = "absolute bottom-3 left-3";
  catIconWrap.appendChild(createCategoryIcon(item.category));

  media.append(img, typeWrap, statusWrap, catIconWrap);

  // Body
  const body = document.createElement("div");
  body.className = "p-5 flex flex-col flex-1 min-w-0";

  const metaTop = document.createElement("div");
  metaTop.className = "flex items-center justify-between gap-2 mb-2 min-w-0";

  const catLabel = document.createElement("span");
  catLabel.className = "text-[11px] font-semibold uppercase tracking-[0.14em] text-[#665D4E] truncate min-w-0";
  catLabel.textContent = String(item.category || "other");

  const dateLabel = document.createElement("span");
  dateLabel.className = "text-[11px] text-[#665D4E] shrink-0";
  dateLabel.textContent = formatDate(item.createdAt);

  metaTop.append(catLabel, dateLabel);

  const titleEl = document.createElement("h3");
  titleEl.className = "font-display text-[#24231F] font-semibold text-lg leading-snug mb-2 line-clamp-1 break-words";
  titleEl.textContent = String(item.title || "");

  const descEl = document.createElement("p");
  descEl.className = "text-[#665D4E] text-xs leading-relaxed mb-4 flex-1 line-clamp-2 break-words";
  descEl.textContent = String(item.description || "");

  body.append(metaTop, titleEl, descEl);

  if (item.location || item.contact) {
    const footerMeta = document.createElement("div");
    footerMeta.className = "pt-3 border-t border-[#D8D0BE] space-y-1.5 text-xs text-[#24231F] min-w-0";

    if (item.location) {
      const locP = document.createElement("p");
      locP.className = "flex items-center gap-2 text-[#665D4E] min-w-0";
      const locSvg = buildMetaIcon([
        "M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
        "M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z",
      ]);
      locSvg.classList.add("text-[#24231F]");
      const locSpan = document.createElement("span");
      locSpan.className = "line-clamp-1 break-words min-w-0";
      locSpan.textContent = String(item.location);
      locP.append(locSvg, locSpan);
      footerMeta.appendChild(locP);
    }

    if (item.contact) {
      const contactP = document.createElement("p");
      contactP.className = "flex items-center gap-2 text-[#24231F] min-w-0";
      const contactSvg = buildMetaIcon([
        "M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z",
      ]);
      contactSvg.classList.add("text-[#665D4E]");
      const contactSpan = document.createElement("span");
      contactSpan.className = "line-clamp-1 break-all min-w-0";
      contactSpan.textContent = String(item.contact);
      contactP.append(contactSvg, contactSpan);
      footerMeta.appendChild(contactP);
    }

    body.appendChild(footerMeta);
  }

  article.append(media, body);
  return article;
}

// Escaped HTML string variant kept for backward compatibility
export function itemCard(item, type) {
  const placeholder = getPlaceholderUrl(item.title);
  const safeSrc = safeImageUrl(item.imageUrl, placeholder);
  const typeLabel = type === "lost" ? "Lost" : "Found";
  const typeBg    = type === "lost" ? "#EAE3D2" : "#24231F";
  const typeText  = type === "lost" ? "#24231F" : "#F8F5E9";
  return `
    <article class="editorial-card overflow-hidden flex flex-col group min-w-0">
      <div class="relative h-48 overflow-hidden bg-[#EAE3D2] border-b border-[#D8D0BE]">
        <img
          src="${escapeHtml(safeSrc)}"
          alt="${escapeHtml(item.title)}"
          class="w-full h-full object-cover editorial-photo group-hover:scale-[1.03]"
        />
        <div class="absolute top-3 left-3">
          <span
            style="
              display:inline-block;
              padding:3px 9px;
              border-radius:2px;
              font-size:10px;
              font-weight:600;
              letter-spacing:0.12em;
              text-transform:uppercase;
              background:${typeBg};
              border:1px solid #24231F;
              color:${typeText};
              font-family:'DM Sans',sans-serif;
            "
          >
            ${escapeHtml(typeLabel)}
          </span>
        </div>
        <div class="absolute top-3 right-3">
          ${statusBadge(item.status)}
        </div>
        <div class="absolute bottom-3 left-3">
          ${categoryIcon(item.category)}
        </div>
      </div>
      <div class="p-5 flex flex-col flex-1 min-w-0">
        <div class="flex items-center justify-between gap-2 mb-2 min-w-0">
          <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#665D4E] truncate min-w-0">
            ${escapeHtml(item.category || "other")}
          </span>
          <span class="text-[11px] text-[#665D4E] shrink-0">
            ${escapeHtml(formatDate(item.createdAt))}
          </span>
        </div>
        <h3 class="font-display text-[#24231F] font-semibold text-lg leading-snug mb-2 line-clamp-1 break-words">
          ${escapeHtml(item.title)}
        </h3>
        <p class="text-[#665D4E] text-xs leading-relaxed mb-4 flex-1 line-clamp-2 break-words">
          ${escapeHtml(item.description || "")}
        </p>
        ${(item.location || item.contact) ? `
          <div class="pt-3 border-t border-[#D8D0BE] space-y-1.5 text-xs text-[#24231F] min-w-0">
            ${item.location ? `<p class="flex items-center gap-2 text-[#665D4E] min-w-0"><span class="line-clamp-1 break-words min-w-0">${escapeHtml(item.location)}</span></p>` : ""}
            ${item.contact ? `<p class="flex items-center gap-2 text-[#24231F] min-w-0"><span class="line-clamp-1 break-all min-w-0">${escapeHtml(item.contact)}</span></p>` : ""}
          </div>
        ` : ""}
      </div>
    </article>
  `;
}

export function renderItemCards(container, items, type) {
  container.replaceChildren(...items.map((item) => createItemCard(item, type)));
}

// ── Render Skeletons ──────────────────────────────────────────
export function renderSkeletons(container, count = 8) {
  const nodes = Array.from({ length: count }, () => {
    const card = document.createElement("div");
    card.className = "editorial-card overflow-hidden animate-pulse";

    const imgBox = document.createElement("div");
    imgBox.className = "h-48 bg-[#EAE3D2] border-b border-[#D8D0BE]";

    const body = document.createElement("div");
    body.className = "p-5 space-y-3";

    const line1 = document.createElement("div");
    line1.className = "h-3 bg-[#EAE3D2] w-1/3";
    const line2 = document.createElement("div");
    line2.className = "h-5 bg-[#EAE3D2] w-3/4";
    const line3 = document.createElement("div");
    line3.className = "h-3 bg-[#EAE3D2] w-full";
    const line4 = document.createElement("div");
    line4.className = "h-3 bg-[#EAE3D2] w-1/2";

    body.append(line1, line2, line3, line4);
    card.append(imgBox, body);
    return card;
  });

  container.replaceChildren(...nodes);
}

// ── Init Search Page ──────────────────────────────────────────
export async function initSearch(type) {
  const grid       = document.getElementById("itemsGrid");
  const searchIn   = document.getElementById("searchInput");
  const catFilter  = document.getElementById("categoryFilter");
  const statFilter = document.getElementById("statusFilter");
  const sortSel    = document.getElementById("sortSelect");
  const countEl    = document.getElementById("resultCount");

  let requestSeq = 0;
  let searchTimer = null;

  async function loadItems() {
    const currentReq = ++requestSeq;
    renderSkeletons(grid);

    try {
      const items = await fetchPosts(type, {
        search:   (searchIn?.value || "").trim(),
        category: catFilter?.value  || "all",
        status:   statFilter?.value || "all",
        sort:     sortSel?.value    || "newest",
      });

      if (currentReq !== requestSeq) return;

      if (countEl) countEl.textContent = `${items.length} item${items.length !== 1 ? "s" : ""}`;

      if (!items.length) {
        renderEmptyState(grid, "No items match your search.");
        return;
      }
      renderItemCards(grid, items, type);
    } catch (e) {
      if (currentReq !== requestSeq) return;
      console.error(e);
      if (countEl) countEl.textContent = "0 items";
      renderEmptyState(grid, "Could not load items. Make sure the backend server is running and try again.");
    }
  }

  searchIn?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadItems, 250);
  });
  catFilter?.addEventListener("change", loadItems);
  statFilter?.addEventListener("change", loadItems);
  sortSel?.addEventListener("change", loadItems);

  await loadItems();
}
