// ============================================================
// dashboard.js — User dashboard: My Lost & Found Items
// ============================================================
import { fetchPosts, deletePost, updatePostStatus } from "./posts.js";
import { requireAuth }                              from "./auth.js";
import {
  safeImageUrl,
  showToast,
  showConfirm,
  createStatusBadge,
  formatDate,
  createCategoryIcon,
  renderEmptyState,
} from "./ui.js";

let currentUser = null;
let activeTab   = "lost";
let userPosts   = { lost: [], found: [] };

export async function initDashboard() {
  currentUser = await requireAuth();
  updateUserInfo();
  bindTabs();
  const ok = await loadBothTabs();
  if (ok) renderTab(activeTab);
}

function updateUserInfo() {
  const nameEl   = document.getElementById("userName");
  const emailEl  = document.getElementById("userEmail");
  const avatarEl = document.getElementById("userAvatar");
  if (nameEl)   nameEl.textContent   = currentUser.user_metadata?.display_name || "User";
  if (emailEl)  emailEl.textContent  = currentUser.email;
  if (avatarEl) avatarEl.textContent = (currentUser.user_metadata?.display_name || "U")[0].toUpperCase();
}

async function loadBothTabs() {
  const grid = document.getElementById("dashGrid");
  try {
    const [lost, found] = await Promise.all([
      fetchPosts("lost",  { mine: true }),
      fetchPosts("found", { mine: true }),
    ]);
    userPosts.lost  = lost;
    userPosts.found = found;
    updateStats();
    return true;
  } catch (err) {
    console.error(err);
    showToast(err.message || "Could not load your dashboard items.", "error");
    if (grid) renderEmptyState(grid, "Could not load your items. Make sure the backend server is running and try again.");
    return false;
  }
}

function updateStats() {
  const all   = [...userPosts.lost, ...userPosts.found];
  const open  = all.filter(i => i.status === "open").length;
  const reun  = all.filter(i => i.status === "reunited").length;

  const lostCount  = document.getElementById("lostCount");
  const foundCount = document.getElementById("foundCount");
  const totalEl    = document.getElementById("statTotal");
  const openEl     = document.getElementById("statOpen");
  const reunEl     = document.getElementById("statReunited");

  if (lostCount)  lostCount.textContent  = userPosts.lost.length;
  if (foundCount) foundCount.textContent = userPosts.found.length;
  if (totalEl)    totalEl.textContent    = all.length;
  if (openEl)     openEl.textContent     = open;
  if (reunEl)     reunEl.textContent     = reun;
}

function bindTabs() {
  document.querySelectorAll("[data-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll("[data-tab]").forEach(b => {
        b.classList.toggle("tab-active", b === btn);
      });
      renderTab(activeTab);
    });
  });
}

function renderTab(type) {
  const grid = document.getElementById("dashGrid");
  if (!grid) return;
  const items = userPosts[type];

  if (!items.length) {
    renderEmptyState(grid, `No ${type} items have been posted yet.`);
    return;
  }

  grid.replaceChildren(...items.map(item => createDashCard(item, type)));
  attachCardActions();
}

function createDashCard(item, type) {
  const placeholder = `https://ui-avatars.com/api/?name=${encodeURIComponent(String(item.title || "Item"))}&background=EAE3D2&color=24231F&size=400`;
  const safeSrc = safeImageUrl(item.imageUrl, placeholder);
  const isOwner = currentUser && item.userId === currentUser.id;

  const article = document.createElement("article");
  article.className = "editorial-card overflow-hidden flex flex-col group min-w-0";

  // Media header
  const media = document.createElement("div");
  media.className = "relative h-44 overflow-hidden bg-[#EAE3D2] border-b border-[#D8D0BE]";

  const img = document.createElement("img");
  img.src = safeSrc;
  img.alt = String(item.title || "");
  img.className = "w-full h-full object-cover editorial-photo group-hover:scale-[1.03]";
  img.addEventListener("error", () => {
    if (img.src !== placeholder) img.src = placeholder;
  });

  const statusWrap = document.createElement("div");
  statusWrap.className = "absolute top-3 right-3";
  statusWrap.appendChild(createStatusBadge(item.status));

  const catIconWrap = document.createElement("div");
  catIconWrap.className = "absolute bottom-3 left-3";
  catIconWrap.appendChild(createCategoryIcon(item.category));

  media.append(img, statusWrap, catIconWrap);

  // Body
  const body = document.createElement("div");
  body.className = "p-5 flex flex-col flex-1 min-w-0";

  const metaTop = document.createElement("div");
  metaTop.className = "flex items-center justify-between gap-2 mb-1.5 min-w-0";

  const catLabel = document.createElement("span");
  catLabel.className = "text-[11px] font-semibold uppercase tracking-[0.14em] text-[#665D4E] truncate min-w-0";
  catLabel.textContent = String(item.category || "other");

  const dateLabel = document.createElement("span");
  dateLabel.className = "text-[11px] text-[#665D4E] shrink-0";
  dateLabel.textContent = formatDate(item.createdAt);

  metaTop.append(catLabel, dateLabel);

  const titleEl = document.createElement("h3");
  titleEl.className = "font-display text-[#24231F] font-semibold text-base mb-1.5 line-clamp-1 break-words";
  titleEl.textContent = String(item.title || "");

  const descEl = document.createElement("p");
  descEl.className = "text-[#665D4E] text-xs mb-4 flex-1 line-clamp-2 leading-relaxed break-words";
  descEl.textContent = String(item.description || "");

  body.append(metaTop, titleEl, descEl);

  if (isOwner) {
    const statusLabel = document.createElement("label");
    statusLabel.className = "block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#665D4E] mb-1.5";
    statusLabel.textContent = "Status";

    const sel = document.createElement("select");
    sel.dataset.statusId = String(item.id);
    sel.dataset.statusType = type;
    sel.className = "input-field w-full mb-3 text-xs px-3 py-2 cursor-pointer";

    for (const [val, text] of [["open", "Open"], ["claimed", "Claimed"], ["reunited", "Reunited"]]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = text;
      if (item.status === val) opt.selected = true;
      sel.appendChild(opt);
    }

    const actions = document.createElement("div");
    actions.className = "flex gap-2";

    const editLink = document.createElement("a");
    editLink.href = `post.html?type=${encodeURIComponent(type)}&id=${encodeURIComponent(item.id)}&edit=1`;
    editLink.className = "btn-outline flex-1 py-2 text-xs font-medium text-center";
    editLink.textContent = "Edit";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.dataset.delete = String(item.id);
    delBtn.dataset.deleteType = type;
    delBtn.dataset.deletePath = String(item.imagePath || "");
    delBtn.className = "flex-1 py-2 border border-[#D8D0BE] text-[#665D4E] hover:border-[#24231F] hover:text-[#24231F] hover:bg-[#EAE3D2]/60 text-xs font-medium transition-colors rounded-[2px]";
    delBtn.textContent = "Delete";

    actions.append(editLink, delBtn);
    body.append(statusLabel, sel, actions);
  } else {
    const notice = document.createElement("div");
    notice.className = "text-xs text-[#665D4E]";
    notice.textContent = "Posted by another user";
    body.appendChild(notice);
  }

  article.append(media, body);
  return article;
}

function attachCardActions() {
  const grid = document.getElementById("dashGrid");

  // Status change
  grid.querySelectorAll("[data-status-id]").forEach(sel => {
    sel.addEventListener("change", async () => {
      const item = userPosts[sel.dataset.statusType].find(i => i.id === sel.dataset.statusId);
      const prevStatus = item ? item.status : "open";
      try {
        await updatePostStatus(sel.dataset.statusType, sel.dataset.statusId, sel.value);
        if (item) {
          item.status = sel.value;
          updateStats();
        }
      } catch (_err) {
        sel.value = prevStatus;
      }
    });
  });

  // Delete
  grid.querySelectorAll("[data-delete]").forEach(btn => {
    btn.addEventListener("click", () => {
      showConfirm("Delete Post", "This action cannot be undone. Are you sure?", async () => {
        const ok = await deletePost(btn.dataset.deleteType, btn.dataset.delete, btn.dataset.deletePath);
        if (ok) {
          userPosts[btn.dataset.deleteType] = userPosts[btn.dataset.deleteType].filter(i => i.id !== btn.dataset.delete);
          renderTab(activeTab);
          updateStats();
        }
      });
    });
  });
}
