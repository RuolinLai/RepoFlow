// Interface and content language.

const STRINGS = {
  zh: {
    loading: '加载中…',
    end: '已经到底啦',
    error: '加载失败，请刷新重试',
    downloadable: '可直接下载',
    // how hard to start (src/extract/difficulty.js): the card's tag, the home filter menu
    levelShort_download: '下载即用',
    levelShort_read: '直接阅读',
    levelShort_command: '命令行',
    levelShort_code: '开发者',
    levelAll: '全部',
    levelFilter: '上手难度',
    filter: '筛选',
    filterChannel: '频道',
    dataFrom: '数据来自 GitHub',
    switchTo: 'EN',
    // account, likes and saves
    signIn: '登录',
    signOut: '退出',
    signInFailed: '登录失败，请重试',
    actionFailed: '操作失败，请重试',
    loginWhy: '登录后可以点赞、收藏项目，在“我”里随时找到。',
    explore: '发现',
    me: '我',
    forYou: '推荐',
    emptyChannel: '这个频道暂时还没有项目',
    tabSaves: '收藏',
    tabLikes: '赞过',
    tabHistory: '历史记录',
    // first visit and the profile's interests
    welcomeTitle: '你对什么感兴趣？',
    welcomeText: '选几个频道，"推荐"会先给你看这些。之后你点赞、收藏和打开的项目会让推荐越来越准。',
    welcomeDone: '开始刷',
    welcomeSkip: '跳过',
    interestsTitle: '我的兴趣',
    interestsWhy: '根据你收藏、点赞和打开过的项目，以及你选的频道算出来，"推荐"按它给你挑项目。',
    interestsChannels: '频道',
    interestsTopics: '常看的话题',
    interestsPick: '想多看的频道',
    interestsEmpty: '还看不出你的兴趣。在下面选几个频道，或者去点赞、收藏、打开一些项目。',
    seenCount: '最近 30 天看过 {n} 个项目',
    // the detail page's similar repos
    similar: '相似项目',
    historyEmpty: '还没有浏览记录。打开过的项目会出现在这里；登录后会同步到你的账号。',
    meSignedOut: '登录后可以查看你收藏和赞过的项目。',
    likesEmpty: '还没有赞过的项目。在项目页点“点赞”，它就会出现在这里。',
    // search
    search: '搜索',
    searchPlaceholder: '搜索 GitHub 上的项目',
    searchTitle: '“{q}”的搜索结果',
    searching: '正在搜索…',
    searchHint: '输入项目名或者想找的东西，比如“截图工具”“markdown editor”。',
    searchNone: '没有找到相关项目，换个词试试？英文关键词通常结果更多。',
    searchLimit: 'GitHub 限制每分钟最多搜索 10 次，请稍等一分钟再试。',
    searchLimitMore: 'GitHub 限制每分钟最多搜索 10 次，一分钟后会自动接着加载。',
    like: '点赞',
    liked: '已点赞',
    save: '收藏',
    savedOne: '已收藏',
    savedEmpty: '还没有收藏。在项目页点“收藏”，它就会出现在这里。',
    // detail page
    back: '← 返回',
    openGithub: '在 GitHub 上打开',
    download: '下载',
    contents: '章节',
    updated: '{time}更新',
    preview: '界面预览',
    morePictures: '+{n}',
    downloadFor: '下载 {p} 版',
    intro: '简介',
    features: '主要功能',
    install: '安装',
    devDocs: '开发者文档 · {n} 节',
    factLevel: '上手难度',
    factPlatform: '支持平台',
    factLanguage: '编程语言',
    level_download: '下载即用',
    level_command: '命令行安装',
    level_code: '面向开发者',
    level_read: '直接阅读',
    anyComputer: 'Windows / macOS / Linux',
    notFound: '这个项目还不在 RepoFlow 里。',
    readmeError: 'README 加载失败，可以到 GitHub 上查看。',
    noReadme: '这个项目没有 README。',
    code: '代码',
    lines: '{n} 行',
    copy: '复制',
    copied: '已复制',
    close: '关闭',
    prev: '上一张',
    next: '下一张',
    // translation
    showOriginal: '查看原文',
    showTranslation: '查看译文',
    translating: '正在翻译… {done}/{total}',
    byCache: '译文',
    byChrome: '已用 Chrome 内置翻译',
    byMyMemory: '已用 MyMemory 翻译',
    chromeOffer: '这篇 README 是{lang}。用 Chrome 内置翻译翻成中文？第一次需要下载语言包。',
    chromeButton: '翻译',
    downloadingPack: '正在下载语言包… {p}%',
    partial: '只翻译了前面一部分，后面是原文。可以在页面上点右键，选“翻译成中文”。',
    noTranslator: '这篇 README 是{lang}。这个浏览器不能自动翻译，可以在页面上点右键，选“翻译成中文”。',
    translateFailed: '翻译失败，下面是原文。可以在页面上点右键，选“翻译成中文”。',
    platforms: { windows: 'Windows', mac: 'macOS', android: 'Android', linux: 'Linux', apple: 'iPhone / Mac', browser: '浏览器扩展' },
  },
  en: {
    loading: 'Loading…',
    end: "You've reached the end",
    error: 'Could not load. Please refresh.',
    downloadable: 'Download ready',
    levelShort_download: 'Download',
    levelShort_read: 'Read online',
    levelShort_command: 'Terminal',
    levelShort_code: 'For developers',
    levelAll: 'All',
    levelFilter: 'Getting started',
    filter: 'Filter',
    filterChannel: 'Channel',
    dataFrom: 'Data from GitHub',
    switchTo: '中文',
    // account, likes and saves
    signIn: 'Sign in',
    signOut: 'Sign out',
    signInFailed: 'Sign-in failed. Please try again.',
    actionFailed: 'That didn’t work. Please try again.',
    loginWhy: 'Sign in to like and save projects and find them again under “Me”.',
    explore: 'Explore',
    me: 'Me',
    forYou: 'For you',
    emptyChannel: 'Nothing in this channel yet',
    tabSaves: 'Saved',
    tabLikes: 'Liked',
    tabHistory: 'History',
    // first visit and the profile's interests
    welcomeTitle: 'What are you into?',
    welcomeText: 'Pick a few channels and For you starts with them. What you like, save and open makes it better from there.',
    welcomeDone: 'Show me',
    welcomeSkip: 'Skip',
    interestsTitle: 'Your interests',
    interestsWhy: 'Worked out from what you saved, liked and opened, and the channels you picked. For you chooses projects by it.',
    interestsChannels: 'Channels',
    interestsTopics: 'Topics you look at',
    interestsPick: 'Channels you want more of',
    interestsEmpty: 'Nothing to go on yet. Pick some channels below, or like, save and open a few projects.',
    seenCount: '{n} projects seen in the last 30 days',
    // the detail page's similar repos
    similar: 'Similar projects',
    historyEmpty: 'No history yet. Projects you open show up here; signed in, they follow your account.',
    meSignedOut: 'Sign in to see the projects you saved and liked.',
    likesEmpty: 'No likes yet. Press “Like” on a project and it shows up here.',
    // search
    search: 'Search',
    searchPlaceholder: 'Search projects on GitHub',
    searchTitle: 'Results for “{q}”',
    searching: 'Searching…',
    searchHint: 'Type a project name or what you are looking for, such as “screenshot tool”.',
    searchNone: 'Nothing found. Try other words?',
    searchLimit: 'GitHub allows 10 searches a minute. Please wait a minute and try again.',
    searchLimitMore: 'GitHub allows 10 searches a minute. More results will load in a minute.',
    like: 'Like',
    liked: 'Liked',
    save: 'Save',
    savedOne: 'Saved',
    savedEmpty: 'Nothing saved yet. Press “Save” on a project and it shows up here.',
    // detail page
    back: '← Back',
    openGithub: 'Open on GitHub',
    download: 'Download',
    contents: 'Sections',
    updated: 'Updated {time}',
    preview: 'Screenshots',
    morePictures: '+{n}',
    downloadFor: 'Download for {p}',
    intro: 'Overview',
    features: 'Features',
    install: 'Installation',
    devDocs: 'Developer docs · {n}',
    factLevel: 'Getting started',
    factPlatform: 'Platforms',
    factLanguage: 'Language',
    level_download: 'Download and run',
    level_command: 'Install from the command line',
    level_code: 'For developers',
    level_read: 'No install, read it online',
    anyComputer: 'Windows / macOS / Linux',
    notFound: "This project isn't in RepoFlow yet.",
    readmeError: "Couldn't load the README. You can read it on GitHub.",
    noReadme: 'This project has no README.',
    code: 'Code',
    lines: '{n} lines',
    copy: 'Copy',
    copied: 'Copied',
    close: 'Close',
    prev: 'Previous',
    next: 'Next',
    // translation
    showOriginal: 'Show original',
    showTranslation: 'Show translation',
    translating: 'Translating… {done}/{total}',
    byCache: 'Translated',
    byChrome: "Translated by Chrome's built-in translator",
    byMyMemory: 'Translated by MyMemory',
    chromeOffer: "This README is in {lang}. Translate it to English with Chrome's built-in translator? The first time, Chrome downloads a language pack.",
    chromeButton: 'Translate',
    downloadingPack: 'Downloading the language pack… {p}%',
    partial: "Only the first part was translated; the rest is the original. Your browser's own translation (right-click → Translate) can do the rest.",
    noTranslator: "This README is in {lang}. This browser can't translate it here; try its own translation (right-click → Translate).",
    translateFailed: "Translation failed, so this is the original. Try your browser's own translation (right-click → Translate).",
    platforms: { windows: 'Windows', mac: 'macOS', android: 'Android', linux: 'Linux', apple: 'iPhone / Mac', browser: 'Browser extension' },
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

/** Interface text; {name} in the string is filled from vars. */
export const t = (key, vars) => {
  const s = STRINGS[contentLang()][key] ?? key;
  return vars && typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m) : s;
};

/** "3 days ago" / "3 天前" */
export function relativeTime(date, now = Date.now(), lang = contentLang()) {
  const ms = new Date(date).getTime() - now;
  const fmt = new Intl.RelativeTimeFormat(lang === 'zh' ? 'zh-CN' : 'en', { numeric: 'auto' });
  const steps = [['year', 365 * 864e5], ['month', 30 * 864e5], ['week', 7 * 864e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4]];
  for (const [unit, size] of steps) if (Math.abs(ms) >= size) return fmt.format(Math.round(ms / size), unit);
  return fmt.format(0, 'minute');
}
