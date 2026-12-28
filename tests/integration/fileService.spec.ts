import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createDirectory,
  createMarkdownFile,
  isMarkdownFileName,
  readCustomCssFile,
  readDirectoryTree,
  readMarkdownFile,
  renameTarget,
  resolveSafeChildPath,
  validateEntryName,
  writeMarkdownFile
} from '../../electron/fileService';

/** 每个用例使用的隔离临时根目录 */
let tempRootDir = '';

beforeEach(async () => {
  tempRootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'markflow-fs-test-'));
});

afterEach(async () => {
  if (tempRootDir) {
    await fs.rm(tempRootDir, { recursive: true, force: true });
    tempRootDir = '';
  }
});

describe('fileService 本地文件读写与目录树集成测试', () => {
  it('能够识别受支持的 Markdown 扩展名并拒绝非 Markdown 文件读取', async () => {
    expect(isMarkdownFileName('notes.md')).toBe(true);
    expect(isMarkdownFileName('README.MARKDOWN')).toBe(true);
    expect(isMarkdownFileName('script.ts')).toBe(false);
    expect(isMarkdownFileName('style.css')).toBe(false);

    const txtPath = path.join(tempRootDir, 'plain.txt');
    await fs.writeFile(txtPath, 'not markdown', 'utf-8');

    const denied = await readMarkdownFile(txtPath);
    expect(denied).toBeNull();
  });

  it('能够通过 writeMarkdownFile 与 readMarkdownFile 完成 UTF-8 中文内容读写闭环', async () => {
    const mdPath = path.join(tempRootDir, 'journal.md');
    const content = '# 今日记录\n\n保持类纸感阅读体验。\n';

    const writeResult = await writeMarkdownFile(mdPath, content);
    expect(writeResult.success).toBe(true);
    expect(writeResult.fileName).toBe('journal.md');

    const readResult = await readMarkdownFile(mdPath);
    expect(readResult).not.toBeNull();
    expect(readResult?.fileName).toBe('journal.md');
    expect(readResult?.content).toBe(content);

    const missingResult = await readMarkdownFile(
      path.join(tempRootDir, 'does-not-exist.md')
    );
    expect(missingResult).toBeNull();
  });

  it('能够创建文件（自动补全 .md）、创建目录并拦截同名冲突与非法命名/路径穿越', async () => {
    const invalidNames = [
      '',
      '   ',
      ' leadingSpace',
      '../escape.md',
      'sub/nested.md',
      'bad\\name.md',
      'bad:name.md',
      'bad*name.md',
      'trailingDot.'
    ];

    for (const invalidName of invalidNames) {
      expect(validateEntryName(invalidName)).not.toBeNull();
      expect(() => resolveSafeChildPath(tempRootDir, invalidName)).toThrow();
    }

    const createdFile = await createMarkdownFile(tempRootDir, 'draftNote');
    expect(createdFile.success).toBe(true);
    expect(createdFile.fileName).toBe('draftNote.md');

    const duplicateFile = await createMarkdownFile(tempRootDir, 'draftNote.md');
    expect(duplicateFile.success).toBe(false);

    const traversalAttempt = await createMarkdownFile(tempRootDir, '../evil');
    expect(traversalAttempt.success).toBe(false);

    const createdDir = await createDirectory(tempRootDir, 'docs');
    expect(createdDir.success).toBe(true);
    expect(createdDir.fileName).toBe('docs');

    const duplicateDir = await createDirectory(tempRootDir, 'docs');
    expect(duplicateDir.success).toBe(false);
  });

  it('能够安全重命名文件与目录并保持文件扩展名规范', async () => {
    const created = await createMarkdownFile(tempRootDir, 'alpha');
    expect(created.success).toBe(true);
    const originalPath = created.filePath!;
    await writeMarkdownFile(originalPath, '# Alpha');

    const renamed = await renameTarget(originalPath, 'beta');
    expect(renamed.success).toBe(true);
    expect(renamed.fileName).toBe('beta.md');

    const readRenamed = await readMarkdownFile(renamed.filePath!);
    expect(readRenamed?.content).toBe('# Alpha');

    const illegalRename = await renameTarget(renamed.filePath!, '../hack.md');
    expect(illegalRename.success).toBe(false);
  });

  it('能够扫描目录树：过滤非 Markdown 与忽略目录，并按目录优先与字母序排列', async () => {
    await createDirectory(tempRootDir, 'zetaFolder');
    await createDirectory(tempRootDir, 'alphaFolder');
    await createDirectory(tempRootDir, 'node_modules');
    await createDirectory(tempRootDir, '.git');

    await createMarkdownFile(tempRootDir, 'b-note');
    await createMarkdownFile(tempRootDir, 'a-note');
    await fs.writeFile(path.join(tempRootDir, 'ignore.png'), 'binary', 'utf-8');
    await createMarkdownFile(
      path.join(tempRootDir, 'alphaFolder'),
      'nested.markdown'
    );
    await createMarkdownFile(
      path.join(tempRootDir, 'node_modules'),
      'should-ignore.md'
    );

    const tree = await readDirectoryTree(tempRootDir);
    const topNames = tree.map((node) => node.name);

    expect(topNames).toEqual([
      'alphaFolder',
      'zetaFolder',
      'a-note.md',
      'b-note.md'
    ]);
    expect(topNames).not.toContain('node_modules');
    expect(topNames).not.toContain('.git');
    expect(topNames).not.toContain('ignore.png');

    const alphaNode = tree.find((node) => node.name === 'alphaFolder');
    expect(alphaNode?.isDirectory).toBe(true);
    expect(alphaNode?.children?.map((c) => c.name)).toEqual([
      'nested.markdown'
    ]);
  });

  it('readCustomCssFile 能够校验 .css 扩展名与 1MB 大小限制', async () => {
    const cssPath = path.join(tempRootDir, 'custom.css');
    const cssBody = ':root { --mf_bg_paper: #fffdf8; }';
    await fs.writeFile(cssPath, cssBody, 'utf-8');

    const validResult = await readCustomCssFile(cssPath);
    expect(validResult).not.toBeNull();
    expect(validResult?.fileName).toBe('custom.css');
    expect(validResult?.cssText).toBe(cssBody);

    const nonCssPath = path.join(tempRootDir, 'theme.txt');
    await fs.writeFile(nonCssPath, cssBody, 'utf-8');
    expect(await readCustomCssFile(nonCssPath)).toBeNull();

    const oversizedCssPath = path.join(tempRootDir, 'oversized.css');
    await fs.writeFile(
      oversizedCssPath,
      'a'.repeat(1024 * 1024 + 64),
      'utf-8'
    );
    expect(await readCustomCssFile(oversizedCssPath)).toBeNull();
  });
});
