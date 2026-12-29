/**
 * 站点的导航（navbar）与侧边栏（sidebar）配置。
 * 由 `pnpm run dev` 后台「菜单」页生成；也可以手工编辑。
 */
export const navbar = [
  {
    "text": "首页",
    "link": "/"
  },
  {
    "text": "Linux",
    "link": "/linux/",
    "activeMatch": "^/linux/"
  },
  {
    "text": "基础",
    "link": "/foundation/",
    "activeMatch": "^/foundation/"
  },
  {
    "text": "开发",
    "link": "/dev/",
    "activeMatch": "^/dev/"
  },
  {
    "text": "运维",
    "link": "/ops/",
    "activeMatch": "^/ops/"
  },
  {
    "text": "工具",
    "link": "/tools/",
    "activeMatch": "^/tools/"
  },
  {
    "text": "生活",
    "link": "/fitness/",
    "activeMatch": "^/fitness/"
  }
]

export const sidebar = {
  "/linux/": [
    {
      "text": "入门",
      "children": [
        {
          "text": "概览",
          "link": "/linux/"
        },
        {
          "text": "常用命令速查",
          "link": "/linux/commands.html"
        },
        {
          "text": "目录结构（FHS）",
          "link": "/linux/filesystem.html"
        },
        {
          "text": "Shell 与命令行基础",
          "link": "/linux/shell.html"
        },
        {
          "text": "Linux 权限系统",
          "link": "/linux/permissions.html"
        },
        {
          "text": "软件包管理（apt / yum）",
          "link": "/linux/package-management.html"
        },
        {
          "text": "编译、动态库与依赖",
          "link": "/linux/compile.html"
        }
      ]
    },
    {
      "text": "日常操作",
      "children": [
        {
          "text": "查找与文本处理",
          "link": "/linux/find-text.html"
        },
        {
          "text": "压缩与归档",
          "link": "/linux/compress.html"
        },
        {
          "text": "时间与时区",
          "link": "/linux/time.html"
        },
        {
          "text": "定时任务（cron）",
          "link": "/linux/cron.html"
        },
        {
          "text": "Vim 速查",
          "link": "/linux/vim.html"
        }
      ]
    },
    {
      "text": "系统与网络",
      "children": [
        {
          "text": "进程与端口",
          "link": "/linux/process-ports.html"
        },
        {
          "text": "systemd 与系统启动",
          "link": "/linux/systemd.html"
        },
        {
          "text": "磁盘、分区与文件系统",
          "link": "/linux/filesystems.html"
        },
        {
          "text": "磁盘与文件清理",
          "link": "/linux/disk-cleanup.html"
        },
        {
          "text": "网络基础与排查",
          "link": "/linux/network.html"
        },
        {
          "text": "SSH 与远程操作",
          "link": "/linux/ssh.html"
        },
        {
          "text": "日志与性能排错",
          "link": "/linux/logs-debug.html"
        }
      ]
    }
  ],
  "/foundation/": [
    {
      "text": "基础知识",
      "children": [
        {
          "text": "概览",
          "link": "/foundation/"
        },
        {
          "text": "字符编码",
          "link": "/foundation/character-set.html"
        },
        {
          "text": "正则表达式",
          "link": "/foundation/regex.html"
        },
        {
          "text": "USB 接口",
          "link": "/foundation/usb.html"
        },
        {
          "text": "开源许可证",
          "link": "/foundation/license.html"
        }
      ]
    }
  ],
  "/ops/": [
    {
      "text": "运维",
      "children": [
        {
          "text": "概览",
          "link": "/ops/"
        }
      ]
    },
    {
      "text": "Linux 服务",
      "children": [
        {
          "text": "Nginx（APT 源）",
          "link": "/ops/linux/nginx-apt.html"
        },
        {
          "text": "Nginx（源码编译）",
          "link": "/ops/linux/nginx.html"
        },
        {
          "text": "systemd / systemctl",
          "link": "/ops/linux/systemctl.html"
        },
        {
          "text": "firewalld",
          "link": "/ops/linux/firewalld.html"
        },
        {
          "text": "Redis",
          "link": "/ops/linux/redis.html"
        },
        {
          "text": "网络与 WiFi",
          "link": "/ops/linux/network.html"
        },
        {
          "text": "服务器信息采集（sysinfo）",
          "link": "/ops/linux/sysinfo.html"
        }
      ]
    },
    {
      "text": "部署",
      "children": [
        {
          "text": "Vue + Go 同域名部署",
          "link": "/ops/deploy/vue-go.html"
        }
      ]
    },
    {
      "text": "安全加固",
      "children": [
        {
          "text": "SSH 加固与动态 IP 白名单",
          "link": "/ops/security/ssh-hardening.html"
        },
        {
          "text": "audit 审计日志",
          "link": "/ops/security/audit.html"
        }
      ]
    },
    {
      "text": "编译安装",
      "children": [
        {
          "text": "OpenSSH",
          "link": "/ops/compile/openssh.html"
        },
        {
          "text": "OpenSSL",
          "link": "/ops/compile/openssl.html"
        },
        {
          "text": "zlib",
          "link": "/ops/compile/zlib.html"
        }
      ]
    },
    {
      "text": "Windows",
      "children": [
        {
          "text": "系统优化与常用设置",
          "link": "/ops/windows/windows.html"
        },
        {
          "text": "nssm 注册服务",
          "link": "/ops/windows/nssm.html"
        }
      ]
    }
  ],
  "/dev/": [
    {
      "text": "开发",
      "children": [
        {
          "text": "概览",
          "link": "/dev/"
        }
      ]
    },
    {
      "text": "语言",
      "children": [
        {
          "text": "Go",
          "link": "/dev/languages/go.html"
        },
        {
          "text": "汇编",
          "link": "/dev/languages/assembly.html"
        }
      ]
    },
    {
      "text": "数据库",
      "children": [
        {
          "text": "数据库概览",
          "link": "/dev/database/"
        },
        {
          "text": "MySQL 8.4 on Ubuntu 24.04",
          "link": "/dev/database/mysql-8.4-ubuntu.html"
        },
        {
          "text": "MySQL 安装与配置（8.0 版）",
          "link": "/dev/database/mysql.html"
        },
        {
          "text": "KingbaseES（人大金仓）",
          "link": "/dev/database/kingbase.html"
        }
      ]
    }
  ],
  "/tools/": [
    {
      "text": "常用工具",
      "children": [
        {
          "text": "概览",
          "link": "/tools/"
        },
        {
          "text": "Docker",
          "link": "/tools/docker.html"
        },
        {
          "text": "Git",
          "link": "/tools/git.html"
        },
        {
          "text": "Markdown",
          "link": "/tools/markdown.html"
        },
        {
          "text": "hashcat",
          "link": "/tools/hashcat.html"
        }
      ]
    }
  ],
  "/fitness/": [
    {
      "text": "健身",
      "children": [
        {
          "text": "概览",
          "link": "/fitness/"
        },
        {
          "text": "每周运动计划",
          "link": "/fitness/plan.html"
        }
      ]
    }
  ]
}
