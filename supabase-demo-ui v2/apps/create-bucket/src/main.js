// apps/create-bucket/src/main.js
// DEV-ONLY: creates buckets using service-role key in the front end.
// Do not ship this pattern to production.

import "./style.css";
import { createClient } from "@supabase/supabase-js";
import { supabase as anonClient } from "../lib/supabaseBrowserClient.js"; // parity

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;
const STUDIO_ORIGIN =
  import.meta.env.VITE_SUPABASE_STUDIO_URL ||
  "https://studio-chocolate.lafrime.foundation";
const PROJECT_REF = import.meta.env.VITE_SUPABASE_PROJECT_REF || "default";

const $ = (sel) => document.querySelector(sel);
const $status = $("#status");
const $studio = $("#studioLink");

function setStatus(kind, msg) {
  $status.className = "status " + (kind === "ok" ? "ok" : kind === "warn" ? "warn" : "");
  $status.textContent = msg || "";
}

// ---- Runtime config diagnostics (self-host friendly) ----
(function diag() {
  const srkLen = SERVICE_ROLE_KEY?.length ?? 0;
  const urlOk = typeof SUPABASE_URL === "string" && /^https:\/\//i.test(SUPABASE_URL);
  console.log("[cfg:create-bucket]", {
    url: SUPABASE_URL,
    srk_len: srkLen,
    srk_head: SERVICE_ROLE_KEY?.slice(0, 16),
  });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    setStatus("warn", "Missing config. Set VITE_SUPABASE_URL and VITE_SUPABASE_SERVICE_ROLE_KEY, then rebuild.");
  } else if (!urlOk) {
    setStatus("warn", "Config error: VITE_SUPABASE_URL must start with https://");
  } else if (srkLen < 100) {
    setStatus("warn", "Config error: Service role key looks truncated or undefined. Update .env and rebuild.");
  }
})();

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const studioBucketUrl = (name) =>
  `${STUDIO_ORIGIN}/project/${PROJECT_REF}/storage/buckets/${encodeURIComponent(name)}`;

async function bucketExists(name) {
  const { data, error } = await admin.storage.listBuckets();
  if (error) throw error;
  return data.some((b) => b.name === name);
}

async function createBucket() {
  const name = $("#bucketName").value.trim();
  $studio.innerHTML = "";
  if (!name) return setStatus("warn", "Enter a bucket name first.");
  try {
    if (await bucketExists(name)) {
      setStatus("warn", `Bucket "${name}" already exists.`);
      $studio.innerHTML = `<a href="${studioBucketUrl(name)}" target="_blank" rel="noreferrer">Open in Studio ↗</a>`;
      return;
    }
    const { error } = await admin.storage.createBucket(name, { public: false });
    if (error) throw error;
    setStatus("ok", `Bucket "${name}" created.`);
    $studio.innerHTML = `<a href="${studioBucketUrl(name)}" target="_blank" rel="noreferrer">Open in Studio ↗</a>`;
  } catch (err) {
    console.error(err);
    setStatus(
      "warn",
      /signature verification failed/i.test(err.message)
        ? "Signature verification failed — ensure URL & service key belong to the same project, then rebuild."
        : err.message || "Failed to create bucket."
    );
  }
}

$("#btnCreateBucket").addEventListener("click", createBucket);
