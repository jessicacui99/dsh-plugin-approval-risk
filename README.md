# dsh-plugin-approval-risk

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4c6ef5)](https://github.com/deepseek-ai/deepseek-harness)

[English](README.en.md) | **中文**

DSH 让你批准一个权限弹窗时，这个插件回答「它到底要干什么」——一句结论 + 2–4 条具体后果，由你当前会话正在用的模型写出来。

- **大白话解释**：把待审批的调用、参数和审批理由交给会话当前的 `provider` / `model`，写清它会碰哪些文件、最坏会怎样、能不能撤销。
- **一眼看出风险**：`高 / 中 / 低` 徽标，外加这次调用实际申请的沙箱范围（`danger-full-access`、`workspace-write`、`read-only`）。
- **不会空白等待**：模型回答前先显示本地规则初判；模型超时、报错或没配模型时，就停在本地规则，不会只剩一条命令。
- **多行命令也读得懂**：循环、管道、heredoc 会被当成一段脚本理解，这是关键词规则做不到的。
- **自己不带任何凭证**：插件只传路由名，密钥留在你自己的 DSH 安装里。

思维过程中显示
<img width="2580" height="1660" alt="image" src="https://github.com/user-attachments/assets/0daea0d0-42c1-4cc6-bc32-3c7c67fc8aed" />

弹窗中显示
<img width="2276" height="830" alt="c19eb52ac9cefdb127faaa8bdb0ec7f4" src="https://github.com/user-attachments/assets/7bcbab0f-c9d2-4c15-9157-8af310c4cfbd" />


## 1. 安装

```sh
dsh plugin --profile desktop add github:jessicacui99/dsh-plugin-approval-risk
```

把 `desktop` 换成你的 profile 名（Web 部署通常是 `web`）。也可以从本地目录安装：**设置 → 插件 → 添加插件**，选中仓库目录。

装完**刷新一次页面**（客户端半边在页面启动时加载），不需要重启应用。

升级等于「先移除再安装」——包从仓库安装，没有可原地更新的注册表版本：

```sh
dsh plugin --profile desktop remove dsh-plugin-approval-risk
dsh plugin --profile desktop add github:jessicacui99/dsh-plugin-approval-risk
```

卸载只移除 bundle；插件不保留任何设置、文件或密钥。

## 2. 使用

不用记任何命令，去做一件需要授权的事就行。任何申请更宽沙箱的工具调用、或使用 `ask` 审批策略的会话，都会自动带上说明。

想马上看到效果：让 DSH「在当前工作区之外写一个文件」，让它申请 `danger-full-access`。卡片里会出现：

- 即将执行的命令本身；
- 风险徽标 + 一句结论；
- 2–4 条具体后果；
- 这次调用申请的权限范围；
- 一行署名，写明是哪个模型写的（`— <模型 id>`）。

按会话开关、额外命令都不需要。模型不可用时，页脚会说明，要点改用内置规则。

## 3. 工作原理

| 接缝 | 行为 |
|---|---|
| 客户端槽 `conversation.approval.detail` | 接管审批卡片的详情区，渲染命令 + 说明 |
| 宿主命令 `/approval-explain` | 卡片对每次待审批调用发起的内部命令，参数是 tool-call id 与界面语言 |
| 会话日志（`tool/call`、`approval/asked`） | 宿主按 id 取那次调用与审批理由，参数不需要从页面传 |
| `session.requestHeader()` → `ctx.llm.stream()` | 在会话自己的模型路由上发一次小请求（`temperature: 0`、`maxTokens: 600`） |
| 仅记录日志的 `command/run` / `command/done` | 说明文字存放位置，不进入模型上下文 |
| `ctx.locale` | 中英文字典；请求会要求模型用当前界面语言作答 |

一行数据流：审批卡 → `/approval-explain` → 查会话日志 → 一次模型调用 → 解析后渲染。

## 4. 配置

当前没有配置项，装上即用。以下数值编译在代码里：

| 名称 | 值 | 作用 |
|---|---|---|
| 请求超时 | 45 秒 | 模型太慢就放弃，卡片退回本地规则 |
| `maxTokens` | 600 | 限制解释长度，也就限制了单次成本 |
| 参数上限 | 4 000 字符 | `content`、`old_string` 这类大字段在离开本机前先截断 |
| 渲染要点 | 最多 4 条 | 模型输出更长时只保留前四条 |
| 每张卡片请求数 | 1 次 | 按 tool-call id 缓存，重挂载不会重复请求 |

## 5. 验证与限制

**怎么判断装好了**：下一次审批卡片里出现徽标和要点，页脚写着模型名。如果页脚显示「模型解释暂时不可用」，说明宿主命令没应答——先确认该 profile 配了模型，再刷新页面。

| 限制 | 说明 |
|---|---|
| 只覆盖审批卡片 | 普通助手回复和其他界面不受影响 |
| 模型可能判断错 | 说明是辅助信息，不是保证 |
| 菜单里多一条命令 | `/approval-explain` 会出现在 `/` 菜单，它是卡片的内部通道 |
| 有成本 | 每次审批弹窗消耗一次小请求，计在你自己的服务商账上 |
| 会离开本机 | 工具名、参数（已截断）、审批理由、会话工作目录 |

## 6. 许可证

MIT，见 [LICENSE](LICENSE)。
