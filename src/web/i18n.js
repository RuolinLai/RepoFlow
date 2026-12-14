// Interface and content language (DESIGN.md 2.5). Phase 3 needs only the
// switch and a few strings; phase 5 fills in the rest.

const STRINGS = {
  zh: {
    tagline: '像刷信息流一样发现好玩、好用的开源项目',
    loading: '加载中…',
    end: '已经到底啦',
    error: '加载失败，请刷新重试',
    downloadable: '可直接下载',
    dataFrom: '数据来自 GitHub',
    switchTo: 'EN',
  },
  en: {
    tagline: 'Discover fun and useful open-source projects, one scroll at a time',
    loading: 'Loading…',
    end: "You've reached the end",
    error: 'Could not load. Please refresh.',
    downloadable: 'Download ready',
    dataFrom: 'Data from GitHub',
    switchTo: '中文',
  },
};

const KEY = 'repoflow.lang';

/** 'zh' or 'en': saved choice, else the browser's language. */
export function contentLang() {
  const saved = localStorage.getItem(KEY);
  if (saved === 'zh' || saved === 'en') return saved;
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function setLang(lang) {
  localStorage.setItem(KEY, lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
}

export const t = key => STRINGS[contentLang()][key] ?? key;
