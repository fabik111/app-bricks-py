// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Dependency-free static server for the editor, rooted at the repository so the page can load the engine
// from src/arduino/app_blocks/ like App Lab loads it from the installed library. `npm run serve`, then open
// the printed URL. Serves blockly/node_modules too, so the page loads Blockly from the installed package.

import {createReadStream, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

import {loadDeclarations} from './declarations.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)).replace(/[\\/]$/, '');
const PORT = Number(process.env.PORT) || 8765;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.map': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.cur': 'image/x-icon',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {'Content-Type': type});
  res.end(body);
}

/** Maps a request path to a file under ROOT, or null when it escapes the root or does not exist. */
function resolveFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  let file = resolve(ROOT, '.' + decoded);
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return null;
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    return statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  const {pathname} = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  if (pathname === '/') {
    res.writeHead(302, {Location: '/blockly/editor/'});
    return res.end();
  }
  // The block declarations, scanned from the bricks on every request so a new brick shows up at once
  if (pathname === '/api/blocks') {
    try {
      return send(res, 200, JSON.stringify(loadDeclarations()), TYPES['.json']);
    } catch (error) {
      return send(res, 500, `Cannot load the block declarations: ${error.message}`);
    }
  }
  const file = resolveFile(pathname);
  if (!file) return send(res, 404, 'Not found');
  const ext = file.slice(file.lastIndexOf('.'));
  res.writeHead(200, {'Content-Type': TYPES[ext] ?? 'application/octet-stream'});
  if (req.method === 'HEAD') return res.end();
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res);
});

server.listen(PORT, () => console.log(`Arduino blocks editor at http://localhost:${PORT}/blockly/editor/`));
