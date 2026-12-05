# Veloda Office — extension for the Claude desktop app

Let Claude read and edit the document open in [Veloda Office](https://velodaapp.com), an Arabic-first word processor for Windows.

Ask Claude things like *"Review the document open in Veloda and fix the mistakes"* or *"Write a formal letter in Veloda"*. Claude reads the document and writes into it; Veloda Office asks you before the first change to each document, and every change can be undone with Ctrl+Z.

## Tools

| Tool | What it does | Changes the document |
| --- | --- | --- |
| `list_documents` | Lists the documents open in Veloda Office | No |
| `get_document` | Reads the open document as text (headings `#`, lists `-`, tables `\| cell \|`) | No |
| `get_selection` | Reads the text the user selected | No |
| `insert_text` | Inserts text (simple Markdown becomes formatting; Arabic paragraphs become right-to-left) | Yes, after the user agrees |
| `replace_text` | Finds exact text and replaces it | Yes, after the user agrees |
| `new_document` | Starts a new document from text (refused if the open one has unsaved changes) | Yes, after the user agrees |

## How it works

- The extension is a small MCP server (Node.js, no dependencies) that the Claude desktop app runs on your PC.
- It talks to Veloda Office **on the same PC** through a local named pipe. Veloda Office writes the pipe name and a random secret to `%APPDATA%\veloda-office\claude-bridge.json` only while you have the link turned on (Veloda Office → Review → *Claude app*). Requests without the secret are refused, and turning the link off deletes the secret.
- The extension makes **no internet connections** and collects no data. Document text reaches Claude only when you ask Claude to use these tools, as part of your conversation.

## Requirements

- Windows, Veloda Office 1.0 or later, and the Claude desktop app.

## Install

- From the extensions directory in the Claude app (when listed), or
- Claude → Settings → Desktop app → Extensions → Manage → Advanced settings → **Install extension**, and choose `veloda-office.mcpb` (Veloda Office's *Claude app* button puts a copy in your Downloads folder).

## Build the .mcpb

The `.mcpb` file is a zip of this folder (manifest.json at its root):

```
npx @anthropic-ai/mcpb pack .
```

## Privacy

[Privacy policy for this extension](https://velodaapp.com/legal/veloda-office-claude-privacy) · Support: support@velodaapp.com

---

## بالعربي

إضافة لبرنامج Claude على الكمبيوتر، تخلّي Claude يقرا المستند المفتوح في فيلودا أوفيس ويكتب فيه. فيلودا يسألك قبل أول تعديل في كل مستند، وكل تعديل يتلغي بـ Ctrl+Z. الإضافة بتشتغل على جهازك بس، ومش بتتصل بالإنترنت.

License: MIT
