// apps/gallery/src/main.js
// Full “progressive” app: create bucket, upload, then manual "Load gallery".
// Uses service-role (admin) for bucket ops & uploads (DEV ONLY).
// Uses anon client for public reads if you toggle public; otherwise we use signed URLs.

import "./style.css";
import { createClient } from "@supabase/supabase-js";
import { supabase as anonClient } from "../lib/supabaseBrowserClient.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
const STUDIO_ORIGIN =
  import.meta.env.VITE_SUPABASE_STUDIO_URL ||
  "https://studio-chocolate.lafrime.foundation";
const PROJECT_REF = import.meta.env.VITE_SUPABASE_PROJECT_REF || "default";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const $ = (s) => document.querySelector(s);
const $bucketSelect = $("#bucketSelect");
const $createStatus = $("#createStatus");
const $uploadStatus = $("#uploadStatus");
const $studio = $("#studioLink");
const $dropZone = $("#dropZone");
const $fileInput = $("#fileInput");
const $gallery = $("#gallery");
const $galleryCount = $("#galleryCount");
const $empty = $("#emptyState");
const $lightbox = $("#lightbox");
const $lbImg = $("#lbImg");
const $lbCaption = $("#lbCaption");
const $lbClose = $("#lbClose");

function status(el, kind, msg) {
  el.className = "status " + (kind === "ok" ? "ok" : kind === "warn" ? "warn" : "");
  el.textContent = msg || "";
}

// ---- Runtime config diagnostics (self-host friendly) ----
(function diag() {
  const srkLen = SERVICE_ROLE_KEY?.length ?? 0;
  const urlOk = typeof SUPABASE_URL === "string" && /^https:\/\//i.test(SUPABASE_URL);
  console.log("[cfg:gallery]", {
    url: SUPABASE_URL,
    srk_len: srkLen,
    srk_head: SERVICE_ROLE_KEY?.slice(0, 16),
  });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    status($createStatus, "warn", "Missing config. Set VITE_SUPABASE_URL and VITE_SUPABASE_SERVICE_ROLE_KEY, then rebuild.");
  } else if (!urlOk) {
    status($createStatus, "warn", "Config error: VITE_SUPABASE_URL must start with https://");
  } else if (srkLen < 100) {
    status($createStatus, "warn", "Config error: Service role key looks truncated or undefined. Update .env and rebuild.");
  }
})();

const studioBucketUrl = (name) =>
  `${STUDIO_ORIGIN}/project/${PROJECT_REF}/storage/buckets/${encodeURIComponent(name)}`;

async function listBuckets() {
  const { data, error } = await admin.storage.listBuckets();
  if (error) throw error;
  return data;
}
function populateBuckets(list, defaultName) {
  $bucketSelect.innerHTML =
    `<option value="">-- Select a Bucket --</option>` +
    list.map((b) => `<option value="${b.name}">${b.name}</option>`).join("");
  if (defaultName) $bucketSelect.value = defaultName;
}

/* ---------- Create bucket ---------- */
async function ensureCreate() {
  const name = $("#bucketName").value.trim();
  if (!name) return status($createStatus, "warn", "Enter a name.");
  try {
    const buckets = await listBuckets();
    if (buckets.some((b) => b.name === name)) {
      status($createStatus, "warn", `Bucket "${name}" already exists.`);
      populateBuckets(buckets, name);
    } else {
      const { error } = await admin.storage.createBucket(name, { public: false });
      if (error) throw error;
      status($createStatus, "ok", `Bucket "${name}" created.`);
      const updated = await listBuckets();
      populateBuckets(updated, name);
    }
  } catch (err) {
    console.error(err);
    status(
      $createStatus,
      "warn",
      /signature verification failed/i.test(err.message)
        ? "Signature verification failed — ensure URL & service key belong to the same project, then rebuild."
        : err.message || "Create failed."
    );
  }
}

/* ---------- Upload ---------- */
let staged = [];
function addFiles(files) {
  for (const f of files) if (f.type.startsWith("image/")) staged.push(f);
  status($uploadStatus, "info", `${staged.length} image(s) staged.`);
}
async function doUpload() {
  $studio.innerHTML = "";
  const bucket = $bucketSelect.value;
  if (!bucket) return status($uploadStatus, "warn", "Pick a bucket first.");
  if (!staged.length) return status($uploadStatus, "warn", "Choose images to upload.");
  try {
    for (const file of staged) {
      const key = `${Date.now()}_${file.name}`;
      const { error } = await admin.storage.from(bucket).upload(key, file, {
        contentType: file.type,
        upsert: false,
      });
      if (error) throw error;
    }
    status($uploadStatus, "ok", `Uploaded ${staged.length} image(s) to "${bucket}".`);
    $studio.innerHTML = `<a href="${studioBucketUrl(bucket)}" target="_blank" rel="noreferrer">Open bucket in Studio ↗</a>`;
    staged = [];
  } catch (err) {
    console.error(err);
    status(
      $uploadStatus,
      "warn",
      /signature verification failed/i.test(err.message)
        ? "Signature verification failed — ensure URL & service key belong to the same project, then rebuild."
        : err.message || "Upload failed."
    );
  }
}

/* ---------- Gallery (manual load) ---------- */
async function listObjects(bucket) {
  const { data, error } = await admin.storage.from(bucket).list("", { limit: 1000 });
  if (error) throw error;
  return data.filter((o) => o && o.name && !o.id?.endsWith("/"));
}
async function getSignedUrl(bucket, path) {
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}
async function loadGallery() {
  const bucket = $bucketSelect.value;
  if (!bucket) return status($uploadStatus, "warn", "Pick a bucket first.");
  try {
    const objs = await listObjects(bucket);
    $gallery.innerHTML = "";
    $galleryCount.textContent = `${objs.length} item(s)`;
    if (!objs.length) {
      $empty.style.display = "block";
      return;
    }
    $empty.style.display = "none";
    for (const o of objs) {
      const url = await getSignedUrl(bucket, o.name);
      const elt = document.createElement("a");
      elt.className = "thumb";
      elt.href = "#";
      elt.dataset.src = url;
      elt.dataset.caption = o.name;
      elt.innerHTML = `<img src="${url}" alt="${o.name}" loading="lazy" />`;
      elt.addEventListener("click", (e) => {
        e.preventDefault();
        openLightbox(elt.dataset.src, elt.dataset.caption);
      });
      $gallery.appendChild(elt);
    }
  } catch (err) {
    console.error(err);
    status(
      $uploadStatus,
      "warn",
      /signature verification failed/i.test(err.message)
        ? "Signature verification failed — ensure URL & service key belong to the same project, then rebuild."
        : err.message || "Failed to load gallery."
    );
  }
}

/* ---------- Lightbox ---------- */
function openLightbox(src, caption) {
  $lbImg.src = src;
  $lbCaption.textContent = caption || "";
  $lightbox.hidden = false;
}
function closeLightbox() {
  $lightbox.hidden = true;
  $lbImg.src = "";
}
$lbClose.addEventListener("click", closeLightbox);
$lightbox.addEventListener("click", (e) => { if (e.target === $lightbox) closeLightbox(); });
window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$lightbox.hidden) closeLightbox(); });

/* ---------- Events ---------- */
$("#btnCreateBucket").addEventListener("click", ensureCreate);
$("#btnRefresh").addEventListener("click", async () => populateBuckets(await listBuckets()));

$(".picker .btn").addEventListener("click", () => $fileInput.click());
$fileInput.addEventListener("change", (e) => addFiles(e.target.files));

["dragenter", "dragover"].forEach((t) =>
  $dropZone.addEventListener(t, (e) => {
    e.preventDefault();
    $dropZone.classList.add("drag");
  })
);
["dragleave", "drop"].forEach((t) =>
  $dropZone.addEventListener(t, (e) => {
    e.preventDefault();
    $dropZone.classList.remove("drag");
  })
);
$dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  addFiles(e.dataTransfer.files);
});

$("#btnUpload").addEventListener("click", doUpload);
$("#btnLoad").addEventListener("click", loadGallery);

/* ---------- Boot ---------- */
(async function boot() {
  try {
    const buckets = await listBuckets();
    populateBuckets(buckets);
    // ensure overlay is closed on first load (in case of cached state)
    const lb = document.getElementById("lightbox");
    if (lb) lb.hidden = true;
  } catch (e) {
    console.warn("Bucket listing failed:", e?.message);
  }
})();
