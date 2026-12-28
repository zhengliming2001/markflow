import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import type {
  ReadAssetParams,
  SaveImageParams,
  SaveImageResult
} from '../src/types/markflow';

/** 允许的图片扩展名到 MIME 类型映射表 */
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp'
};

/** MIME 类型到默认保存扩展名映射表 */
const EXT_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/bmp': '.bmp'
};

/** 单个图片资源大小上限（20MB） */
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/** 默认本地图片归档子目录名 */
const ASSETS_DIR_NAME = 'assets';

/**
 * 推导安全图片文件扩展名
 * @param fileName 原始文件名
 * @param mimeType MIME 类型
 * @returns 带点号的安全扩展名，不支持时返回 null
 */
const resolveImageExtension = (fileName: string, mimeType: string): string | null => {
  const fromMime = EXT_BY_MIME[mimeType.toLowerCase()];
  if (fromMime) {
    return fromMime;
  }
  const fromName = path.extname(fileName).toLowerCase();
  return IMAGE_MIME_BY_EXT[fromName] ? fromName : null;
};

/**
 * 计算图片应归档保存的基目录及返回的 Markdown 路径策略
 * @param currentFilePath 当前文档路径
 * @param rootFolderPath 当前工作区根目录路径
 * @returns 目标目录、assets 子目录及是否使用相对路径
 */
const resolveAssetsTargetDir = (
  currentFilePath: string | null,
  rootFolderPath: string | null
): { baseDir: string; assetsDir: string; useRelative: boolean } => {
  if (currentFilePath) {
    const baseDir = path.dirname(path.resolve(currentFilePath));
    return {
      baseDir,
      assetsDir: path.join(baseDir, ASSETS_DIR_NAME),
      useRelative: true
    };
  }
  if (rootFolderPath) {
    const baseDir = path.resolve(rootFolderPath);
    return {
      baseDir,
      assetsDir: path.join(baseDir, ASSETS_DIR_NAME),
      useRelative: true
    };
  }
  const tempBaseDir = path.join(os.tmpdir(), 'markflow_assets');
  return {
    baseDir: tempBaseDir,
    assetsDir: tempBaseDir,
    useRelative: false
  };
};

/**
 * 将粘贴或拖入的图片保存至文档同级 assets/ 目录
 * @param params 图片保存参数
 * @returns 保存结果与可直接插入 Markdown 的引用路径
 */
export const saveImageAssetToDisk = async (
  params: SaveImageParams
): Promise<SaveImageResult> => {
  try {
    const ext = resolveImageExtension(params.fileName, params.mimeType);
    if (!ext) {
      return {
        success: false,
        error: '仅支持保存 PNG / JPG / GIF / WebP / SVG / BMP 图片'
      };
    }

    const buffer = Buffer.from(params.base64Data, 'base64');
    if (buffer.length === 0) {
      return { success: false, error: '图片数据为空' };
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      return { success: false, error: '图片大小超过 20MB 限制' };
    }

    const { assetsDir, useRelative } = resolveAssetsTargetDir(
      params.currentFilePath,
      params.rootFolderPath
    );
    await fs.mkdir(assetsDir, { recursive: true });

    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const savedFileName = `markflow_img_${Date.now()}_${randomSuffix}${ext}`;
    const savedPath = path.join(assetsDir, savedFileName);

    await fs.writeFile(savedPath, buffer);

    const markdownPath = useRelative
      ? `${ASSETS_DIR_NAME}/${savedFileName}`
      : savedPath.replace(/\\/g, '/');

    return {
      success: true,
      fileName: params.fileName,
      markdownPath,
      savedPath
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存图片失败';
    return {
      success: false,
      error: message
    };
  }
};

/**
 * 将本地磁盘已有的图片文件复制归档至文档同级 assets/ 目录
 * @param sourceFilePath 用户选取的源图片路径
 * @param currentFilePath 当前文档路径
 * @param rootFolderPath 当前工作区根目录路径
 * @returns 保存结果与相对引用路径
 */
export const copyLocalImageToAssets = async (
  sourceFilePath: string,
  currentFilePath: string | null,
  rootFolderPath: string | null
): Promise<SaveImageResult> => {
  try {
    const resolvedSource = path.resolve(sourceFilePath);
    const originalName = path.basename(resolvedSource);
    const ext = path.extname(originalName).toLowerCase();
    const mime = IMAGE_MIME_BY_EXT[ext];
    if (!mime) {
      return {
        success: false,
        error: '仅支持 PNG / JPG / GIF / WebP / SVG / BMP 图片格式'
      };
    }
    const stat = await fs.stat(resolvedSource);
    if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) {
      return { success: false, error: '图片不存在或超过 20MB 大小限制' };
    }
    const fileBuf = await fs.readFile(resolvedSource);
    return await saveImageAssetToDisk({
      currentFilePath,
      rootFolderPath,
      fileName: originalName,
      mimeType: mime,
      base64Data: fileBuf.toString('base64')
    });
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '读取所选图片失败'
    };
  }
};

/**
 * 解析 Markdown 图片路径为安全的本地磁盘绝对路径
 * @param params 读取参数
 * @returns 解析出的安全绝对路径；不允许越界或非图片扩展名时返回 null
 */
const resolveLocalAssetAbsolutePath = (params: ReadAssetParams): string | null => {
  const raw = params.assetPath.trim();
  if (!raw) {
    return null;
  }

  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }

  const candidateAbsolute = path.isAbsolute(decoded)
    ? path.resolve(decoded)
    : (() => {
        const baseDir = params.currentFilePath
          ? path.dirname(path.resolve(params.currentFilePath))
          : params.rootFolderPath
            ? path.resolve(params.rootFolderPath)
            : path.join(os.tmpdir(), 'markflow_assets');
        return path.resolve(baseDir, decoded);
      })();

  const ext = path.extname(candidateAbsolute).toLowerCase();
  if (!IMAGE_MIME_BY_EXT[ext]) {
    return null;
  }

  // 对相对路径施加边界约束，防止 ../ 越出当前文档或工作区目录
  if (!path.isAbsolute(decoded)) {
    const allowedRoots: string[] = [];
    if (params.currentFilePath) {
      allowedRoots.push(path.dirname(path.resolve(params.currentFilePath)));
    }
    if (params.rootFolderPath) {
      allowedRoots.push(path.resolve(params.rootFolderPath));
    }
    allowedRoots.push(path.join(os.tmpdir(), 'markflow_assets'));

    const isInsideAllowed = allowedRoots.some((rootDir) => {
      const rel = path.relative(rootDir, candidateAbsolute);
      return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
    });
    if (!isInsideAllowed) {
      return null;
    }
  }

  return candidateAbsolute;
};

/**
 * 安全读取本地图片资源为可供渲染进程预览及导出的 Data URL
 * @param params 图片资产定位参数
 * @returns Data URL 字符串，不存在或不合规返回 null
 */
export const readLocalAssetAsDataUrl = async (
  params: ReadAssetParams
): Promise<string | null> => {
  try {
    const absPath = resolveLocalAssetAbsolutePath(params);
    if (!absPath) {
      return null;
    }
    const stat = await fs.stat(absPath);
    if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) {
      return null;
    }
    const ext = path.extname(absPath).toLowerCase();
    const mime = IMAGE_MIME_BY_EXT[ext];
    if (!mime) {
      return null;
    }
    const content = await fs.readFile(absPath);
    return `data:${mime};base64,${content.toString('base64')}`;
  } catch {
    return null;
  }
};
