# Local Image Gen

一个可配置的 Codex 图像生成基础插件项目。它不绑定任何供应商：你自行提供 OpenAI Images API 兼容的基础地址、模型和 API Key。默认模型配置为高质量 `gpt-image-2.6-sunburst`，快速预览使用 `gpt-image-2.6-flare`。

当前插件版本为 `0.2.0`。本版本增加了质量模型与快速预览模型的独立配置。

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
- 已安装并登录 Codex；在 PowerShell 中可执行 `codex plugin list`。
- 一个支持以下接口的服务：
  - `POST /v1/images/generations`
  - `POST /v1/images/edits`（如需图像编辑）
- 一个由你自己保管的 API Key。不要把 Key 发到聊天、写进代码、提交到 Git，或放在命令行参数中。

## 在 Codex 中安装

### 从本地项目手动安装

在 PowerShell 中进入本项目根目录，或将下列路径替换成你的项目实际路径。首次添加 marketplace 后，再安装插件：

```powershell
codex plugin marketplace add "<MARKETPLACE_ROOT>"
codex plugin add local-image-gen@local-image-gen-plugins
```

`<MARKETPLACE_ROOT>` 必须是包含 `.agents/plugins/marketplace.json` 的项目根目录；保留该占位符并替换为你自己的本地项目路径即可。

### 从 GitHub 手动安装

仓库已公开时，可以直接添加 Git marketplace，再安装指定插件：

```powershell
codex plugin marketplace add Yskysoar/local-image-gen --ref main
codex plugin add local-image-gen@local-image-gen-plugins
```

安装结果可用下面命令确认：

```powershell
codex plugin list
```

插件安装或更新后，请**新建一个 Codex 任务**再使用；已有任务会保留启动时加载的技能说明。无需重启整个 Codex 应用。

### 告诉 Codex 使用插件

新任务中，直接说“生成一张图片”或“编辑这张图片”时，Codex 应能自动选择 `Local Image Gen`。如需明确指定，可使用以下说法：

```text
使用 Local Image Gen 插件生成一张 16:9 的图片。
使用 Local Image Gen 插件编辑这张参考图，并保留主体。
```

如果没有被自动选中，先运行 `codex plugin list` 确认 `local-image-gen@local-image-gen-plugins` 显示为 `installed, enabled`，然后新建任务并在请求中明确写出插件名称。

## 在 Codex 对话中显示图片

插件会先把图片保存到本机，再输出绝对文件路径和可直接渲染的 Markdown 图片标签。通过 Codex 应用调用时，插件技能要求助手在正常文本回复中嵌入每一张成功生成的图片；即使工具调用被折叠，图片仍会显示在对话正文中。命令行独立运行时仅输出路径和 Markdown 标签，不会自行渲染。

## 接入自定义中转图像 API

可接入任意实现 OpenAI Images API 兼容路由的中转或自建服务。它需要支持：

- `POST <API_BASE>/images/generations`
- `POST <API_BASE>/images/edits`（如需图像编辑）

例如，若你的中转服务基础地址是 `https://gateway.example/v1`，配置方式为：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-api-base "https://gateway.example/v1"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-quality-model "gpt-image-2.6-sunburst"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-preview-model "gpt-image-2.6-flare"
```

`<API_BASE>` 应写到版本前缀，例如 `https://gateway.example/v1`，不要写成 `.../images/generations`。插件会自行请求：

- `<API_BASE>/images/generations`
- `<API_BASE>/images/edits`

更换 API 地址或模型只会修改本机配置，不会修改项目代码。模型档位可通过 `--model-profile quality|preview` 选择，也可以用 `--preview` 快速预览。

## 本机配置

将 `<PLUGIN_ROOT>` 替换为安装后的插件路径，通常是 Codex 插件缓存中的 `local-image-gen` 目录。

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-api-base "https://provider.example/v1"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-quality-model "gpt-image-2.6-sunburst"
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-preview-model "gpt-image-2.6-flare"
```

安全输入 API Key：

```powershell
$script = "<PLUGIN_ROOT>\scripts\generate.mjs";$secureKey = Read-Host "API key" -AsSecureString;$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey);try{$plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer);$plainKey | & node $script --set-key-stdin}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)}
```

运行时配置保存于 `%USERPROFILE%\.codex\local-image-gen-config.json`，其中包含 API Key；不要提交、分享、上传或复制这个文件。可安全查看配置摘要（Key 会被掩码）：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --get-config
```

若怀疑 Key 已泄露，请立即在 API 服务商处轮换旧 Key，再按上面的安全输入方式写入新 Key。

## 使用示例

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A mountain lake at sunrise" --aspect 16:9
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A minimal app icon" --size 1024x1024 --quality high
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A quick composition preview" --aspect 16:9 --preview
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A final high-detail illustration" --aspect 16:9 --model-profile quality
node "<PLUGIN_ROOT>\scripts\generate.mjs" --edit --image "C:\path\input.png" --prompt "Replace the background with a bright studio" --aspect 1:1
```

初次使用的默认输出目录为 `~/Pictures/local-image-gen`。图片只保存到本机；使用 `--set-output-dir` 后，新的默认目录会写入上述本机配置文件。

设置永久默认输出位置：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-output-dir "<OUTPUT_DIRECTORY>"
```

例如：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-output-dir "D:\Pictures\AI"
```

单次任务可附加 `--output-dir "<OUTPUT_DIRECTORY>"` 覆盖默认目录，不会改变以后任务的保存位置：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --prompt "A watercolor lighthouse" --output-dir "D:\Pictures\AI\temporary"
```

## 兼容性

文本生成请求采用 OpenAI Images API 的标准 JSON 形状。图像编辑使用 multipart 上传，默认字段名为 `image[]`；若服务要求 `image`，运行：

```powershell
node "<PLUGIN_ROOT>\scripts\generate.mjs" --set-edit-image-field image
```

不同服务支持的模型、尺寸、`quality` 值和返回格式可能不同，以该服务的 API 文档为准。API 基址默认必须使用 HTTPS；仅 `localhost`、`127.0.0.1` 和 `::1` 可使用 HTTP。

## 安全与隐私边界

- 插件只向你配置的 API 地址发送提示词、生成参数，以及你在编辑任务中明确传入的参考图片；不会自动选择、发现或切换服务商。
- API Key 不会写入本项目、README、Git 仓库或命令行参数；它仅保存在当前 Windows 用户配置目录下。请使用受密码和磁盘加密保护的系统账户。
- 生成图片会保存到你配置的本地输出目录。若服务商返回远程图片地址，插件会下载该图片后再保存到本地；该远程地址由你配置的服务商返回。
- 提示词、参考图片、API 地址和模型名称都可能属于敏感信息。使用第三方中转服务前，请自行确认其数据保留、日志、地域和隐私政策；不要向不可信服务发送私密图片或个人数据。
- 本项目不包含任何预置 API 地址、API Key 或特定图像服务商绑定。发布前仍应运行 `git status` 和密钥扫描，确认没有把 `%USERPROFILE%\.codex\local-image-gen-config.json`、图片产物或其他本地配置加入提交。
