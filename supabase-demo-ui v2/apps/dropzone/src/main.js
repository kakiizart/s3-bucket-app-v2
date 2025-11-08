// apps/dropzone/src/main.js
// DEV-ONLY demo: create bucket + upload images into selected bucket.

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
const $$ = (s) => Array.from(document.querySelectorAll(s));

const $bucketSelect = $("#bucketSelect");
const $dropZone = $("#dropZone");
const $fileInput = $("#fileInput");
const $createStatus = $("#createStatus");
const $uploadStatus = $("#uploadStatus");
const $studio = $("#studioLink");
const $uploaded = $("#uploadedList");

function status(el, kind, msg) {
  el.className = "status " + (kind === "ok" ? "ok" : kind === "warn" ? "warn" : "");
  el.textContent = msg || "";
}

// ---- Runtime config diagnostics (self-host friendly) ----
(function diag() {
  const srkLen = SERVICE_ROLE_KEY?.length ?? 0;
  const urlOk = typeof SUPABASE_URL === "string" && /^https:\/\//i.test(SUPABASE_URL);
  console.log("[cfg:dropzone]", {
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
function populateBuckets(list) {
  $bucketSelect.innerHTML =
    `<option value="">-- Select a Bucket --</option>` +
    list.map((b) => `<option value="${b.name}">${b.name}</option>`).join("");
}

async function ensureCreate() {
  const name = $("#bucketName").value.trim();
  if (!name) return status($createStatus, "warn", "Enter a name.");
  try {
    const { data, error } = await admin.storage.listBuckets();
    if (error) throw error;
    if (data.some((b) => b.name === name)) {
      status($createStatus, "warn", `Bucket "${name}" already exists.`);
    } else {
      const { error: e2 } = await admin.storage.createBucket(name, { public: false });
      if (e2) throw e2;
      status($createStatus, "ok", `Bucket "${name}" created.`);
      populateBuckets(await listBuckets());
      $bucketSelect.value = name;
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

let stagedFiles = [];
function addFiles(files) {
  for (const f of files) if (f.type.startsWith("image/")) stagedFiles.push(f);
  renderStaged();
}
function renderStaged() {
  if (stagedFiles.length === 0) {
    $uploaded.innerHTML = "";
    return;
  }
  $uploaded.innerHTML = stagedFiles
    .map((f) => `<div class="file">${f.name} — ${(f.size / 1024).toFixed(1)} KB</div>`)
    .join("");
}

async function uploadStaged() {
  $studio.innerHTML = "";
  const bucket = $bucketSelect.value;
  if (!bucket) return status($uploadStatus, "warn", "Pick a bucket first.");
  if (!stagedFiles.length) return status($uploadStatus, "warn", "Choose images to upload.");

  try {
    for (const file of stagedFiles) {
      const key = `${Date.now()}_${file.name}`;
      const { error } = await admin.storage.from(bucket).upload(key, file, {
        contentType: file.type,
        upsert: false,
      });
      if (error) throw error;
    }
    status($uploadStatus, "ok", `Uploaded ${stagedFiles.length} image(s) to "${bucket}".`);
    $studio.innerHTML = `<a href="${studioBucketUrl(bucket)}" target="_blank" rel="noreferrer">Open bucket in Studio ↗</a>`;
    stagedFiles = [];
    renderStaged();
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

/* Events */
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

$("#btnUpload").addEventListener("click", uploadStaged);

/* boot */
(async function boot() {
  try {
    populateBuckets(await listBuckets());
  } catch (e) {
    console.warn("Bucket list failed:", e?.message);
  }
})();
