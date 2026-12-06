import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setOverrides = vi.hoisted(() => vi.fn());
vi.mock('vue-qrcode-reader', () => ({ setZXingModuleOverrides: setOverrides }));
vi.mock('zxing-wasm/reader/zxing_reader.wasm?url', () => ({ default: '/assets/zxing_reader.wasm' }));

// The module remembers a successful load, so each test starts from a fresh copy.
async function load() {
  vi.resetModules();
  return import('./qr-scanner');
}

const binary = new Uint8Array([0, 97, 115, 109]).buffer;
const reply = (ok = true, status = 200) => ({ ok, status, arrayBuffer: () => Promise.resolve(binary) });

describe('loadQrDecoder', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches the decoder from our own origin and hands its bytes to the scanner', async () => {
    fetchMock.mockResolvedValue(reply());
    const { loadQrDecoder } = await load();
    await loadQrDecoder();
    expect(fetchMock).toHaveBeenCalledWith('/assets/zxing_reader.wasm');
    expect(setOverrides).toHaveBeenCalledWith({ wasmBinary: binary, locateFile: expect.any(Function) });
  });

  it('never lets the decoder look for its binary anywhere else', async () => {
    fetchMock.mockResolvedValue(reply());
    const { loadQrDecoder } = await load();
    await loadQrDecoder();
    const { locateFile } = setOverrides.mock.calls[0]![0] as { locateFile: (path: string, prefix: string) => string };
    expect(locateFile('zxing_reader.wasm', 'https://cdn.example.com/')).toBe('/assets/zxing_reader.wasm');
    expect(locateFile('glue.js', 'https://cdn.example.com/')).toBe('https://cdn.example.com/glue.js');
  });

  it('loads once, however many scanners ask', async () => {
    fetchMock.mockResolvedValue(reply());
    const { loadQrDecoder } = await load();
    await Promise.all([loadQrDecoder(), loadQrDecoder()]);
    await loadQrDecoder();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(setOverrides).toHaveBeenCalledTimes(1);
  });

  it('rejects, configures nothing and tries again next time when the binary cannot be fetched', async () => {
    fetchMock.mockResolvedValueOnce(reply(false, 404)).mockRejectedValueOnce(new Error('Load failed')).mockResolvedValueOnce(reply());
    const { loadQrDecoder } = await load();
    await expect(loadQrDecoder()).rejects.toThrow('HTTP 404');
    await expect(loadQrDecoder()).rejects.toThrow('Load failed');
    expect(setOverrides).not.toHaveBeenCalled();
    await expect(loadQrDecoder()).resolves.toBeUndefined();
    expect(setOverrides).toHaveBeenCalledTimes(1);
  });
});
