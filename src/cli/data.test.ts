import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MUTE } from '../hook/mute';
import { backupName, dataFolder, deleteData, prepareData, readToken, type DataFolder } from './data';

let root: string;
let hook: string;
let data: DataFolder;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'officommand-data-'));
  hook = join(root, 'built.mjs');
  writeFileSync(hook, `// new, knows ${MUTE}`);
  data = dataFolder({ OFFICOMMAND_DATA_DIR: join(root, 'data') });
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

describe('the data folder', () => {
  it('is prepared again without losing the settings and the token', () => {
    prepareData(data, hook, {});
    const token = readToken(data);
    writeFileSync(data.config, '{"port": 5000}');
    writeFileSync(data.hook, `// old, knows ${MUTE}`);
    writeFileSync(data.installs, '[]');
    expect(prepareData(data, hook, {}).port).toBe(5000);
    expect(readToken(data)).toBe(token);
    expect(readFileSync(data.hook, 'utf8')).toContain('new');
  });

  it.each(['hook.mjs', 'installs.json', 'token', 'office.json'])(
    'is not taken over when a file of somebody else is called %s',
    (name) => {
      mkdirSync(data.dir);
      writeFileSync(join(data.dir, name), 'mine');
      expect(() => prepareData(data, hook, {})).toThrow(name);
      expect(readFileSync(join(data.dir, name), 'utf8')).toBe('mine');
      expect(readdirSync(data.dir)).toEqual([name]);
    },
  );

  it('may hold settings before the first start', () => {
    mkdirSync(data.dir);
    writeFileSync(data.config, '{"port": 5000}');
    expect(prepareData(data, hook, {}).port).toBe(5000);
  });

  it('does not work with an empty token, which everybody would know', () => {
    prepareData(data, hook, {});
    writeFileSync(data.token, '\n');
    expect(() => readToken(data)).toThrow(/is empty/);
  });

  it('loses only our own files when it is deleted', () => {
    prepareData(data, hook, {});
    const ours = [backupName('/x/.claude/settings.json'), backupName('/x/.claude/settings.local.json')];
    const theirs = ['photos.zip', 'settings.json', '2026-12-24-settings.json', `my ${ours[0]}`, `${ours[0]}.old`];
    for (const name of [...ours, ...theirs]) writeFileSync(join(data.backups, name), 'x');
    mkdirSync(join(data.backups, '2025'));
    deleteData(data);
    expect(readdirSync(data.dir)).toEqual(['backups']);
    expect(readdirSync(data.backups).sort()).toEqual([...theirs, '2025'].sort());
  });

  it('goes as a whole when nothing else is in it', () => {
    prepareData(data, hook, {});
    const { dir, backups, versions, ...files } = data;
    for (const path of Object.values(files)) writeFileSync(path, 'x');
    for (const name of ['1.0.0', '1.1.0.part']) mkdirSync(join(versions, name, 'cli'), { recursive: true });
    writeFileSync(join(backups, backupName('/x/settings.json')), 'x');
    deleteData(data);
    expect(existsSync(dir)).toBe(false);
  });
});
