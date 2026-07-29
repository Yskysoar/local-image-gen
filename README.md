# Local Image Gen

一个可配置的 Codex 图像生成基础插件项目。它不绑定任何供应商：你自行提供 OpenAI Images API 兼容的基础地址、模型和 API Key。

## 项目结构

```text
local-image-gen/
├── .agents/plugins/marketplace.json
├── plugins/local-image-gen/
│   ├── .codex-plugin/plugin.json
│   ├── scripts/generate.mjs
│   └── skills/local-image-gen/SKILL.md
└── README.md
```

## 前置条件

- Node.js 18 或更高版本。
- 一个支持以下接口的服务：
  - `POST /v1/images/generations`
  - `POST /v1/images/edits`（如需图像编辑）

## 在 Codex 中安装

在 PowerShell 中执行：

```powershell
codex plugin marketplace add "<MARKETPLACE_ROOT>"
codex plugin add local-image-gen@local-image-gen-plugins
```

安装后，请新开一个 Codex 任务。之后直接请求生成或编辑图片，Codex 可自动选择这个插件；需要指定时可说“使用 Local Image Gen 插件”。

## 在 Codex 对话中显示图片

插件会先把图片保存到本机，再输出绝对文件路径。Codex 应用调用插件后可以将该本地图片直接渲染在对话中；命令行独立运行时则会仅输出保存路径。

## 接入自定义中转图像 API

可接入任意实现 OpenAI Images API 兼容路由的中转或自建服务。它需要支持：

- `POST <API_BASE>/images/generations`
- `POST <API_BASE>/images/edits`（如需图像编辑）

例如，若你的中转服务基础地址是 `https://gateway.example/v1`，配置方式为：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-api-base "https://gateway.example/v1"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-image-model "your-image-model"
```

## 本机配置

将 `<PLUGIN_ROOT>` 替换为安装后的插件路径，通常是 Codex 插件缓存中的 `local-image-gen` 目录。

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-api-base "https://provider.example/v1"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-image-model "your-image-model"
```

安全输入 API Key：

```powershell
$script = "<PLUGIN_ROOT>\scripts\generate.mjs";$secureKey = Read-Host "API key" -AsSecureString;$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey);try{$plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer);$plainKey | & node $script --set-key-stdin}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)}
```

配置保存于 `%USERPROFILE%\.codex\local-image-gen-config.json`，其中包含 API Key；不要提交、分享或上传此文件。

## 使用示例

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A mountain lake at sunrise" --aspect 16:9
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A minimal app icon" --size 1024x1024 --quality high
node "<PLUGIN_ROOT>\scripts\generate.mjs" --edit --image "C:\path\input.png" --prompt "Replace the background with a bright studio" --aspect 1:1
```

默认输出目录为 `~/Pictures/local-image-gen`。设置永久输出位置：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-output-dir "<OUTPUT_DIRECTORY>"
```

单次任务可附加 `--output-dir "<OUTPUT_DIRECTORY>"` 覆盖默认目录。

## 兼容性

文本生成请求采用 OpenAI Images API 的标准 JSON 形状。图像编辑使用 multipart 上传，默认字段名为 `image[]`；若服务要求 `image`，运行：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-edit-image-field image
```

不同服务支持的模型、尺寸、`quality` 值和返回格式可能不同，以该服务的 API 文档为准。API 基址默认必须使用 HTTPS；仅 `localhost`、`127.0.0.1` 和 `::1` 可使用 HTTP。
