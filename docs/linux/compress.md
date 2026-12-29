# 压缩与归档

`tar` 本身只是**打包**（把多个文件塞进一个 `.tar`），加 `-z` 才同时用 gzip 压缩；`gzip` 只能压单个文件（原文件会被替换成 `.gz`）；`zip` 跨平台更常见。

## tar 常用参数

| 参数 | 作用 |
| --- | --- |
| `-c` | 创建新归档（create） |
| `-v` | 显示过程 |
| `-f` | 指定归档文件名（后面跟文件名） |
| `-x` | 解压 |
| `-z` | 用 gzip 压缩 / 解压 |
| `-r` | 追加到已有 tar 包 |
| `-C` | 解压到指定目录 |

## 常用命令

```bash
# 打包
tar -cvf archive.tar file1 file2 directory
tar -zcvf archive.tar.gz file1 file2 directory
gzip file.txt

# 追加文件到 tar 包
tar -rvf archive.tar newfile

# 解压
tar -xvf 1.tar
tar -zxvf 1.tar.gz
gzip -d file.txt.gz
tar -zxvf 1.tar.gz -C /tmp

# zip / unzip
zip -r archive.zip directory/
unzip archive.zip -d /tmp
```

- 记忆：`c` 创建、`x` 解压、`t` 查看内容；`-f` 后面紧跟包名，习惯写成 `-zcvf`；
- `-C <目录>` 是“解压到哪儿”，目录要先存在；
- 顺便：`.tar.xz` 用 `-J`，`.tar.zst` 用 `--zstd`（GNU tar ≥ 1.31，需要装 zstd）；不记得时 `tar -tf 包` 先看内容。
