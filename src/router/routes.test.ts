import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it } from 'vitest';
import routes from './routes';

const router = createRouter({ history: createMemoryHistory(), routes });

describe('routes', () => {
  it('puts every page but the 404 in one layout record, so the layout is not rebuilt between pages', () => {
    const pages = ['/', '/about', '/attendee', '/proposal', '/meeting_host', '/accounts', '/meetings', '/tools', '/attendance'];
    const layouts = pages.map((path) => router.resolve(path).matched[0]);
    for (const layout of layouts) expect(layout).toBe(layouts[0]);
    expect(layouts[0]?.path).toBe('/');
    expect(layouts[0]?.children.length).toBeGreaterThan(20);
  });

  it('keeps the 404 outside the layout', () => {
    const resolved = router.resolve('/no/such/page');
    expect(resolved.matched).toHaveLength(1);
    expect(resolved.matched[0]).not.toBe(router.resolve('/').matched[0]);
  });

  it('falls through to the 404 for anything that matches no page, however deep', () => {
    for (const path of ['/nope', '/about/extra', '/meeting_host/a/b/c/d/e/f', '/attendance/unknown']) {
      expect(router.resolve(path).matched).toHaveLength(1);
    }
  });

  it.each([
    ['/punch_in', {}],
    ['/punch_in/abc123', { passcode: 'abc123' }],
    ['/attendee', {}],
    ['/attendee/m1', { id: 'm1' }],
    ['/schedule_absence/m1', { id: 'm1' }],
    ['/proposal/u1/p1/cosign', { userId: 'u1', proposalId: 'p1' }],
    ['/meeting_host/m1', { id: 'm1' }],
    ['/meeting_host/m1/agenda', { id: 'm1' }],
    ['/meeting_host/m1/agenda/p1', { id: 'm1', proposalId: 'p1' }],
    ['/meeting_host/m1/agenda/p1/vote/v1', { id: 'm1', proposalId: 'p1', votableId: 'v1' }],
    ['/meetings', {}],
    ['/meetings/m1', { id: 'm1' }],
    ['/meetings/m1/proposals/p1', { id: 'm1', proposalId: 'p1' }],
    ['/meetings/m1/proposals/p1/votables', { id: 'm1', proposalId: 'p1' }],
  ])('%s reads its params', (path, params) => {
    const resolved = router.resolve(path);
    expect(resolved.matched).toHaveLength(2);
    expect(resolved.params).toEqual(params);
  });

  it('keeps the passive display apart from a meeting called "passive"', () => {
    const passive = router.resolve('/meeting_host/passive');
    expect(passive.params).toEqual({});
    expect(router.resolve('/meeting_host/passive/agenda').params).toEqual({ id: 'passive' });
  });

  it('has no two pages at the same path', () => {
    const layout = routes.find((route) => route.path === '/');
    const paths = layout?.children?.map((child) => child.path) ?? [];
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('has the catch-all last', () => {
    expect(routes.at(-1)?.path).toBe('/:catchAll(.*)*');
  });
});

describe('route components', () => {
  // `vue-tsc` reads every `.vue` import as a module with a default export, so it cannot notice a page that was
  // renamed or moved; only a build would. This reads the table the way the bundler does.
  const source = readFileSync(join(import.meta.dirname, 'routes.ts'), 'utf8');
  const files = [...source.matchAll(/import\('([^']+)'\)/g)].map((match) => match[1]!);
  // `layouts/…` and `pages/…` are aliases of the folders of that name under src.
  const resolve = (specifier: string) => join(import.meta.dirname, '..', specifier);

  it('lazy-loads a page for every route', () => {
    expect(files.length).toBeGreaterThan(25);
  });

  it.each(files)('%s exists', (specifier) => {
    expect(existsSync(resolve(specifier))).toBe(true);
  });
});
