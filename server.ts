import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PYTHON_PORT = Number(process.env.PYTHON_PORT || 5001);
const PYTHON_ORIGIN = `http://127.0.0.1:${PYTHON_PORT}`;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

let pythonProc: ChildProcess | null = null;
let pythonReady = false;
let isShuttingDown = false;
let pythonReadyPromise: Promise<void> | null = null;

function startPythonBackend(): ChildProcess {
  const scriptPath = path.resolve(__dirname, 'backend', 'app.py');
  const vendorPath = path.resolve(__dirname, 'backend', 'vendor');
  const pythonPath = process.env.PYTHONPATH
    ? `${vendorPath}${path.delimiter}${process.env.PYTHONPATH}`
    : vendorPath;

  const child = spawn('python3', [scriptPath], {
    cwd: __dirname,
    env: {
      ...process.env,
      PYTHONPATH: pythonPath,
      PYTHON_PORT: String(PYTHON_PORT),
      SESSION_SECRET,
      PYTHONUNBUFFERED: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.on('error', (err) => {
    pythonReady = false;
    console.error('Failed to spawn Python backend:', err);
  });

  child.stdout?.on('data', (chunk: Buffer) => {
    process.stdout.write(`[python] ${chunk.toString()}`);
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(`[python] ${chunk.toString()}`);
  });

  child.on('exit', (code, signal) => {
    pythonProc = null;
    pythonReady = false;
    if (!isShuttingDown) {
      console.error(
        `Python backend exited unexpectedly (code=${code}, signal=${signal}). Restarting...`,
      );
      setTimeout(() => {
        if (!isShuttingDown) {
          pythonProc = startPythonBackend();
          pythonReadyPromise = waitForPythonReady();
        }
      }, 1000);
    }
  });

  return child;
}

async function waitForPythonReady(timeoutMs = 15000): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (!pythonProc) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      continue;
    }
    try {
      const res = await fetch(`${PYTHON_ORIGIN}/api/health`);
      if (res.ok) {
        pythonReady = true;
        return;
      }
    } catch {
      // Backend still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  console.error('Python backend did not become ready within timeout.');
}

async function proxyToPython(req: Request, res: Response): Promise<void> {
  try {
    if (!pythonReady && pythonReadyPromise) {
      await pythonReadyPromise;
    }

    const targetUrl = `${PYTHON_ORIGIN}${req.originalUrl}`;
    const headers: Record<string, string> = {};

    const forwardHeaders = ['authorization', 'content-type', 'accept', 'x-requested-with', 'cookie'];
    for (const key of forwardHeaders) {
      const value = req.headers[key];
      if (typeof value === 'string') {
        headers[key] = value;
      }
    }

    const method = req.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const body = hasBody && Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : undefined;

    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body,
    });

    res.status(upstream.status);
    const contentType = upstream.headers.get('content-type');
    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }
    const setCookie = upstream.headers.get('set-cookie');
    if (setCookie) {
      res.setHeader('Set-Cookie', setCookie);
    }

    const responseBuffer = Buffer.from(await upstream.arrayBuffer());
    res.send(responseBuffer);
  } catch (error) {
    console.error('Error proxying request to Python backend:', error);
    res.status(502).json({ error: 'Python backend unavailable. Please retry in a moment.' });
  }
}

async function bootstrap(): Promise<void> {
  pythonProc = startPythonBackend();
  pythonReadyPromise = waitForPythonReady();

  const app = express();
  app.set('trust proxy', 1);

  app.use('/api', express.raw({ type: '*/*', limit: '2mb' }), proxyToPython);

  const distDir = path.resolve(__dirname, 'dist');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE) ||
    (fs.existsSync(distDir) && process.env.npm_lifecycle_event === 'start');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Written Note server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    server.close();
    if (pythonProc && !pythonProc.killed) {
      pythonProc.kill('SIGTERM');
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  if (pythonProc && !pythonProc.killed) {
    pythonProc.kill('SIGTERM');
  }
  process.exit(1);
});
