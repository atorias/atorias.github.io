# 文档仓库写作约定

这个仓库只放个人技术笔记，构建后发布到公开站点。**所有内容都会被公开索引**，所以写入前必须脱敏。

## 必须用占位符

| 类型 | 写法 | 禁止出现 |
| --- | --- | --- |
| 服务器地址 | `<服务器IP>`、`<公网IP>` | 真实公网 / 内网 IP |
| 域名 | `aaa.xxx.com`、`example.com` | 真实业务域名 |
| 用户名 / 路径 | `<你>`、`C:\Users\<你>\...` | 真实 Windows 用户名、网盘路径 |
| 口令 | `<你的密码>`、`__ROOT_PASSWORD__` | 任何明文口令 |
| 密钥 / 凭据 | `<你的密钥>.pem` | 私钥内容、AK/SK、token、API Key |
| 实例标识 | `lhins-xxxxxx` | 真实实例 ID、账号 ID |
| 内网地址 | `10.0.0.10`、`192.168.1.10` | 真实内网拓扑 |

示例里的弱口令（例如本地容器演示的 `root/root`）必须紧跟一句「仅本地演示，勿用于生产」。

## 提交前自检

```bash
# 1) IP 地址（排除回环、通配、文档示例段）
git grep -nE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs \
  | grep -vE '127\.0\.0\.1|0\.0\.0\.0|192\.168\.0\.|10\.0\.0\.|10\.0\.2\.|255\.255'

# 2) 私钥 / 云凭据特征
git grep -nE 'BEGIN [A-Z ]*PRIVATE KEY|AKID|sk-[A-Za-z0-9]{16,}|ghp_|xox[baprs]-' -- docs

# 3) 明文口令
git grep -nE "IDENTIFIED BY '[^<]|PASSWORD=[^<]|passwd=[^<]" -- docs
```

有命中就改成占位符再提交。

## 发布与历史

- **发布链路**：`push` 到 `main` → GitHub Actions（`.github/workflows/deploy-docs.yml`）→ 构建 → `actions/deploy-pages` 直接发布，**不再使用 `gh-pages` 分支**。
- 本地 `commit` 不会发布，**只有 `git push` 才会**；也可以在 Actions 页手动 `Run workflow`。
- 站点地址：https://atorias.github.io/

排障：如果首页 404 但仓库内容正常，多半是 Pages 的发布源被改回了「分支」模式：

```bash
# 返回 200 说明 Pages 正在发布仓库根目录（源选错了）
curl -o /dev/null -s -w "%{http_code}\n" https://atorias.github.io/package.json
```

正确状态是：仓库 **Settings → Pages → Source = GitHub Actions**，上面这条 curl 返回 404。

重置历史时不要再删分支来“清干净”：直接 `git checkout --orphan` 重建根提交后 `git push --force` 即可；分支名和 Pages 配置都不会动。

## 其他

- **构建产物**：`docs/.vuepress/dist`、`docs/.vuepress/.temp` 已被 `.gitignore` 忽略，不要提交。
- **不要入库**：`~/.ssh` 下的私钥、`.env`、数据库 dump、包含真实连接串的导出文件。
- **历史**：本仓库曾因明文口令重置过一次历史；不要指望「删掉最新提交」能抹掉旧内容，写之前就想清楚。
