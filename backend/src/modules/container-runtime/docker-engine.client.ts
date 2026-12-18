import fs from 'fs';
import http from 'http';
import os from 'os';
import { redactSecrets } from '../../shared/utils';

export interface DockerConnectionTarget {
  socketPath?: string;
  host?: string;
  port?: number;
  display: string;
}

export interface DockerResponse<T = unknown> {
  statusCode: number;
  data: T;
  rawText: string;
}

interface DockerErrorBody {
  message?: string;
}

interface DockerVersionResponse extends DockerErrorBody {
  Version?: string;
  ApiVersion?: string;
}

interface DockerInspectResponse extends DockerErrorBody {
  Config?: { Labels?: Record<string, string> };
  NetworkSettings?: { Networks?: Record<string, unknown> };
}

export function resolveDockerTarget(): DockerConnectionTarget | null {
  const envHost = (process.env.DOCKER_HOST || '').trim();
  if (envHost) {
    if (envHost.startsWith('unix://')) {
      return { socketPath: envHost.slice('unix://'.length), display: envHost };
    }
    if (envHost.startsWith('npipe://')) {
      return { socketPath: envHost.slice('npipe://'.length).replace(/\//g, '\\'), display: envHost };
    }
    if (envHost.startsWith('tcp://') || envHost.startsWith('http://')) {
      try {
        const u = new URL(envHost.replace(/^tcp:\/\//, 'http://'));
        return { host: u.hostname, port: Number(u.port || 2375), display: envHost };
      } catch {
        return null;
      }
    }
  }

  if (process.platform === 'win32') {
    for (const pipe of ['\\\\.\\pipe\\kiri', '\\\\.\\pipe\\docker_engine']) {
      if (fs.existsSync(pipe)) {
        return { socketPath: pipe, display: pipe };
      }
    }
    return { socketPath: '\\\\.\\pipe\\docker_engine', display: '\\\\.\\pipe\\docker_engine' };
  }

  for (const sock of ['/var/run/docker.sock', '/run/kiri/docker.sock', '/run/docker.sock']) {
    if (fs.existsSync(sock)) {
      return { socketPath: sock, display: sock };
    }
  }
  return null;
}

export function buildTarBuffer(files: Array<{ name: string; content: string | Buffer }>): Buffer {
  const chunks: Buffer[] = [];
  for (const file of files) {
    const data = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content, 'utf8');
    const header = Buffer.alloc(512, 0);

    const nameBuf = Buffer.from(file.name.slice(0, 99), 'utf8');
    nameBuf.copy(header, 0);
    header.write('0000644\0', 100, 8, 'ascii');
    header.write('0000000\0', 108, 8, 'ascii');
    header.write('0000000\0', 116, 8, 'ascii');
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
    const mtime = `${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`;
    header.write(mtime, 136, 12, 'ascii');
    header.write('        ', 148, 8, 'ascii');
    header.write('0', 156, 1, 'ascii');
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');

    let checksum = 0;
    for (let i = 0; i < 512; i++) checksum += header[i];
    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');

    chunks.push(header);
    chunks.push(data);
    const rem = data.length % 512;
    if (rem !== 0) {
      chunks.push(Buffer.alloc(512 - rem, 0));
    }
  }
  chunks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(chunks);
}

export class DockerEngineClient {
  private readonly target: DockerConnectionTarget | null;

  constructor(target?: DockerConnectionTarget | null) {
    this.target = target === undefined ? resolveDockerTarget() : target;
  }

  getSocketDisplay(): string | null {
    return this.target?.display || null;
  }

  isConfigured(): boolean {
    return this.target !== null;
  }

  request<T = unknown>(
    method: string,
    pathWithQuery: string,
    options: { body?: unknown; rawBody?: Buffer; headers?: Record<string, string>; timeoutMs?: number } = {},
  ): Promise<DockerResponse<T>> {
    if (!this.target) {
      return Promise.reject(new Error('Docker/Kiri socket não disponível neste host'));
    }

    const timeoutMs = options.timeoutMs ?? 15000;
    let payload: Buffer | undefined;
    const headers: Record<string, string> = { ...(options.headers || {}) };

    if (options.rawBody) {
      payload = options.rawBody;
      headers['Content-Length'] = String(payload.length);
    } else if (options.body !== undefined) {
      payload = Buffer.from(JSON.stringify(options.body), 'utf8');
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      headers['Content-Length'] = String(payload.length);
    }

    return new Promise((resolve, reject) => {
      const reqOptions: http.RequestOptions = {
        method,
        path: pathWithQuery,
        headers,
        ...(this.target!.socketPath
          ? { socketPath: this.target!.socketPath }
          : { host: this.target!.host, port: this.target!.port }),
      };

      const req = http.request(reqOptions, (res) => {
        const bufs: Buffer[] = [];
        res.on('data', (chunk) => bufs.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const rawText = Buffer.concat(bufs).toString('utf8');
          const statusCode = res.statusCode || 500;
          let data: unknown = rawText;
          try {
            if (rawText.trim()) data = JSON.parse(rawText);
          } catch {
            // Non-JSON or NDJSON stream (e.g. /build)
          }
          resolve({ statusCode, data: data as T, rawText });
        });
      });

      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error(`Timeout na chamada Docker Engine (${method} ${pathWithQuery})`));
      });
      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  async ping(): Promise<{ available: boolean; socketPath: string | null; engineVersion?: string; error?: string }> {
    if (!this.target) {
      return { available: false, socketPath: null, error: 'Socket Docker/Kiri não montado' };
    }
    try {
      const res = await this.request<DockerVersionResponse>('GET', '/version', { timeoutMs: 3000 });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        return {
          available: true,
          socketPath: this.target.display,
          engineVersion: res.data?.Version || res.data?.ApiVersion || 'unknown',
        };
      }
      return { available: false, socketPath: this.target.display, error: `HTTP ${res.statusCode}` };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Socket inacessível';
      return { available: false, socketPath: this.target.display, error: msg };
    }
  }

  async detectCurrentBackendNetwork(): Promise<string | null> {
    const hostname = os.hostname();
    if (!hostname) return null;
    try {
      const res = await this.request<DockerInspectResponse>('GET', `/containers/${encodeURIComponent(hostname)}/json`, {
        timeoutMs: 3000,
      });
      if (res.statusCode === 200 && res.data?.NetworkSettings?.Networks) {
        const nets = Object.keys(res.data.NetworkSettings.Networks);
        return nets[0] || null;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[DockerClient] Falha ao detectar rede do container backend:', redactSecrets(msg));
    }
    return null;
  }

  async listImages(): Promise<Array<Record<string, unknown>>> {
    const res = await this.request<Array<Record<string, unknown>> & DockerErrorBody>('GET', '/images/json');
    if (res.statusCode >= 400) throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
    return Array.isArray(res.data) ? res.data : [];
  }

  async listContainers(all = true): Promise<Array<Record<string, unknown>>> {
    const res = await this.request<Array<Record<string, unknown>> & DockerErrorBody>(
      'GET',
      `/containers/json?all=${all ? '1' : '0'}`,
    );
    if (res.statusCode >= 400) throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
    return Array.isArray(res.data) ? res.data : [];
  }

  async inspectContainer(id: string): Promise<DockerInspectResponse | null> {
    const res = await this.request<DockerInspectResponse>('GET', `/containers/${encodeURIComponent(id)}/json`);
    if (res.statusCode === 404) return null;
    if (res.statusCode >= 400) throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
    return res.data;
  }

  async createContainer(name: string, payload: Record<string, unknown>): Promise<{ Id: string; Warnings?: string[] }> {
    const res = await this.request<({ Id: string; Warnings?: string[] } & DockerErrorBody)>(
      'POST',
      `/containers/create?name=${encodeURIComponent(name)}`,
      { body: payload, timeoutMs: 20000 },
    );
    if (res.statusCode >= 400) throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
    return res.data;
  }

  async startContainer(id: string): Promise<void> {
    const res = await this.request<DockerErrorBody>('POST', `/containers/${encodeURIComponent(id)}/start`);
    if (res.statusCode >= 400 && res.statusCode !== 304) throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
  }

  async stopContainer(id: string, timeoutSec = 5): Promise<void> {
    const res = await this.request<DockerErrorBody>('POST', `/containers/${encodeURIComponent(id)}/stop?t=${timeoutSec}`);
    if (res.statusCode >= 400 && res.statusCode !== 304 && res.statusCode !== 404) {
      throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
    }
  }

  async restartContainer(id: string, timeoutSec = 5): Promise<void> {
    const res = await this.request<DockerErrorBody>(
      'POST',
      `/containers/${encodeURIComponent(id)}/restart?t=${timeoutSec}`,
    );
    if (res.statusCode >= 400) throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
  }

  async removeContainer(id: string, force = true, removeVolumes = true): Promise<void> {
    const res = await this.request<DockerErrorBody>(
      'DELETE',
      `/containers/${encodeURIComponent(id)}?force=${force ? '1' : '0'}&v=${removeVolumes ? '1' : '0'}`,
    );
    if (res.statusCode >= 400 && res.statusCode !== 404) {
      throw new Error(res.data?.message || `HTTP ${res.statusCode}`);
    }
  }

  async buildImage(tag: string, dockerfileContent: string, labels: Record<string, string> = {}): Promise<string[]> {
    const tar = buildTarBuffer([{ name: 'Dockerfile', content: dockerfileContent }]);
    const params = new URLSearchParams({ t: tag, rm: '1' });
    if (Object.keys(labels).length > 0) {
      params.set('labels', JSON.stringify(labels));
    }
    const res = await this.request<DockerErrorBody>('POST', `/build?${params.toString()}`, {
      rawBody: tar,
      headers: { 'Content-Type': 'application/x-tar' },
      timeoutMs: 120000,
    });
    if (res.statusCode >= 400) {
      throw new Error(res.data?.message || res.rawText || `Docker build HTTP ${res.statusCode}`);
    }

    const logs: string[] = [];
    for (const line of res.rawText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as { error?: string; stream?: string };
        if (parsed.error) throw new Error(parsed.error);
        if (typeof parsed.stream === 'string' && parsed.stream.trim()) {
          logs.push(parsed.stream.trimEnd());
        }
      } catch (e: unknown) {
        if (e instanceof Error && !e.message.includes('JSON')) throw e;
      }
    }
    return logs;
  }
}

export const dockerClient = new DockerEngineClient();
