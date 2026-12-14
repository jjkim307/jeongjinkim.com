// @vitest-environment node
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

describe('scaffold build', () => {
  beforeAll(() => {
    execSync('npm run build', { cwd: root, stdio: 'pipe', timeout: 120_000 });
  }, 120_000);

  it('builds /tasks with noindex, nofollow', () => {
    expect(read('dist/tasks/index.html')).toContain('noindex, nofollow');
  });

  it('keeps /tasks out of the sitemap', () => {
    expect(read('dist/sitemap-0.xml')).not.toContain('/tasks');
  });

  it('still builds the existing site', () => {
    expect(read('dist/index.html')).toContain('JeongJin');
  });
});
