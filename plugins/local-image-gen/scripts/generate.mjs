#!/usr/bin/env node

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { homedir } from "node:os";

const CONFIG_PATH = join(homedir(), ".codex", "local-image-gen-config.json");
const DEFAULT_QUALITY_MODEL = "gpt-image-2.6-sunburst";
const DEFAULT_PREVIEW_MODEL = "gpt-image-2.6-flare";
const DEFAULT_MODEL = DEFAULT_QUALITY_MODEL;
const DEFAULT_OUTPUT_DIR = join(homedir(), "Pictures", "local-image-gen");
const DEFAULT_EDIT_IMAGE_FIELD = "image[]";
const REQUEST_TIMEOUT_MS = 180_000;
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const MAX_JSON_RESPONSE_BYTES = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 1024 * 1024;
const ASPECT_SIZES = {
  "1:1": "1024x1024",
  "16:9": "1536x864",
  "9:16": "864x1536",
};

function usesAllowedTransport(url) {
  const localHttpHost = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  return url.protocol === "https:" || (url.protocol === "http:" && localHttpHost.has(url.hostname));
}

function showUsage() {
  console.log(`Local Image Gen\n\nCONFIGURATION\n  --set-api-base <https://host/v1>\n  --set-image-model <model>                 legacy alias for --set-quality-model\n  --set-quality-model <model>                high-quality model, default gpt-image-2.6-sunburst\n  --set-preview-model <model>                fast preview model, default gpt-image-2.6-flare\n  --set-output-dir <directory>\n  --set-edit-image-field <image[]|image>\n  --set-key-stdin\n  --get-config\n\nGENERATE\n  --prompt <text> [--size WxH | --aspect 1:1|16:9|9:16] [--quality <value>] [--model-profile quality|preview] [--preview|--no-preview] [--output-dir <directory>]\n\nEDIT\n  --edit --image <path> [--image <path> ...] --prompt <text> [--size WxH | --aspect 1:1|16:9|9:16] [--output-dir <directory>]\n\nThe API key is read only from standard input and is never printed.`);
}

function parseArgs(argv) {
  const flags = { images: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--help" || value === "-h") flags.help = true;
    else if (value === "--get-config") flags.getConfig = true;
    else if (value === "--set-api-base") flags.setApiBase = argv[++index];
    else if (value === "--set-image-model") flags.setImageModel = argv[++index];
    else if (value === "--set-output-dir") flags.setOutputDir = argv[++index];
    else if (value === "--set-edit-image-field") flags.setEditImageField = argv[++index];
    else if (value === "--set-key-stdin") flags.setKeyStdin = true;
    else if (value === "--prompt") flags.prompt = argv[++index];
    else if (value === "--size") flags.size = argv[++index];
    else if (value === "--aspect") flags.aspect = argv[++index];
    else if (value === "--quality") flags.quality = argv[++index];
    else if (value === "--model-profile") flags.modelProfile = argv[++index];
    else if (value === "--preview") flags.modelProfile = "preview";
    else if (value === "--no-preview") flags.modelProfile = "quality";
    else if (value === "--set-quality-model") flags.setQualityModel = argv[++index];
    else if (value === "--set-preview-model") flags.setPreviewModel = argv[++index];
    else if (value === "--output-dir") flags.outputDir = argv[++index];
    else if (value === "--edit") flags.edit = true;
    else if (value === "--image") flags.images.push(argv[++index]);
    else throw new Error(`Unknown argument: ${value}`);
  }
  return flags;
}

function normalizeApiBaseUrl(value) {
  const candidate = String(value || "").trim().replace(/\/+$/, "");
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (!usesAllowedTransport(url) || url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function normalizeOutputDir(value) {
  const directory = String(value || "").trim();
  return directory || null;
}

function normalizeEditImageField(value) {
  const field = String(value || "").trim();
  return field === "image" || field === "image[]" ? field : null;
}

function loadConfig() {
  const defaults = {
    apiBaseUrl: null,
    imageModel: DEFAULT_MODEL,
    qualityModel: DEFAULT_QUALITY_MODEL,
    previewModel: DEFAULT_PREVIEW_MODEL,
    apiKey: "",
    outputDir: DEFAULT_OUTPUT_DIR,
    editImageField: DEFAULT_EDIT_IMAGE_FIELD,
  };
  if (!existsSync(CONFIG_PATH)) return defaults;
  try {
    const stored = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    return {
      ...defaults,
      ...stored,
      apiBaseUrl: normalizeApiBaseUrl(stored.apiBaseUrl),
      imageModel: String(stored.imageModel || stored.qualityModel || DEFAULT_QUALITY_MODEL).trim() || DEFAULT_QUALITY_MODEL,
      qualityModel: String(stored.qualityModel || stored.imageModel || DEFAULT_QUALITY_MODEL).trim() || DEFAULT_QUALITY_MODEL,
      previewModel: String(stored.previewModel || DEFAULT_PREVIEW_MODEL).trim() || DEFAULT_PREVIEW_MODEL,
      outputDir: normalizeOutputDir(stored.outputDir) || DEFAULT_OUTPUT_DIR,
      editImageField: normalizeEditImageField(stored.editImageField) || DEFAULT_EDIT_IMAGE_FIELD,
      apiKey: String(stored.apiKey || "").trim(),
    };
  } catch (error) {
    throw new Error(`Unable to read configuration: ${error.message}`);
  }
}

function saveConfig(config) {
  mkdirSync(join(homedir(), ".codex"), { recursive: true });
  writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try { chmodSync(CONFIG_PATH, 0o600); } catch { /* Windows ACLs control permissions. */ }
}

function readKeyFromStdin() {
  return new Promise((resolve, reject) => {
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => resolve(input.trim()));
    process.stdin.on("error", reject);
  });
}

function maskKey(key) {
  return key ? "configured" : "not configured";
}

function resolveSize(flags) {
  if (flags.size && !/^\d{2,5}x\d{2,5}$/i.test(flags.size)) throw new Error("--size must use the form WIDTHxHEIGHT.");
  if (flags.size) return flags.size.toLowerCase();
  if (flags.aspect && !ASPECT_SIZES[flags.aspect]) throw new Error("--aspect must be 1:1, 16:9, or 9:16.");
  return ASPECT_SIZES[flags.aspect || "1:1"];
}

function imageEndpoint(config, route) {
  if (!config.apiBaseUrl) throw new Error("No API base URL is configured. Run --set-api-base first.");
  return `${config.apiBaseUrl}/images/${route}`;
}

async function requestWithTimeout(url, init) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { redirect: "error", ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function responseError(response) {
  return `HTTP ${response.status}: Image API request failed. Provider response details are not displayed.`;
}

function mimeType(path) {
  const extension = extname(path).toLowerCase();
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".webp") return "image/webp";
  if (extension === ".gif") return "image/gif";
  return "image/png";
}

function responseImage(data) {
  const item = Array.isArray(data?.data) ? data.data[0] : null;
  if (!item) return null;
  return item.b64_json || item.base64 || item?.image?.b64_json || item.url || null;
}

async function readResponseBuffer(response, limit, label) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > limit) throw new Error(`${label} exceeds the ${limit} byte limit.`);
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > limit) throw new Error(`${label} exceeds the ${limit} byte limit.`);
    return buffer;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > limit) throw new Error(`${label} exceeds the ${limit} byte limit.`);
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, total);
}

async function responseJson(response) {
  const buffer = await readResponseBuffer(response, MAX_JSON_RESPONSE_BYTES, "Image API response");
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new Error("Image API response was not valid JSON.");
  }
}

async function imageBuffer(value) {
  if (typeof value !== "string" || !value) throw new Error("The API response did not contain an image.");
  if (!/^https?:\/\//i.test(value)) {
    const clean = value.includes(",") ? value.slice(value.indexOf(",") + 1) : value;
    if (clean.length > MAX_JSON_RESPONSE_BYTES) throw new Error(`Image data exceeds the ${MAX_IMAGE_BYTES} byte limit.`);
    const buffer = Buffer.from(clean, "base64");
    if (buffer.length > MAX_IMAGE_BYTES) throw new Error(`Image data exceeds the ${MAX_IMAGE_BYTES} byte limit.`);
    return buffer;
  }
  let imageUrl;
  try {
    imageUrl = new URL(value);
  } catch {
    throw new Error("The API returned an invalid image URL.");
  }
  if (!usesAllowedTransport(imageUrl)) throw new Error("The API returned an image URL that does not use HTTPS or local HTTP.");
  const response = await requestWithTimeout(imageUrl, { headers: { "User-Agent": "local-image-gen/0.1" } });
  if (!response.ok) throw new Error(`Image download failed: HTTP ${response.status}`);
  return readResponseBuffer(response, MAX_IMAGE_BYTES, "Image download");
}

function outputPath(directory) {
  mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const suffix = Math.random().toString(36).slice(2, 7);
  return join(directory, `image_${stamp}_${suffix}.png`);
}

function resolveModel(config, profile) {
  const selected = String(profile || "quality").trim().toLowerCase();
  if (selected !== "quality" && selected !== "preview") throw new Error("--model-profile must be quality or preview.");
  return selected === "preview" ? config.previewModel : config.qualityModel;
}

async function generate(config, flags) {
  const size = resolveSize(flags);
  const profile = flags.modelProfile || "quality";
  const body = { model: resolveModel(config, profile), prompt: flags.prompt, size, n: 1 };
  if (flags.quality) body.quality = flags.quality;
  const response = await requestWithTimeout(imageEndpoint(config, "generations"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await responseError(response));
  const data = await responseJson(response);
  const buffer = await imageBuffer(responseImage(data));
  const path = outputPath(flags.outputDir || config.outputDir);
  writeFileSync(path, buffer);
  return { path, size };
}

async function edit(config, flags) {
  const size = resolveSize(flags);
  if (flags.images.length === 0) throw new Error("--edit requires at least one --image path.");
  const form = new FormData();
  form.append("model", resolveModel(config, flags.modelProfile || "quality"));
  form.append("prompt", flags.prompt);
  form.append("size", size);
  form.append("n", "1");
  for (const path of flags.images) {
    if (!existsSync(path)) throw new Error(`Input image does not exist: ${path}`);
    form.append(config.editImageField, new Blob([readFileSync(path)], { type: mimeType(path) }), basename(path));
  }
  const response = await requestWithTimeout(imageEndpoint(config, "edits"), {
    method: "POST",
    headers: { Accept: "application/json", Authorization: `Bearer ${config.apiKey}` },
    body: form,
  });
  if (!response.ok) throw new Error(await responseError(response));
  const data = await responseJson(response);
  const buffer = await imageBuffer(responseImage(data));
  const path = outputPath(flags.outputDir || config.outputDir);
  writeFileSync(path, buffer);
  return { path, size };
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) return showUsage();
  const config = loadConfig();
  if (flags.setApiBase !== undefined) {
    const apiBaseUrl = normalizeApiBaseUrl(flags.setApiBase);
    if (!apiBaseUrl) throw new Error("--set-api-base must use HTTPS, or HTTP only for localhost, without credentials, query parameters, or fragments.");
    saveConfig({ ...config, apiBaseUrl });
    console.log(`API base saved: ${apiBaseUrl}`);
    return;
  }
  if (flags.setImageModel !== undefined || flags.setQualityModel !== undefined) {
    const imageModel = String(flags.setQualityModel || flags.setImageModel || "").trim();
    if (!imageModel) throw new Error("--set-quality-model requires a value.");
    saveConfig({ ...config, imageModel, qualityModel: imageModel });
    console.log(`Quality model saved: ${imageModel}`);
    return;
  }
  if (flags.setPreviewModel !== undefined) {
    const previewModel = String(flags.setPreviewModel || "").trim();
    if (!previewModel) throw new Error("--set-preview-model requires a value.");
    saveConfig({ ...config, previewModel });
    console.log(`Preview model saved: ${previewModel}`);
    return;
  }
  if (flags.setOutputDir !== undefined) {
    const outputDir = normalizeOutputDir(flags.setOutputDir);
    if (!outputDir) throw new Error("--set-output-dir requires a directory.");
    saveConfig({ ...config, outputDir });
    console.log(`Output directory saved: ${outputDir}`);
    return;
  }
  if (flags.setEditImageField !== undefined) {
    const editImageField = normalizeEditImageField(flags.setEditImageField);
    if (!editImageField) throw new Error("--set-edit-image-field must be image or image[].");
    saveConfig({ ...config, editImageField });
    console.log(`Edit image field saved: ${editImageField}`);
    return;
  }
  if (flags.setKeyStdin) {
    const apiKey = await readKeyFromStdin();
    if (!apiKey) throw new Error("No API key was received on standard input.");
    saveConfig({ ...config, apiKey });
    console.log("API key saved.");
    return;
  }
  if (flags.getConfig) {
    console.log(JSON.stringify({ apiBaseUrl: config.apiBaseUrl, imageModel: config.imageModel, qualityModel: config.qualityModel, previewModel: config.previewModel, outputDir: config.outputDir, editImageField: config.editImageField, apiKey: maskKey(config.apiKey) }, null, 2));
    return;
  }
  if (!flags.prompt) throw new Error("--prompt is required.");
  if (!config.apiKey) throw new Error("No API key is configured. Run --set-key-stdin first.");
  const result = flags.edit ? await edit(config, flags) : await generate(config, flags);
  console.log(`Saved image: ${result.path}`);
  console.log(`Markdown image: ![Generated image](${result.path.replaceAll("\\", "/")})`);
  console.log(`Size: ${result.size}`);
}

main().catch((error) => {
  console.error(`ERROR: ${error?.message || String(error)}`);
  process.exitCode = 1;
});
