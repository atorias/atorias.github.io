import { defaultTheme } from '@vuepress/theme-default'
import { defineUserConfig } from 'vuepress/cli'
import { viteBundler } from '@vuepress/bundler-vite'

/**
 * 顶部导航：只放"领域"，每个领域落地页里再按主题分组。
 * 页面路径统一走 .html（VuePress 的默认路由形式）。
 */
const navbar = [
  { text: '首页', link: '/' },
  { text: '基础', link: '/foundation/', activeMatch: '^/foundation/' },
  { text: '服务器', link: '/server/', activeMatch: '^/server/' },
  { text: '数据库', link: '/database/', activeMatch: '^/database/' },
  { text: '开发', link: '/dev/', activeMatch: '^/dev/' },
  { text: '工具', link: '/tools/', activeMatch: '^/tools/' },
  { text: '健身', link: '/fitness/', activeMatch: '^/fitness/' },
]

/**
 * 侧边栏：进入某个领域后，左侧展示该领域全部文章，按主题分组。
 * 键为路径前缀，VuePress 会按最长前缀匹配。
 */
const sidebar = {
  '/foundation/': [
    {
      text: '基础知识',
      children: [
        { text: '概览', link: '/foundation/' },
        { text: 'Linux 系统', link: '/foundation/linux.html' },
        { text: '字符编码', link: '/foundation/character-set.html' },
        { text: '正则表达式', link: '/foundation/regex.html' },
        { text: 'USB 接口', link: '/foundation/usb.html' },
        { text: '开源许可证', link: '/foundation/license.html' },
      ],
    },
  ],

  '/server/': [
    {
      text: '服务器',
      children: [{ text: '概览', link: '/server/' }],
    },
    {
      text: 'Linux 服务',
      children: [
        { text: 'Nginx（APT 源）', link: '/server/linux/nginx-apt.html' },
        { text: 'Nginx（源码编译）', link: '/server/linux/nginx.html' },
        { text: 'systemd / systemctl', link: '/server/linux/systemctl.html' },
        { text: 'firewalld', link: '/server/linux/firewalld.html' },
        { text: 'Redis', link: '/server/linux/redis.html' },
        { text: '网络与 WiFi', link: '/server/linux/network.html' },
        { text: '服务器信息采集（sysinfo）', link: '/server/linux/sysinfo.html' },
      ],
    },
    {
      text: '部署',
      children: [
        { text: 'Vue + Go 同域名部署', link: '/server/deploy/vue-go.html' },
      ],
    },
    {
      text: '安全加固',
      children: [
        {
          text: 'SSH 加固与动态 IP 白名单',
          link: '/server/security/ssh-hardening.html',
        },
        { text: 'audit 审计日志', link: '/server/security/audit.html' },
      ],
    },
    {
      text: '编译安装',
      children: [
        { text: 'OpenSSH', link: '/server/compile/openssh.html' },
        { text: 'OpenSSL', link: '/server/compile/openssl.html' },
        { text: 'zlib', link: '/server/compile/zlib.html' },
      ],
    },
    {
      text: 'Windows',
      children: [
        { text: '系统优化与常用设置', link: '/server/windows/windows.html' },
        { text: 'nssm 注册服务', link: '/server/windows/nssm.html' },
      ],
    },
  ],

  '/database/': [
    {
      text: '数据库',
      children: [{ text: '概览', link: '/database/' }],
    },
    {
      text: 'MySQL',
      children: [
        { text: 'MySQL 8.4 on Ubuntu 24.04', link: '/database/mysql-8.4-ubuntu.html' },
        { text: 'MySQL 安装与配置（8.0 版）', link: '/database/mysql.html' },
      ],
    },
    {
      text: '人大金仓',
      children: [{ text: 'KingbaseES', link: '/database/kingbase.html' }],
    },
  ],

  '/dev/': [
    {
      text: '开发',
      children: [{ text: '概览', link: '/dev/' }],
    },
    {
      text: '前端',
      children: [
        { text: '移动端布局', link: '/dev/frontend/mobile-layout.html' },
        { text: 'package.json', link: '/dev/frontend/npm/package.html' },
        { text: '语义化版本与 semver', link: '/dev/frontend/npm/dependency.html' },
      ],
    },
    {
      text: '语言',
      children: [
        { text: 'PHP / Laravel', link: '/dev/languages/php.html' },
        { text: 'Go', link: '/dev/languages/go.html' },
        { text: '汇编', link: '/dev/languages/assembly.html' },
      ],
    },
  ],

  '/tools/': [
    {
      text: '常用工具',
      children: [
        { text: '概览', link: '/tools/' },
        { text: 'Docker', link: '/tools/docker.html' },
        { text: 'Git', link: '/tools/git.html' },
        { text: 'Markdown', link: '/tools/markdown.html' },
        { text: 'hashcat', link: '/tools/hashcat.html' },
      ],
    },
  ],

  '/fitness/': [
    {
      text: '健身',
      children: [
        { text: '概览', link: '/fitness/' },
        { text: '每周运动计划', link: '/fitness/plan.html' },
      ],
    },
  ],
}

export default defineUserConfig({
  lang: 'zh-CN',

  title: "Demilich' docs",
  description: '日常开发与运维笔记：Linux、Nginx、数据库、前端与常用工具',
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
