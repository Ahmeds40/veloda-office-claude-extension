#!/usr/bin/env node
'use strict';
// Veloda Office extension for the Claude desktop app (MCP server over stdio, no outside packages).
// It talks to the running Veloda Office through a local pipe; the pipe name and a secret are in
// %APPDATA%\Veloda Office\claude-bridge.json, written by Veloda Office when the user turns the link on.
const fs = require('fs');
const path = require('path');
const net = require('net');
const os = require('os');

const VERSION = '1.0.3';
const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
// Veloda Office keeps its settings in %APPDATA%eloda-office (the program's package name); older/other builds
// may use %APPDATA%\Veloda Office. Take the first that has the link file.
const CANDIDATES = process.env.VELODA_OFFICE_BRIDGE ? [process.env.VELODA_OFFICE_BRIDGE]
  : ['veloda-office', 'Veloda Office'].map((d) => path.join(appData, d, 'claude-bridge.json'));
const bridgeFile = () => CANDIDATES.find((f) => fs.existsSync(f)) || CANDIDATES[0];
const NOT_ON = 'Veloda Office is not open, or its link to the Claude app is off. Ask the user to open Veloda Office, then Review tab > "Claude app", and tick "allow the Claude app".';

const docId = { document_id: { type: 'number', description: 'Optional: a document window id from list_documents. Default: the window the user used last.' } };
const TOOLS = [
  { name: 'list_documents', description: 'List the documents open in Veloda Office (Arabic-first word processor), one per window.', inputSchema: { type: 'object', properties: {} }, annotations: { title: 'List open documents', readOnlyHint: true, openWorldHint: false } },
  { name: 'get_document', description: 'Read the document open in Veloda Office as text. Headings start with #, list items with - or 1., table rows as | cell | cell |. Documents are often Arabic (right to left).', inputSchema: { type: 'object', properties: { ...docId } }, annotations: { title: 'Read the document', readOnlyHint: true, openWorldHint: false } },
  { name: 'get_selection', description: 'Read the text the user has selected in Veloda Office.', inputSchema: { type: 'object', properties: { ...docId } }, annotations: { title: 'Read the selection', readOnlyHint: true, openWorldHint: false } },
  {
    name: 'insert_text',
    description: 'Insert text into the open Veloda Office document. Simple Markdown is turned into formatting: # / ## / ### headings, - bullets, 1. numbered items, **bold**, *italic*; blank lines separate paragraphs. Arabic paragraphs become right-to-left by themselves. The user is asked in Veloda Office before the first change to a document, and can undo with Ctrl+Z.',
    inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' }, position: { type: 'string', enum: ['end', 'start', 'cursor', 'replace_selection'], description: 'Where to insert. Default end.' }, format: { type: 'string', enum: ['markdown', 'plain'], description: 'Default markdown.' }, ...docId } },
    annotations: { title: 'Insert text', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'replace_text',
    description: 'Find exact text in the open Veloda Office document and replace it (to fix a mistake, rename, etc.). The text to find must sit inside one paragraph exactly as written. Use an empty replace to delete. The user is asked before the first change.',
    inputSchema: { type: 'object', required: ['find', 'replace'], properties: { find: { type: 'string' }, replace: { type: 'string' }, all: { type: 'boolean', description: 'Replace every occurrence (default: only the first).' }, ...docId } },
    annotations: { title: 'Find and replace', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'new_document',
    description: 'Replace the open (saved or empty) Veloda Office window with a new document made from Markdown text, e.g. a letter or report the user asked for. Refused when the open document has unsaved changes. The user saves it from File.',
    inputSchema: { type: 'object', required: ['text'], properties: { title: { type: 'string' }, text: { type: 'string' }, ...docId } },
    annotations: { title: 'New document', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
];

let seq = 0;
function callVeloda(method, params) {
  return new Promise((resolve, reject) => {
    let info;
    try { info = JSON.parse(fs.readFileSync(bridgeFile(), 'utf8')); } catch (_) { reject(new Error(NOT_ON)); return; }
    const sock = net.connect(info.pipe);
    const id = ++seq; let buf = '';
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('Veloda Office did not answer in time. A question may be waiting on its screen.')); }, 200000);
    sock.setEncoding('utf8');
    sock.on('connect', () => sock.write(JSON.stringify({ id, secret: info.secret, method, params }) + '\n'));
    sock.on('data', (d) => {
      buf += d; const i = buf.indexOf('\n'); if (i < 0) return;
      clearTimeout(timer); sock.end();
      let res; try { res = JSON.parse(buf.slice(0, i)); } catch (_) { reject(new Error('bad answer from Veloda Office')); return; }
      if (res.ok) resolve(res.result); else reject(new Error(res.error === 'not allowed' ? NOT_ON : res.error));
    });
    sock.on('error', () => { clearTimeout(timer); reject(new Error(NOT_ON)); });
  });
}

const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function onMessage(m) {
  if (!m || m.jsonrpc !== '2.0') return;
  const { id, method, params } = m;
  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: (params && params.protocolVersion) || '2025-06-18',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'veloda-office', version: VERSION },
      instructions: 'Tools to read and edit the document open in Veloda Office, an Arabic-first word processor on this PC. Read the document with get_document before changing it. Prefer replace_text for small fixes and insert_text for new text. Keep the document language (usually Arabic).',
    });
  }
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOLS });
  if (method === 'tools/call') {
    const name = params && params.name; const args = (params && params.arguments) || {};
    if (!TOOLS.some((t) => t.name === name)) return fail(id, -32602, 'unknown tool ' + name);
    try {
      const result = await callVeloda(name, args);
      const text = name === 'get_document' && result && typeof result.text === 'string'
        ? `Document: ${result.name}${result.saved_path ? ` (${result.saved_path})` : ' (not saved yet)'}${result.unsaved_changes ? ' — has unsaved changes' : ''}${result.truncated ? ' — long document, only the first part is shown' : ''}\n\n${result.text}`
        : JSON.stringify(result, null, 1);
      return reply(id, { content: [{ type: 'text', text }] });
    } catch (e) {
      return reply(id, { content: [{ type: 'text', text: String(e.message || e) }], isError: true });
    }
  }
  if (id !== undefined && id !== null && !String(method || '').startsWith('notifications/')) fail(id, -32601, 'method not found');
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  input += d; let i;
  while ((i = input.indexOf('\n')) >= 0) {
    const line = input.slice(0, i).trim(); input = input.slice(i + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch (_) { fail(null, -32700, 'parse error'); continue; }
    onMessage(m).catch((e) => process.stderr.write(String(e) + '\n'));
  }
});
process.stdin.on('end', () => process.exit(0));
