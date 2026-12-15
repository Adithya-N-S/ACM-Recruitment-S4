// ============================================================
// ui.js — Shared UI helpers: toast, spinner, badges, sanitization
// ============================================================

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

// ── HTML Escaping & Safe URL Helpers ──────────────────────────
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

export function safeImageUrl(url, fallback = "") {
  if (typeof url !== "string" || !url.trim()) return fallback;
  try {
    const parsed = new URL(url.trim());
    const configured = window.APP_CONFIG?.SUPABASE_URL
      ? new URL(window.APP_CONFIG.SUPABASE_URL)
      : null;
    const isHttps = parsed.protocol === "https:";
    const matchesHost = configured
      ? parsed.origin === configured.origin
      : parsed.hostname.endsWith(".supabase.co");
    const isItemImagesBucket = parsed.pathname.startsWith("/storage/v1/object/public/item-images/");

    if (isHttps && matchesHost && isItemImagesBucket) {
      return parsed.href;
    }
  } catch (_err) {
    // Reject malformed URLs
  }
  return fallback;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createSvgElement(attrs, children) {
  const svg = document.createElementNS(SVG_NS, "svg");
  for (const [k, v] of Object.entries(attrs)) {
    svg.setAttribute(k, String(v));
  }
  for (const child of children) {
    const el = document.createElementNS(SVG_NS, child.tag);
    for (const [k, v] of Object.entries(child.attrs)) {
      el.setAttribute(k, String(v));
    }
    svg.appendChild(el);
  }
  return svg;
}

// ── Toast Notifications ───────────────────────────────────────
let toastTimeout = null;
export function showToast(message, type = "info") {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.style.cssText = `
      position: fixed; bottom: 16px; right: 16px; left: 16px; z-index: 99999;
      display: flex; align-items: center; gap: 12px;
      padding: 14px 18px; border-radius: 2px; font-size: 13px; font-weight: 500;
      transition: all 0.25s ease; transform: translateY(100px); opacity: 0;
      border: 1px solid #24231F; width: auto; max-width: 380px; margin-left: auto;
      font-family: 'DM Sans', sans-serif; letter-spacing: 0.01em;
      word-break: break-word;
    `;
    document.body.appendChild(toast);
  }

  const variants = {
    success: { bg: "#24231F", border: "#24231F", text: "#F8F5E9", accent: "#EAE3D2", icon: "✓" },
    error:   { bg: "#F8F5E9", border: "#24231F", text: "#24231F", accent: "#7A2E22", icon: "✕" },
    info:    { bg: "#EAE3D2", border: "#24231F", text: "#24231F", accent: "#24231F", icon: "•" },
  };
  const v = variants[type] || variants.info;

  toast.style.background  = v.bg;
  toast.style.borderColor = v.border;
  toast.style.color       = v.text;

  const iconSpan = document.createElement("span");
  iconSpan.style.cssText = `color:${v.accent};font-size:14px;font-weight:700;line-height:1;`;
  iconSpan.textContent = v.icon;

  const msgSpan = document.createElement("span");
  msgSpan.textContent = String(message ?? "");

  toast.replaceChildren(iconSpan, msgSpan);

  requestAnimationFrame(() => {
    toast.style.transform = "translateY(0)";
    toast.style.opacity   = "1";
  });

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.style.transform = "translateY(100px)";
    toast.style.opacity   = "0";
  }, 3500);
}

// ── Global Spinner ────────────────────────────────────────────
export function showSpinner() {
  const s = document.getElementById("globalSpinner");
  if (s) s.style.display = "flex";
}
export function hideSpinner() {
  const s = document.getElementById("globalSpinner");
  if (s) s.style.display = "none";
}

// ── Confirm Dialog ────────────────────────────────────────────
export function showConfirm(title, message, onConfirm) {
  const existing = document.getElementById("confirmModal");
  if (existing) existing.remove();

  const modal = document.createElement("div");
  modal.id = "confirmModal";

  const backdrop = document.createElement("div");
  backdrop.style.cssText = "position:fixed;inset:0;background:rgba(36,35,31,0.45);z-index:99998;display:flex;align-items:center;justify-content:center;padding:16px;";

  const box = document.createElement("div");
  box.style.cssText = "background:#F8F5E9;border:1px solid #24231F;border-radius:2px;padding:32px;max-width:380px;width:100%;font-family:'DM Sans',sans-serif;";

  const kicker = document.createElement("p");
  kicker.style.cssText = "font-size:11px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:#8B806D;margin-bottom:8px;";
  kicker.textContent = "Confirmation";

  const heading = document.createElement("h3");
  heading.style.cssText = "font-family:'Playfair Display',Georgia,serif;color:#24231F;font-size:22px;font-weight:600;margin-bottom:10px;";
  heading.textContent = String(title ?? "");

  const body = document.createElement("p");
  body.style.cssText = "color:#8B806D;font-size:14px;margin-bottom:28px;line-height:1.6;";
  body.textContent = String(message ?? "");

  const btnRow = document.createElement("div");
  btnRow.style.cssText = "display:flex;gap:12px;";

  const cancelBtn = document.createElement("button");
  cancelBtn.id = "confirmCancel";
  cancelBtn.type = "button";
  cancelBtn.style.cssText = "flex:1;padding:11px 16px;border-radius:2px;border:1px solid #D8D0BE;background:#F8F5E9;color:#24231F;font-size:13px;font-weight:500;cursor:pointer;font-family:'DM Sans',sans-serif;";
  cancelBtn.textContent = "Cancel";
  cancelBtn.onclick = () => modal.remove();

  const okBtn = document.createElement("button");
  okBtn.id = "confirmOk";
  okBtn.type = "button";
  okBtn.style.cssText = "flex:1;padding:11px 16px;border-radius:2px;border:1px solid #24231F;background:#24231F;color:#F8F5E9;font-size:13px;font-weight:500;cursor:pointer;font-family:'DM Sans',sans-serif;";
  okBtn.textContent = "Delete";
  okBtn.onclick = () => { modal.remove(); onConfirm(); };

  btnRow.append(cancelBtn, okBtn);
  box.append(kicker, heading, body, btnRow);
  backdrop.appendChild(box);
  modal.appendChild(backdrop);
  document.body.appendChild(modal);
}

// ── Status Badge ──────────────────────────────────────────────
const STATUS_STYLES = {
  open:     { label: "Open",     bg: "#F8F5E9", border: "#24231F", color: "#24231F" },
  claimed:  { label: "Claimed",  bg: "#EAE3D2", border: "#8B806D", color: "#24231F" },
  reunited: { label: "Reunited", bg: "#24231F", border: "#24231F", color: "#F8F5E9" },
  archived: { label: "Archived", bg: "#EAE3D2", border: "#D8D0BE", color: "#8B806D" },
};

export function createStatusBadge(status) {
  const key = Object.prototype.hasOwnProperty.call(STATUS_STYLES, status) ? status : "open";
  const s = STATUS_STYLES[key];
  const span = document.createElement("span");
  span.style.cssText = `display:inline-block;padding:3px 9px;border-radius:2px;font-size:10px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;background:${s.bg};border:1px solid ${s.border};color:${s.color};font-family:'DM Sans',sans-serif;`;
  span.textContent = s.label;
  return span;
}

export function statusBadge(status) {
  const key = Object.prototype.hasOwnProperty.call(STATUS_STYLES, status) ? status : "open";
  const s = STATUS_STYLES[key];
  return `<span style="display:inline-block;padding:3px 9px;border-radius:2px;font-size:10px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;background:${s.bg};border:1px solid ${s.border};color:${s.color};font-family:'DM Sans',sans-serif;">${escapeHtml(s.label)}</span>`;
}

// ── Format Date ───────────────────────────────────────────────
export function formatDate(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const now = new Date();
  const diff = Math.floor((now - d) / 1000);
  if (diff < 60)    return "just now";
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// ── Category Icon (Minimal Monochrome Editorial SVG) ──────────
const CATEGORY_SHAPES = {
  electronics: [
    { tag: "rect", attrs: { x: 2, y: 3, width: 20, height: 14, rx: 1 } },
    { tag: "path", attrs: { d: "M8 21h8M12 17v4" } },
  ],
  clothing: [
    { tag: "path", attrs: { d: "M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" } },
  ],
  jewelry: [
    { tag: "circle", attrs: { cx: 12, cy: 14, r: 7 } },
    { tag: "path", attrs: { d: "M9 7l3-4 3 4" } },
  ],
  documents: [
    { tag: "path", attrs: { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" } },
    { tag: "polyline", attrs: { points: "14 2 14 8 20 8" } },
    { tag: "line", attrs: { x1: 8, y1: 13, x2: 16, y2: 13 } },
    { tag: "line", attrs: { x1: 8, y1: 17, x2: 13, y2: 17 } },
  ],
  bags: [
    { tag: "path", attrs: { d: "M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" } },
    { tag: "line", attrs: { x1: 3, y1: 6, x2: 21, y2: 6 } },
    { tag: "path", attrs: { d: "M16 10a4 4 0 0 1-8 0" } },
  ],
  keys: [
    { tag: "circle", attrs: { cx: 7.5, cy: 15.5, r: 5.5 } },
    { tag: "path", attrs: { d: "m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3" } },
  ],
  wallet: [
    { tag: "path", attrs: { d: "M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z" } },
    { tag: "path", attrs: { d: "M16 14h.01" } },
    { tag: "path", attrs: { d: "M2 9V6a2 2 0 0 1 2-2h14" } },
  ],
  pet: [
    { tag: "circle", attrs: { cx: 11, cy: 4, r: 2 } },
    { tag: "circle", attrs: { cx: 18, cy: 8, r: 2 } },
    { tag: "circle", attrs: { cx: 20, cy: 16, r: 2 } },
    { tag: "path", attrs: { d: "M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" } },
  ],
  other: [
    { tag: "path", attrs: { d: "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" } },
  ],
};

export function createCategoryIcon(cat) {
  const key = Object.prototype.hasOwnProperty.call(CATEGORY_SHAPES, cat) ? cat : "other";
  const span = document.createElement("span");
  span.title = key;
  span.style.cssText = "display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;background:#F8F5E9;border:1px solid #24231F;border-radius:2px;color:#24231F;";
  const svg = createSvgElement(
    {
      width: 14,
      height: 14,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    },
    CATEGORY_SHAPES[key]
  );
  span.appendChild(svg);
  return span;
}

export function categoryIcon(cat) {
  return createCategoryIcon(cat).outerHTML;
}

// ── Empty State ───────────────────────────────────────────────
export function renderEmptyState(container, message) {
  const wrapper = document.createElement("div");
  wrapper.className = "col-span-full text-center py-20 border border-[#D8D0BE] bg-[#EAE3D2]/40";

  const iconBox = document.createElement("div");
  iconBox.className = "inline-flex items-center justify-center w-11 h-11 border border-[#D8D0BE] bg-[#F8F5E9] text-[#8B806D] mb-4";
  iconBox.appendChild(
    createSvgElement(
      { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.5" },
      [
        { tag: "circle", attrs: { cx: 11, cy: 11, r: 8 } },
        { tag: "path", attrs: { d: "m21 21-4.3-4.3" } },
      ]
    )
  );

  const text = document.createElement("p");
  text.className = "text-[#665D4E] text-sm font-body break-words";
  text.textContent = String(message ?? "");

  wrapper.append(iconBox, text);
  container.replaceChildren(wrapper);
}
