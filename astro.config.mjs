import react from '@astrojs/react'
import starlight from '@astrojs/starlight'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

// https://astro.build/config
export default defineConfig({
  site: 'https://docs.danmaku.weeblify.app',

  integrations: [
    react(),
    starlight({
      title: {
        en: 'Danmaku Anywhere',
        'zh-CN': '弹幕任何地方',
      },
      customCss: ['./src/tailwind.css'],
      favicon: '/favicon.png',
      logo: {
        light: './src/assets/logo-circle.png',
        dark: './src/assets/logo-circle.png',
      },
      lastUpdated: false,
      editLink: {
        baseUrl:
          'https://github.com/Danmaku-Anywhere/docs/edit/master/',
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/Danmaku-Anywhere/danmaku-anywhere',
        },
      ],
      sidebar: [
        {
          label: '开始使用',
          translations: { en: 'Getting Started' },
          items: [
            { label: '下载', translations: { en: 'Downloads' }, link: '/downloads' },
            { label: '快速上手', translations: { en: 'Getting Started' }, link: '/getting-started' },
            { label: '常见问题', translations: { en: 'FAQ' }, link: '/faq' },
          ],
        },
        {
          label: '使用指南',
          translations: { en: 'User Guide' },
          items: [
            { label: '搜索与下载弹幕', translations: { en: 'Search and Download' }, link: '/docs/search' },
            { label: '弹幕库', translations: { en: 'Library' }, link: '/docs/library' },
            { label: '播放与时间轴', translations: { en: 'Playback and Timeline' }, link: '/docs/player' },
            { label: '弹幕设置', translations: { en: 'Danmaku Settings' }, link: '/docs/styles' },
            { label: '设置与备份', translations: { en: 'Settings and Backup' }, link: '/docs/settings' },
          ],
        },
        {
          label: '自动化',
          translations: { en: 'Automation' },
          items: [
            { label: '装填配置', translations: { en: 'Mount Profile' }, link: '/docs/mount-profile' },
            { label: '自动化', translations: { en: 'Automatic Matching' }, link: '/docs/integration-policy' },
            { label: 'XPath 规则', translations: { en: 'XPath Rules' }, link: '/docs/xpath-rules' },
            { label: 'AI源', translations: { en: 'AI Providers' }, link: '/docs/ai-sources' },
          ],
        },
        {
          label: '弹幕源',
          translations: { en: 'Danmaku Sources' },
          items: [
            { label: '弹幕源', translations: { en: 'Danmaku Source' }, link: '/docs/danmaku' },
            { label: '自定义弹幕源', translations: { en: 'Custom Danmaku Source' }, link: '/docs/danmaku-manifest' },
          ],
        },
        {
          label: '进阶与开发',
          translations: { en: 'Advanced and Development' },
          items: [
            { label: '自定义 CSS', translations: { en: 'Custom CSS' }, link: '/docs/custom-css' },
            { label: '参与开发', translations: { en: 'Project Structure' }, link: '/development/structure' },
            { label: '技术细节', translations: { en: 'Implementation Details' }, link: '/development/limitations' },
          ],
        },
        { label: '更新日志', translations: { en: 'Change Log' }, link: '/change-log' },
      ],
      defaultLocale: 'root',
      locales: {
        en: {
          label: 'English',
          lang: 'en',
        },
        root: {
          label: '简体中文',
          lang: 'zh-CN',
        },
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
})
