import { supabase } from "./supabase.js";
import { showToast, showSpinner, hideSpinner } from "./ui.js";

const API_BASE = (window.APP_CONFIG?.API_BASE_URL || "http://localhost:5000").replace(/\/+$/, "");

async function getAccessToken() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || null;
}

async function apiRequest(path, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (options.auth || options.optionalAuth) {
    const token = await getAccessToken();
    if (options.auth && !token) {
      const err = new Error("Please log in to continue.");
      err.status = 401;
      throw err;
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(payload?.error || `Request failed (${res.status}).`);
    err.status = res.status;
    throw err;
  }

  return payload;
}

export async function uploadImage(file, userId, onProgress) {
  const ext = (file.name.split(".").pop() || "jpg").replace(/[^a-zA-Z0-9]/g, "");
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("item-images").upload(path, file, { upsert: false, contentType: file.type });
  if (error) throw error;
  onProgress?.(100);
  const { data } = supabase.storage.from("item-images").getPublicUrl(path);
  return { url: data.publicUrl, path };
}

export async function createPost(type, data, imageFile, userId, onProgress) {
  showSpinner();
  let uploadedPath;
  try {
    let imageUrl = "";
    let imagePath = "";
    if (imageFile) {
      const image = await uploadImage(imageFile, userId, onProgress);
      uploadedPath = image.path;
      imageUrl = image.url;
      imagePath = image.path;
    }

    const created = await apiRequest("/api/items", {
      method: "POST",
      auth: true,
      body: {
        kind: type,
        title: data.title,
        category: data.category,
        description: data.description,
        location: data.location || "",
        date: data.date || "",
        contact: data.contact || "",
        imageUrl,
        imagePath,
      },
    });

    showToast("Post created successfully! 🎉", "success");
    return created.id;
  } catch (err) {
    if (uploadedPath) await supabase.storage.from("item-images").remove([uploadedPath]);
    console.error(err);
    showToast(err.message || "Failed to create post. Please try again.", "error");
    return null;
  } finally {
    hideSpinner();
  }
}

export async function fetchPosts(type, filters = {}) {
  const params = new URLSearchParams();
  if (type) params.set("kind", type);
  if (filters.category && filters.category !== "all") params.set("category", filters.category);
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  if (filters.search) params.set("search", filters.search);
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.limit) params.set("limit", String(filters.limit));

  const wantsMine = Boolean(filters.mine || filters.userId);
  if (wantsMine) params.set("mine", "true");

  const qs = params.toString();
  return apiRequest(`/api/items${qs ? `?${qs}` : ""}`, {
    auth: wantsMine,
    optionalAuth: !wantsMine,
  });
}

export async function fetchPost(type, id) {
  const qs = type ? `?kind=${encodeURIComponent(type)}` : "";
  try {
    return await apiRequest(`/api/items/${encodeURIComponent(id)}${qs}`, { optionalAuth: true });
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

export async function updatePostStatus(type, id, status) {
  try {
    const updated = await apiRequest(`/api/items/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      auth: true,
      body: { status },
    });
    showToast(`Status updated to "${status}".`, "success");
    return updated;
  } catch (err) {
    showToast(err.message || "Could not update status.", "error");
    throw err;
  }
}

export async function updatePost(type, id, data, options = {}) {
  showSpinner();
  const { imageFile = null, removeImage = false, userId = "", onProgress } = options;
  let uploadedPath;
  try {
    const body = {
      kind: type,
      title: data.title,
      category: data.category,
      description: data.description,
      location: data.location || "",
      date: data.date || "",
      contact: data.contact || "",
    };

    if (imageFile) {
      if (!userId) throw new Error("Please log in to upload an image.");
      const image = await uploadImage(imageFile, userId, onProgress);
      uploadedPath = image.path;
      body.imageUrl = image.url;
      body.imagePath = image.path;
    } else if (removeImage) {
      body.removeImage = true;
    }

    await apiRequest(`/api/items/${encodeURIComponent(id)}`, {
      method: "PUT",
      auth: true,
      body,
    });
    showToast("Post updated successfully.", "success");
    return true;
  } catch (err) {
    if (uploadedPath) await supabase.storage.from("item-images").remove([uploadedPath]);
    console.error(err);
    showToast(err.message || "Failed to update post.", "error");
    return false;
  } finally {
    hideSpinner();
  }
}

export async function deletePost(type, id, _imagePath) {
  showSpinner();
  try {
    await apiRequest(`/api/items/${encodeURIComponent(id)}`, {
      method: "DELETE",
      auth: true,
    });
    showToast("Post deleted.", "info");
    return true;
  } catch (err) {
    console.error(err);
    showToast(err.message || "Failed to delete post.", "error");
    return false;
  } finally {
    hideSpinner();
  }
}

export async function fetchRecentPosts(type, count = 6) {
  return fetchPosts(type, { limit: count });
}
