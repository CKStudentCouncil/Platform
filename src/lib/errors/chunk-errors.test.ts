import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The module keeps a "reloading" flag for the life of the page, so each test starts from a fresh copy.
async function load() {
  vi.resetModules();
  return import('./chunk-errors');
}

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://example.com/assets/AttendeePage-abc.js',
    'Importing a module script failed.',
    'error loading dynamically imported module',
    'Unable to preload CSS for /assets/MainLayout-abc.css',
    "Expected a JavaScript module script but the server responded with a MIME type of 'text/html' ... 'text/html' is not a valid JavaScript MIME type.",
  ])('recognises %s', async (message) => {
    const { isChunkLoadError } = await load();
    expect(isChunkLoadError(new Error(message))).toBe(true);
    expect(isChunkLoadError(message)).toBe(true);
    expect(isChunkLoadError({ message })).toBe(true);
  });

  it('is not fooled by other errors', async () => {
    const { isChunkLoadError } = await load();
    expect(isChunkLoadError(new Error('Network Error'))).toBe(false);
    expect(isChunkLoadError('something else')).toBe(false);
    expect(isChunkLoadError({})).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe('reloadForNewVersion', () => {
  const reload = vi.fn();
  const assign = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal('window', { location: { pathname: '/attendee', search: '?x=1', reload, assign }, addEventListener: vi.fn() });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    reload.mockClear();
    assign.mockClear();
  });

  it('reloads the page once and says so', async () => {
    const { isReloadingForNewVersion, reloadForNewVersion } = await load();
    expect(isReloadingForNewVersion()).toBe(false);
    expect(reloadForNewVersion()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(isReloadingForNewVersion()).toBe(true);
  });

  it('goes to the target instead when it differs from where the page is', async () => {
    const { reloadForNewVersion } = await load();
    expect(reloadForNewVersion('/proposal')).toBe(true);
    expect(assign).toHaveBeenCalledWith('/proposal');
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads rather than navigates when the target is the current page', async () => {
    const { reloadForNewVersion } = await load();
    expect(reloadForNewVersion('/attendee?x=1')).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it('will not reload twice in a session, so a chunk that is really missing cannot loop', async () => {
    const { reloadForNewVersion } = await load();
    expect(reloadForNewVersion()).toBe(true);
    expect(reloadForNewVersion()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('may reload again once a navigation has completed', async () => {
    const { clearChunkReloadFlag, reloadForNewVersion } = await load();
    reloadForNewVersion();
    clearChunkReloadFlag();
    expect(reloadForNewVersion()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('declines when session storage is unavailable, since a loop could not be detected', async () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    const { isReloadingForNewVersion, reloadForNewVersion } = await load();
    expect(reloadForNewVersion()).toBe(false);
    expect(isReloadingForNewVersion()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('installPreloadErrorHandler', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function install() {
    const addEventListener = vi.fn();
    const location = { pathname: '/', search: '', reload: vi.fn(), assign: vi.fn() };
    vi.stubGlobal('window', { location, addEventListener });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    return { addEventListener, location };
  }

  it('swallows the event only when it is reloading the page anyway', async () => {
    sessionStorage.clear();
    const { addEventListener, location } = install();
    const { installPreloadErrorHandler } = await load();
    installPreloadErrorHandler();
    expect(addEventListener).toHaveBeenCalledWith('vite:preloadError', expect.any(Function));
    const handler = addEventListener.mock.calls[0]?.[1] as (event: Event) => void;

    const preventFirst = vi.fn();
    handler({ preventDefault: preventFirst } as unknown as Event);
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(preventFirst).toHaveBeenCalled();

    // The guard now declines, so Vite is left to rethrow with the browser's own wording.
    const preventSecond = vi.fn();
    handler({ preventDefault: preventSecond } as unknown as Event);
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(preventSecond).not.toHaveBeenCalled();
  });
});
