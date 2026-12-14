import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectLang } from '../../src/extract/language.js';

// Real-looking README sentences, one per language.
const SAMPLES = {
  en: 'A fast, open-source note app that keeps your notes on your own computer and syncs them with the cloud.',
  es: 'Una aplicación de notas rápida y de código abierto que guarda tus notas en tu propio ordenador.',
  fr: "Une application de notes rapide et open source qui garde vos notes sur votre ordinateur, avec la synchronisation.",
  de: 'Eine schnelle Notiz-App, die deine Notizen auf dem eigenen Rechner speichert und mit der Cloud synchronisiert.',
  pt: 'Um aplicativo de notas rápido e de código aberto que guarda as suas notas no seu próprio computador.',
  it: 'Una app per le note veloce e open source che salva le tue note sul tuo computer e le sincronizza con il cloud.',
  vi: 'Một ứng dụng ghi chú nhanh, mã nguồn mở, lưu ghi chú trên máy tính của bạn.',
  tr: 'Notlarınızı kendi bilgisayarınızda saklayan hızlı ve açık kaynaklı bir not uygulaması.',
  pl: 'Szybka aplikacja do notatek o otwartym kodzie, która przechowuje notatki na Twoim komputerze.',
  ru: 'Быстрое приложение для заметок с открытым исходным кодом, которое хранит заметки на вашем компьютере.',
  uk: 'Швидкий застосунок для нотаток з відкритим кодом, який зберігає нотатки на вашому комп’ютері.',
  fa: 'یک برنامه یادداشت سریع و متن‌باز که یادداشت‌های شما را روی کامپیوتر خودتان نگه می‌دارد.',
  ar: 'تطبيق ملاحظات سريع ومفتوح المصدر يحفظ ملاحظاتك على حاسوبك الخاص.',
  ko: '메모를 내 컴퓨터에 저장하는 빠른 오픈 소스 메모 앱입니다.',
  th: 'แอปจดบันทึกที่รวดเร็วและเป็นโอเพนซอร์ส เก็บบันทึกไว้ในคอมพิวเตอร์ของคุณเอง',
  he: 'אפליקציית פתקים מהירה בקוד פתוח ששומרת את הפתקים במחשב שלך.',
  el: 'Μια γρήγορη εφαρμογή σημειώσεων ανοιχτού κώδικα που κρατά τις σημειώσεις στον υπολογιστή σας.',
  hi: 'एक तेज़, ओपन-सोर्स नोट ऐप जो आपके नोट्स को आपके अपने कंप्यूटर पर रखता है।',
  zh: '一个快速、开源的笔记应用，把笔记保存在你自己的电脑上。',
  ja: '自分のパソコンにメモを保存する、高速でオープンソースのメモアプリです。',
};

for (const [lang, text] of Object.entries(SAMPLES)) {
  test(`detects ${lang}`, () => assert.equal(detectLang(text), lang));
}

test('English full of names and code words stays English', () => {
  assert.equal(detectLang('Fast de-duplication for Postgres, with a CLI and a REST API. Works on Linux and macOS.'), 'en');
  assert.equal(detectLang('El Capitan support: run the installer and open the app.'), 'en');
  assert.equal(detectLang('npm i la-croix'), 'en');
});

test('Chinese full of English names stays Chinese', () => {
  assert.equal(detectLang('NemesIIS-CVE-2026-142748.py 是 CVE-2026-142748（NemesIIS） 的可用 Exploit，针对 Microsoft IIS + ASP.NET Framework 的未认证远程代码执行漏洞。 单文件、纯标准库、Python 3.6+。'), 'zh');
  // ...but an English sentence with one Chinese name is English.
  assert.equal(detectLang('A desktop client for 小红书 that saves posts, images and comments to your own computer.'), 'en');
});

test('nothing to detect', () => {
  assert.equal(detectLang('🚀 ✨ 123'), 'other');
  assert.equal(detectLang(''), 'other');
});
