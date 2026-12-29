import { defaultTheme } from '@vuepress/theme-default'
import { defineUserConfig } from 'vuepress/cli'
import { viteBundler } from '@vuepress/bundler-vite'
import { navbar, sidebar } from './menu.js'

/**
 * 导航与侧边栏在 ./menu.js（由 `pnpm run dev` 启动的后台「菜单」页管理）。
 * 这里只放站点级配置。
 */
export default defineUserConfig({
  lang: 'zh-CN',

  title: "Demilich' docs",
  description: '全栈开发笔记：Linux、基础、语言、数据库、运维部署与常用工具',
  base: '/',

  theme: defaultTheme({
    navbar,
    sidebar,
    sidebarDepth: 2,

    lastUpdatedText: '最后更新',
    contributorsText: '贡献者',

    // 没有配置 docsRepo，编辑器链接一律不显示
    editLink: false,

    toggleSidebar: '切换侧边栏',
    backToHome: '返回首页',
    notFound: ['这里什么都没有', '页面不存在，试试上面的导航'],
  }),

  bundler: viteBundler(),
})
