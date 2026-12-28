import type { BuiltinThemeId } from '../types/markflow';

/**
 * Mermaid 图表主题变量配置
 */
export interface ThemeMermaidPalette {
  /** 图表画布背景 */
  background: string;
  /** 节点主背景 */
  primaryColor: string;
  /** 节点文字颜色 */
  primaryTextColor: string;
  /** 节点边框颜色 */
  primaryBorderColor: string;
  /** 连接线与箭头颜色 */
  lineColor: string;
  /** 次级背景 */
  secondaryColor: string;
  /** 第三级背景 */
  tertiaryColor: string;
  /** 子图背景 */
  clusterBkg: string;
  /** 子图边框 */
  clusterBorder: string;
  /** 连线文字底色 */
  edgeLabelBackground: string;
}

/**
 * HTML 导出调色板配置
 */
export interface ThemeExportPalette {
  /** 外部背景色 */
  bgApp: string;
  /** 纸张背景色 */
  bgPaper: string;
  /** 主文字色 */
  textPrimary: string;
  /** 次文字色 */
  textSecondary: string;
  /** 辅助文字色 */
  textMuted: string;
  /** 细边框色 */
  border: string;
  /** 强调色 */
  accent: string;
  /** 引用背景 */
  quoteBg: string;
  /** 引用左竖线色 */
  quoteBorder: string;
  /** 代码块底色 */
  codeBg: string;
  /** 代码块头底色 */
  codeHeaderBg: string;
  /** 行内代码底色 */
  inlineCodeBg: string;
  /** 行内代码文字色 */
  inlineCodeText: string;
  /** 表头背景 */
  tableHeaderBg: string;
  /** 斑马纹背景 */
  tableStripeBg: string;
  /** 高亮关键字色 */
  hlKeyword: string;
  /** 高亮字符串色 */
  hlString: string;
  /** 高亮注释色 */
  hlComment: string;
  /** 高亮数字色 */
  hlNumber: string;
  /** 高亮函数色 */
  hlFunction: string;
  /** 高亮类型色 */
  hlType: string;
  /** 高亮属性色 */
  hlProperty: string;
  /** 高亮标签色 */
  hlTag: string;
  /** 高亮 HTML 属性色 */
  hlAttr: string;
  /** 高亮运算符色 */
  hlOperator: string;
}

/**
 * 单套内置主题完整元数据定义
 */
export interface ThemeDefinition {
  /** 主题唯一标识 */
  id: BuiltinThemeId;
  /** 英文短名 */
  label: string;
  /** 中文名 */
  nameZh: string;
  /** 简短风格描述 */
  description: string;
  /** 浅色或深色分组 */
  polarity: 'light' | 'dark';
  /** Mermaid 专属主题变量 */
  mermaid: ThemeMermaidPalette;
  /** 独立 HTML 导出专属色盘 */
  exportPalette: ThemeExportPalette;
}

/**
 * Markflow 内置 7 套精品主题列表（4 浅色 + 3 深色）
 */
export const BUILTIN_THEME_LIST: ReadonlyArray<ThemeDefinition> = [
  {
    id: 'pure',
    label: 'Pure',
    nameZh: '素宣',
    description: '素净宣纸白底与清朗黛墨',
    polarity: 'light',
    mermaid: {
      background: '#FFFFFF',
      primaryColor: '#F6F7F9',
      primaryTextColor: '#1E242B',
      primaryBorderColor: '#9AA5B1',
      lineColor: '#6B7785',
      secondaryColor: '#F9FAFB',
      tertiaryColor: '#FFFFFF',
      clusterBkg: '#F8F9FA',
      clusterBorder: '#CBD2D9',
      edgeLabelBackground: '#FFFFFF'
    },
    exportPalette: {
      bgApp: '#F5F6F7',
      bgPaper: '#FFFFFF',
      textPrimary: '#1E242B',
      textSecondary: '#525B66',
      textMuted: '#88929D',
      border: '#E5E7EB',
      accent: '#334E68',
      quoteBg: '#F6F7F8',
      quoteBorder: '#CBD2D9',
      codeBg: '#F6F7F8',
      codeHeaderBg: '#EEF0F2',
      inlineCodeBg: '#F3F4F6',
      inlineCodeText: '#A33A48',
      tableHeaderBg: '#F4F5F7',
      tableStripeBg: '#FAFBFC',
      hlKeyword: '#6B46C1',
      hlString: '#226E4D',
      hlComment: '#9AA5B1',
      hlNumber: '#B45309',
      hlFunction: '#2B5B84',
      hlType: '#8A6315',
      hlProperty: '#1E6E73',
      hlTag: '#B83232',
      hlAttr: '#9C5B1A',
      hlOperator: '#4E5D6C'
    }
  },
  {
    id: 'paper',
    label: 'Paper',
    nameZh: '暖纸',
    description: '亚麻底色与森林墨绿',
    polarity: 'light',
    mermaid: {
      background: '#FFFEFB',
      primaryColor: '#F3F7F4',
      primaryTextColor: '#22211E',
      primaryBorderColor: '#5B8B77',
      lineColor: '#4A7260',
      secondaryColor: '#F6F4EE',
      tertiaryColor: '#FAF8F3',
      clusterBkg: '#F8F6F0',
      clusterBorder: '#CFC8BA',
      edgeLabelBackground: '#FFFEFB'
    },
    exportPalette: {
      bgApp: '#EFECE4',
      bgPaper: '#FFFEFB',
      textPrimary: '#22211E',
      textSecondary: '#58544C',
      textMuted: '#8F897E',
      border: '#E2DDD2',
      accent: '#24634D',
      quoteBg: '#F6F8F6',
      quoteBorder: '#5B8B77',
      codeBg: '#F6F4EE',
      codeHeaderBg: '#F0EDE5',
      inlineCodeBg: '#F3EFE7',
      inlineCodeText: '#94402E',
      tableHeaderBg: '#F3F0E8',
      tableStripeBg: '#FAF9F5',
      hlKeyword: '#7C3A8C',
      hlString: '#2E6B47',
      hlComment: '#8A8377',
      hlNumber: '#B05A1E',
      hlFunction: '#215A94',
      hlType: '#8A6315',
      hlProperty: '#1E6E73',
      hlTag: '#A63A3A',
      hlAttr: '#8E5A21',
      hlOperator: '#4F6475'
    }
  },
  {
    id: 'sepia',
    label: 'Sepia',
    nameZh: '羊皮',
    description: '复古暖茶与琥珀棕',
    polarity: 'light',
    mermaid: {
      background: '#FBF4E6',
      primaryColor: '#F4E8D2',
      primaryTextColor: '#3A2C1E',
      primaryBorderColor: '#9D6B3B',
      lineColor: '#8A5628',
      secondaryColor: '#F1E7D5',
      tertiaryColor: '#F8EFE0',
      clusterBkg: '#F3E9D8',
      clusterBorder: '#CBB89D',
      edgeLabelBackground: '#FBF4E6'
    },
    exportPalette: {
      bgApp: '#E8DFCE',
      bgPaper: '#FBF4E6',
      textPrimary: '#3A2C1E',
      textSecondary: '#66523E',
      textMuted: '#988169',
      border: '#DBCDB5',
      accent: '#8A5628',
      quoteBg: '#F4EBDA',
      quoteBorder: '#B08456',
      codeBg: '#F1E8D8',
      codeHeaderBg: '#E9DEC9',
      inlineCodeBg: '#EEE3CE',
      inlineCodeText: '#8C3B2B',
      tableHeaderBg: '#EEE2CC',
      tableStripeBg: '#F6EEE0',
      hlKeyword: '#8B3E62',
      hlString: '#496E2D',
      hlComment: '#9A846B',
      hlNumber: '#A34E18',
      hlFunction: '#335B7C',
      hlType: '#8B5A12',
      hlProperty: '#306B68',
      hlTag: '#9C3B2D',
      hlAttr: '#8A5A1C',
      hlOperator: '#695745'
    }
  },
  {
    id: 'mist',
    label: 'Mist',
    nameZh: '雾蓝',
    description: '清透冰雾与靛湖蓝',
    polarity: 'light',
    mermaid: {
      background: '#FCFDFE',
      primaryColor: '#EEF4FA',
      primaryTextColor: '#1E2936',
      primaryBorderColor: '#5B84AA',
      lineColor: '#3B6A94',
      secondaryColor: '#F2F6FA',
      tertiaryColor: '#F7FAFC',
      clusterBkg: '#F0F4F8',
      clusterBorder: '#C5D1DF',
      edgeLabelBackground: '#FCFDFE'
    },
    exportPalette: {
      bgApp: '#EAEFF4',
      bgPaper: '#FCFDFE',
      textPrimary: '#1E2936',
      textSecondary: '#4F5E70',
      textMuted: '#8190A2',
      border: '#D6E0EA',
      accent: '#2B5B84',
      quoteBg: '#F2F6FA',
      quoteBorder: '#648FB5',
      codeBg: '#F1F5F9',
      codeHeaderBg: '#E7EEF4',
      inlineCodeBg: '#EDF2F7',
      inlineCodeText: '#9E3C4C',
      tableHeaderBg: '#ECF1F6',
      tableStripeBg: '#F6F9FC',
      hlKeyword: '#6B3FA0',
      hlString: '#1F6F56',
      hlComment: '#8090A3',
      hlNumber: '#B45309',
      hlFunction: '#1D5B9B',
      hlType: '#7C5A10',
      hlProperty: '#0F6B7A',
      hlTag: '#B03A48',
      hlAttr: '#8C5214',
      hlOperator: '#4C5F73'
    }
  },
  {
    id: 'ink',
    label: 'Ink',
    nameZh: '深墨',
    description: '深石墨灰与鼠尾草绿',
    polarity: 'dark',
    mermaid: {
      background: '#1E2024',
      primaryColor: '#292E34',
      primaryTextColor: '#E8E4DB',
      primaryBorderColor: '#6BA88F',
      lineColor: '#7EA593',
      secondaryColor: '#23282D',
      tertiaryColor: '#25292E',
      clusterBkg: '#23262B',
      clusterBorder: '#424A52',
      edgeLabelBackground: '#1E2024'
    },
    exportPalette: {
      bgApp: '#131416',
      bgPaper: '#1F2125',
      textPrimary: '#E8E4DB',
      textSecondary: '#B7B2A8',
      textMuted: '#7E7A72',
      border: '#32353B',
      accent: '#72B397',
      quoteBg: '#242A28',
      quoteBorder: '#6BA88F',
      codeBg: '#181A1D',
      codeHeaderBg: '#1E2024',
      inlineCodeBg: '#292C32',
      inlineCodeText: '#E8A68F',
      tableHeaderBg: '#26292F',
      tableStripeBg: '#23262B',
      hlKeyword: '#C695E6',
      hlString: '#96C989',
      hlComment: '#6F7682',
      hlNumber: '#E5A872',
      hlFunction: '#7AB4F5',
      hlType: '#E5C67E',
      hlProperty: '#7FC3C3',
      hlTag: '#E88388',
      hlAttr: '#E5B278',
      hlOperator: '#89B8D8'
    }
  },
  {
    id: 'nord',
    label: 'Nord',
    nameZh: '极夜',
    description: '北欧冷蓝与冰川青',
    polarity: 'dark',
    mermaid: {
      background: '#272E3B',
      primaryColor: '#303949',
      primaryTextColor: '#E5E9F0',
      primaryBorderColor: '#81A1C1',
      lineColor: '#88C0D0',
      secondaryColor: '#2B3342',
      tertiaryColor: '#2E3645',
      clusterBkg: '#242A36',
      clusterBorder: '#434C5E',
      edgeLabelBackground: '#272E3B'
    },
    exportPalette: {
      bgApp: '#1E242E',
      bgPaper: '#272E3B',
      textPrimary: '#E5E9F0',
      textSecondary: '#B8C2D1',
      textMuted: '#7B879B',
      border: '#3B4454',
      accent: '#7EB6D9',
      quoteBg: '#2D3646',
      quoteBorder: '#81A1C1',
      codeBg: '#202631',
      codeHeaderBg: '#252C38',
      inlineCodeBg: '#323B4B',
      inlineCodeText: '#EBCB8B',
      tableHeaderBg: '#2F3847',
      tableStripeBg: '#2B3341',
      hlKeyword: '#B48EAD',
      hlString: '#A3BE8C',
      hlComment: '#6D7A91',
      hlNumber: '#D08770',
      hlFunction: '#88C0D0',
      hlType: '#EBCB8B',
      hlProperty: '#8FBCBB',
      hlTag: '#BF616A',
      hlAttr: '#D08770',
      hlOperator: '#81A1C1'
    }
  },
  {
    id: 'forest',
    label: 'Forest',
    nameZh: '苔夜',
    description: '静谧松林与柔和苔绿',
    polarity: 'dark',
    mermaid: {
      background: '#1A231F',
      primaryColor: '#222F29',
      primaryTextColor: '#E3EBE5',
      primaryBorderColor: '#76B08D',
      lineColor: '#86C19D',
      secondaryColor: '#1E2823',
      tertiaryColor: '#202B26',
      clusterBkg: '#171F1B',
      clusterBorder: '#35453C',
      edgeLabelBackground: '#1A231F'
    },
    exportPalette: {
      bgApp: '#121815',
      bgPaper: '#1A231F',
      textPrimary: '#E3EBE5',
      textSecondary: '#AEC0B4',
      textMuted: '#718578',
      border: '#2D3B33',
      accent: '#86C19D',
      quoteBg: '#1F2B25',
      quoteBorder: '#76B08D',
      codeBg: '#141B18',
      codeHeaderBg: '#18211C',
      inlineCodeBg: '#24302A',
      inlineCodeText: '#E8B886',
      tableHeaderBg: '#212D27',
      tableStripeBg: '#1D2722',
      hlKeyword: '#C5A2DE',
      hlString: '#9DD497',
      hlComment: '#677B6F',
      hlNumber: '#E5B278',
      hlFunction: '#84BECE',
      hlType: '#DFCB84',
      hlProperty: '#7FCBB6',
      hlTag: '#E38B8D',
      hlAttr: '#E1B782',
      hlOperator: '#8CBFA4'
    }
  }
];

/** 按 ID 快速索引内置主题元数据 */
export const BUILTIN_THEME_MAP: Record<BuiltinThemeId, ThemeDefinition> = {
  pure: BUILTIN_THEME_LIST[0],
  paper: BUILTIN_THEME_LIST[1],
  sepia: BUILTIN_THEME_LIST[2],
  mist: BUILTIN_THEME_LIST[3],
  ink: BUILTIN_THEME_LIST[4],
  nord: BUILTIN_THEME_LIST[5],
  forest: BUILTIN_THEME_LIST[6]
};

/**
 * 校验任意字符串是否为合法的内置主题 ID
 * @param candidate 待校验值
 * @returns 是否匹配 7 套内置主题之一
 */
export const isBuiltinThemeId = (candidate: string | null | undefined): candidate is BuiltinThemeId =>
  candidate === 'pure' ||
  candidate === 'paper' ||
  candidate === 'sepia' ||
  candidate === 'mist' ||
  candidate === 'ink' ||
  candidate === 'nord' ||
  candidate === 'forest';
