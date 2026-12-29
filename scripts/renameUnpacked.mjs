import fs from 'node:fs';
import path from 'node:path';

/** 打包输出根目录绝对路径 */
const releaseDir = path.resolve(process.cwd(), 'release');

/** electron-builder 默认生成的 Windows 免安装目录路径 */
const sourceDir = path.join(releaseDir, 'win-unpacked');

/** 目标免安装目录路径（统一命名为 markflow） */
const targetDir = path.join(releaseDir, 'markflow');

/**
 * 将打包产出的 win-unpacked 目录重命名为 markflow
 */
const renameUnpackedDir = () => {
  if (!fs.existsSync(sourceDir)) {
    return;
  }
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
  fs.renameSync(sourceDir, targetDir);
};

renameUnpackedDir();
