---
name: "local-image-gen"
description: "Generate or edit images through a user-configured OpenAI Images API-compatible service. Use when the user requests image creation, image editing, or image variations through their own provider."
---

# Local Image Gen

Use this plugin when the user asks to create or edit an image through their configured image provider. It uses only the API base URL, model, and API key stored on the local machine. The default quality model is `gpt-image-2.6-sunburst`; the fast preview model is `gpt-image-2.6-flare`.

## Mandatory conversation display

After a successful generation or edit, the assistant **must** render every successful output image again in its normal text reply. Tool output may be collapsed in Codex and does not satisfy this requirement.

- Read each `Markdown image:` line emitted by the script and include that exact Markdown image in the reply, for example: `![Generated image](D:/absolute/path/image.png)`.
- Use the absolute local path with forward slashes. Do not give only a file path, filename, link, or a prose description.
- For multiple successful images, render every image once in the reply. This applies to text-to-image, edits, variations, and batches.
- State the saved path in prose only as optional supporting information; the visible Markdown image is required.

## Setup

The user must configure the plugin locally before its first request. Do not ask them to paste an API key into chat.

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-api-base "https://provider.example/v1"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-quality-model "gpt-image-2.6-sunburst"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-preview-model "gpt-image-2.6-flare"
```

Enter the key locally without putting it on the command line:

```powershell
$secureKey = Read-Host "API key" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try {
  $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  $plainKey | & node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-key-stdin
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
}
```

## Use

Generate one image:

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A concise visual description" --aspect 16:9
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A quick visual preview" --aspect 16:9 --preview
```

Edit one or more source images:

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --edit --image "C:\path\input.png" --prompt "Describe the requested edit" --aspect 1:1
```

Use `--size WIDTHxHEIGHT` when the provider supports a specific size. Images default to `~/Pictures/local-image-gen`; change the persistent location with `--set-output-dir`, or use `--output-dir` for one request.

## Constraints

- The provider must support `POST <API_BASE>/images/generations` and, for editing, `POST <API_BASE>/images/edits`.
- The API key is stored only in `~/.codex/local-image-gen-config.json` and is not printed by `--get-config`.
- Some providers use `image` instead of `image[]` for edit uploads. Configure the compatible multipart field with `--set-edit-image-field image` when needed.
