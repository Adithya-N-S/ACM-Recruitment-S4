import "dotenv/config";
import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";

const PORT = Number(process.env.PORT) || 5000;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_ANON_KEY in environment variables.");
  process.exit(1);
}

let SUPABASE_ORIGIN;
try {
  SUPABASE_ORIGIN = new URL(SUPABASE_URL).origin;
} catch (_err) {
  console.error("Invalid SUPABASE_URL in environment variables.");
  process.exit(1);
}
const ITEM_IMAGES_PUBLIC_PREFIX = "/storage/v1/object/public/item-images/";

const app = express();

// Allow configured origins (supports comma-separated list or *)
const corsOrigins = (process.env.CORS_ORIGIN || "*")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: corsOrigins.includes("*") ? "*" : corsOrigins,
  })
);
app.use(express.json({ limit: "1mb" }));

// Public Supabase client (never uses service_role key)
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Per-request client that forwards the caller's JWT so Postgres/Storage RLS is enforced
function createUserClient(token) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const VALID_KINDS = new Set(["lost", "found"]);
const VALID_STATUSES = new Set(["open", "claimed", "reunited", "archived"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Deliberately omit app_users join so public anon reads never hit table permission errors
const ITEM_SELECT = "*, categories(slug), locations(name), item_images(public_url,storage_path)";

function extractBearerToken(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function validateImageFields(body, authUserId) {
  if (body.imageUrl !== undefined && body.imageUrl !== null && typeof body.imageUrl !== "string") {
    return { error: "imageUrl must be a string." };
  }
  if (body.imagePath !== undefined && body.imagePath !== null && typeof body.imagePath !== "string") {
    return { error: "imagePath must be a string." };
  }

  const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  const imagePath = typeof body.imagePath === "string" ? body.imagePath.trim() : "";

  if (imageUrl) {
    let parsed;
    try {
      parsed = new URL(imageUrl);
    } catch (_err) {
      return { error: "Invalid imageUrl." };
    }
    const objectKey = parsed.pathname.startsWith(ITEM_IMAGES_PUBLIC_PREFIX)
      ? parsed.pathname.slice(ITEM_IMAGES_PUBLIC_PREFIX.length)
      : "";
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== SUPABASE_ORIGIN ||
      !objectKey ||
      objectKey.includes("..")
    ) {
      return { error: "imageUrl must be an HTTPS URL from this project's item-images bucket." };
    }
  }

  if (imagePath) {
    const requiredPrefix = `${authUserId}/`;
    if (
      !imagePath.startsWith(requiredPrefix) ||
      imagePath.length <= requiredPrefix.length ||
      imagePath.includes("..") ||
      imagePath.includes("\\")
    ) {
      return { error: "imagePath must belong to the authenticated user's folder." };
    }
  }

  return { imageUrl, imagePath };
}

function normalizeItem(row, authProfile = null) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.categories?.slug || "other",
    location: row.locations?.name || "",
    date: row.occurred_on || "",
    contact: row.contact || "",
    status: row.status,
    createdAt: row.created_at,
    userId: authProfile && row.owner_id === authProfile.profileId ? authProfile.authUserId : "",
    imageUrl: row.item_images?.[0]?.public_url || "",
    imagePath: row.item_images?.[0]?.storage_path || "",
  };
}

async function resolveAuthContext(token) {
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    return { error: "Invalid or expired authentication token.", status: 401 };
  }

  const userClient = createUserClient(token);
  const { data: profile, error: profileError } = await userClient
    .from("app_users")
    .select("id")
    .eq("supabase_auth_user_id", data.user.id)
    .single();

  if (profileError || !profile) {
    return { error: "User profile not found.", status: 403 };
  }

  return {
    user: data.user,
    profileId: profile.id,
    authUserId: data.user.id,
    client: userClient,
  };
}

async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: "Authorization Bearer token is required." });
    }

    const auth = await resolveAuthContext(token);
    if (auth.error) {
      return res.status(auth.status).json({ error: auth.error });
    }

    req.user = auth.user;
    req.profileId = auth.profileId;
    req.supabase = auth.client;
    next();
  } catch (err) {
    next(err);
  }
}

async function getOptionalAuth(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  const auth = await resolveAuthContext(token);
  return auth.error ? null : auth;
}

async function resolveCategoryId(client, slug) {
  const { data, error } = await client
    .from("categories")
    .select("id")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();

  if (error) throw error;
  return data ? data.id : null;
}

// ── Health Check ─────────────────────────────────────────────
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

// ── List Items (with kind, category, status, search, sort, limit) ─
app.get("/api/items", async (req, res, next) => {
  try {
    const { kind, category, status, search, sort, limit, mine } = req.query;

    if (kind && kind !== "all" && !VALID_KINDS.has(kind)) {
      return res.status(400).json({ error: "Invalid kind. Must be 'lost' or 'found'." });
    }
    if (status && status !== "all" && !VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: "Invalid status." });
    }

    let parsedLimit = null;
    if (limit !== undefined && limit !== "") {
      parsedLimit = Number.parseInt(limit, 10);
      if (!Number.isInteger(parsedLimit) || parsedLimit <= 0) {
        return res.status(400).json({ error: "Invalid limit. Must be a positive integer." });
      }
      parsedLimit = Math.min(parsedLimit, 200);
    }

    const auth = await getOptionalAuth(req);
    const wantsMine = mine === "true" || mine === "1";
    if (wantsMine && !auth) {
      return res.status(401).json({ error: "Authentication required for mine=true." });
    }

    const client = auth ? auth.client : supabase;
    let query = client
      .from("items")
      .select(ITEM_SELECT)
      .order("created_at", { ascending: sort === "oldest" });

    if (kind && kind !== "all") {
      query = query.eq("kind", kind);
    }
    if (status && status !== "all") {
      query = query.eq("status", status);
    }
    if (wantsMine) {
      query = query.eq("owner_id", auth.profileId);
    }
    if (category && category !== "all") {
      const catId = await resolveCategoryId(client, String(category).trim());
      if (!catId) {
        return res.status(400).json({ error: "Invalid category." });
      }
      query = query.eq("category_id", catId);
    }

    const q = typeof search === "string" ? search.trim().toLowerCase() : "";
    if (!q && parsedLimit) {
      query = query.limit(parsedLimit);
    }

    const { data, error } = await query;
    if (error) throw error;

    let items = (data || []).map((row) => normalizeItem(row, auth));

    if (q) {
      items = items.filter((item) =>
        [item.title, item.description, item.location, item.contact].some((field) =>
          (field || "").toLowerCase().includes(q)
        )
      );
      if (parsedLimit) {
        items = items.slice(0, parsedLimit);
      }
    }

    res.status(200).json(items);
  } catch (err) {
    next(err);
  }
});

// ── Get Single Item ──────────────────────────────────────────
app.get("/api/items/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    const { kind } = req.query;

    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: "Invalid item ID format." });
    }
    if (kind && !VALID_KINDS.has(kind)) {
      return res.status(400).json({ error: "Invalid kind. Must be 'lost' or 'found'." });
    }

    const auth = await getOptionalAuth(req);
    const client = auth ? auth.client : supabase;

    let query = client.from("items").select(ITEM_SELECT).eq("id", id);
    if (kind) {
      query = query.eq("kind", kind);
    }

    const { data, error } = await query.maybeSingle();
    if (error) throw error;

    if (!data) {
      return res.status(404).json({ error: "Item not found." });
    }

    res.status(200).json(normalizeItem(data, auth));
  } catch (err) {
    next(err);
  }
});

// ── Create Item ──────────────────────────────────────────────
app.post("/api/items", requireAuth, async (req, res, next) => {
  let createdItemId = null;

  try {
    const body = req.body || {};
    const kind = body.kind || body.type;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const locationName = typeof body.location === "string" ? body.location.trim() : "";
    const rawDate = body.date ?? body.occurred_on ?? "";
    const occurredOn = typeof rawDate === "string" ? rawDate.trim() : "";
    const contact = typeof body.contact === "string" ? body.contact.trim() : "";
    const imageCheck = validateImageFields(body, req.user.id);
    if (imageCheck.error) {
      return res.status(400).json({ error: imageCheck.error });
    }
    const { imageUrl, imagePath } = imageCheck;

    if (!VALID_KINDS.has(kind)) {
      return res.status(400).json({ error: "kind must be 'lost' or 'found'." });
    }
    if (!title || title.length > 200) {
      return res.status(400).json({ error: "title is required (1 to 200 characters)." });
    }
    if (!category) {
      return res.status(400).json({ error: "category is required." });
    }
    if (!description || description.length > 5000) {
      return res.status(400).json({ error: "description is required (1 to 5000 characters)." });
    }
    if (occurredOn && !DATE_RE.test(occurredOn)) {
      return res.status(400).json({ error: "date must be in YYYY-MM-DD format." });
    }

    const categoryId = await resolveCategoryId(req.supabase, category);
    if (!categoryId) {
      return res.status(400).json({ error: "Unknown category slug." });
    }

    let locationId = null;
    if (locationName) {
      const { data: loc, error: locError } = await req.supabase
        .from("locations")
        .insert({ name: locationName })
        .select("id")
        .single();
      if (locError) throw locError;
      locationId = loc.id;
    }

    const { data: inserted, error: insertError } = await req.supabase
      .from("items")
      .insert({
        owner_id: req.profileId,
        category_id: categoryId,
        location_id: locationId,
        kind,
        title,
        description,
        occurred_on: occurredOn || null,
        contact: contact || null,
      })
      .select("id")
      .single();

    if (insertError) throw insertError;
    createdItemId = inserted.id;

    if (imagePath) {
      const { error: imageError } = await req.supabase.from("item_images").insert({
        item_id: createdItemId,
        storage_path: imagePath,
        public_url: imageUrl || null,
        alt_text: title,
      });
      if (imageError) {
        await req.supabase.from("items").delete().eq("id", createdItemId);
        throw imageError;
      }
    }

    const { data: fullItem, error: fetchError } = await req.supabase
      .from("items")
      .select(ITEM_SELECT)
      .eq("id", createdItemId)
      .single();

    if (fetchError) throw fetchError;

    const authProfile = { profileId: req.profileId, authUserId: req.user.id };
    res.status(201).json(normalizeItem(fullItem, authProfile));
  } catch (err) {
    next(err);
  }
});

// ── Update Item ──────────────────────────────────────────────
app.put("/api/items/:id", requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: "Invalid item ID format." });
    }

    const { data: existing, error: findError } = await req.supabase
      .from("items")
      .select("id, owner_id, location_id, kind, status, locations(name), item_images(id, storage_path, position)")
      .eq("id", id)
      .maybeSingle();

    if (findError) throw findError;
    if (!existing) {
      return res.status(404).json({ error: "Item not found." });
    }
    if (existing.owner_id !== req.profileId) {
      return res.status(403).json({ error: "You do not have permission to edit this item." });
    }

    const body = req.body || {};
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const locationName = typeof body.location === "string" ? body.location.trim() : "";
    const rawDate = body.date ?? body.occurred_on ?? "";
    const occurredOn = typeof rawDate === "string" ? rawDate.trim() : "";
    const contact = typeof body.contact === "string" ? body.contact.trim() : "";
    const kind = body.kind ?? body.type;
    const status = body.status;
    const removeImage = body.removeImage === true;
    const imageCheck = validateImageFields(body, req.user.id);
    if (imageCheck.error) {
      return res.status(400).json({ error: imageCheck.error });
    }
    const { imageUrl, imagePath } = imageCheck;

    if (!title || title.length > 200) {
      return res.status(400).json({ error: "title is required (1 to 200 characters)." });
    }
    if (!category) {
      return res.status(400).json({ error: "category is required." });
    }
    if (!description || description.length > 5000) {
      return res.status(400).json({ error: "description is required (1 to 5000 characters)." });
    }
    if (occurredOn && !DATE_RE.test(occurredOn)) {
      return res.status(400).json({ error: "date must be in YYYY-MM-DD format." });
    }
    if (kind !== undefined && !VALID_KINDS.has(kind)) {
      return res.status(400).json({ error: "kind must be 'lost' or 'found'." });
    }
    if (status !== undefined && !VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: "Invalid status." });
    }

    const categoryId = await resolveCategoryId(req.supabase, category);
    if (!categoryId) {
      return res.status(400).json({ error: "Unknown category slug." });
    }

    let locationId = null;
    if (locationName) {
      if (existing.location_id && existing.locations?.name === locationName) {
        locationId = existing.location_id;
      } else {
        const { data: loc, error: locError } = await req.supabase
          .from("locations")
          .insert({ name: locationName })
          .select("id")
          .single();
        if (locError) throw locError;
        locationId = loc.id;
      }
    }

    const updatePayload = {
      title,
      category_id: categoryId,
      description,
      location_id: locationId,
      occurred_on: occurredOn || null,
      contact: contact || null,
    };
    if (kind !== undefined) updatePayload.kind = kind;
    if (status !== undefined) updatePayload.status = status;

    const { error: updateError } = await req.supabase
      .from("items")
      .update(updatePayload)
      .eq("id", id);

    if (updateError) throw updateError;

    // Update image metadata if an image was replaced or removed
    if (imagePath) {
      const existingImages = existing.item_images || [];
      const oldImageIds = existingImages.map((img) => img.id).filter(Boolean);
      const oldPaths = existingImages
        .map((img) => img.storage_path)
        .filter((p) => p && p !== imagePath);
      const nextPosition =
        Math.max(0, ...existingImages.map((img) => Number(img.position) || 0)) + 1;

      // Insert new metadata first so old image stays intact if insertion fails
      const { error: insImgError } = await req.supabase.from("item_images").insert({
        item_id: id,
        storage_path: imagePath,
        public_url: imageUrl || null,
        alt_text: title,
        position: nextPosition,
      });
      if (insImgError) throw insImgError;

      if (oldImageIds.length) {
        const { error: delImgError } = await req.supabase
          .from("item_images")
          .delete()
          .in("id", oldImageIds);
        if (delImgError) throw delImgError;
      }

      if (oldPaths.length) {
        await req.supabase.storage.from("item-images").remove(oldPaths);
      }
    } else if (removeImage) {
      const oldPaths = (existing.item_images || [])
        .map((img) => img.storage_path)
        .filter(Boolean);

      const { error: delImgError } = await req.supabase
        .from("item_images")
        .delete()
        .eq("item_id", id);
      if (delImgError) throw delImgError;

      if (oldPaths.length) {
        await req.supabase.storage.from("item-images").remove(oldPaths);
      }
    }

    const { data: updatedItem, error: fetchError } = await req.supabase
      .from("items")
      .select(ITEM_SELECT)
      .eq("id", id)
      .single();

    if (fetchError) throw fetchError;

    const authProfile = { profileId: req.profileId, authUserId: req.user.id };
    res.status(200).json(normalizeItem(updatedItem, authProfile));
  } catch (err) {
    next(err);
  }
});

// ── Update Item Status ───────────────────────────────────────
app.patch("/api/items/:id/status", requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};

    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: "Invalid item ID format." });
    }
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({
        error: "Invalid status. Must be 'open', 'claimed', 'reunited', or 'archived'.",
      });
    }

    const { data: existing, error: findError } = await req.supabase
      .from("items")
      .select("id, owner_id")
      .eq("id", id)
      .maybeSingle();

    if (findError) throw findError;
    if (!existing) {
      return res.status(404).json({ error: "Item not found." });
    }
    if (existing.owner_id !== req.profileId) {
      return res.status(403).json({ error: "You do not have permission to update this item." });
    }

    const { error: updateError } = await req.supabase
      .from("items")
      .update({ status })
      .eq("id", id);

    if (updateError) throw updateError;

    const { data: updatedItem, error: fetchError } = await req.supabase
      .from("items")
      .select(ITEM_SELECT)
      .eq("id", id)
      .single();

    if (fetchError) throw fetchError;

    const authProfile = { profileId: req.profileId, authUserId: req.user.id };
    res.status(200).json(normalizeItem(updatedItem, authProfile));
  } catch (err) {
    next(err);
  }
});

// ── Delete Item ──────────────────────────────────────────────
app.delete("/api/items/:id", requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: "Invalid item ID format." });
    }

    const { data: existing, error: findError } = await req.supabase
      .from("items")
      .select("id, owner_id, item_images(storage_path)")
      .eq("id", id)
      .maybeSingle();

    if (findError) throw findError;
    if (!existing) {
      return res.status(404).json({ error: "Item not found." });
    }
    if (existing.owner_id !== req.profileId) {
      return res.status(403).json({ error: "You do not have permission to delete this item." });
    }

    const imagePaths = (existing.item_images || [])
      .map((img) => img.storage_path)
      .filter(Boolean);

    const { error: deleteError } = await req.supabase
      .from("items")
      .delete()
      .eq("id", id);

    if (deleteError) throw deleteError;

    let storageWarning = null;
    if (imagePaths.length > 0) {
      const { error: storageError } = await req.supabase.storage
        .from("item-images")
        .remove(imagePaths);
      if (storageError) {
        storageWarning = "Item deleted, but image cleanup from storage failed.";
      }
    }

    res.status(200).json({
      deleted: true,
      id,
      ...(storageWarning ? { warning: storageWarning } : {}),
    });
  } catch (err) {
    next(err);
  }
});

// ── 404 & Error Handlers ─────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found." });
});

app.use((err, _req, res, _next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON request body." });
  }
  console.error("Backend error:", err);
  res.status(500).json({ error: "Internal server error." });
});

app.listen(PORT, () => {
  console.log(`Lost & Found backend listening on http://localhost:${PORT}`);
});
