# 数分智学伴 V2（工科数学分析教学评一体化智能体 × MIT 18.01 全书融合）

北京邮电大学《工科数学分析》数智实践大作业 · 选题 **C1 分析学智能体（教学评一体化平台）**

- **作者 / 负责人**：宋琪
- **在线主站**：https://umtairitsusama.github.io/shufen-zhixueban-agent/
- **伴生学案站**：https://umtairitsusama.github.io/mit-18-01-chinese-study-guide/
- **源码仓库**：https://github.com/UmTairitsuSama/shufen-zhixueban-agent

---

## V2 核心升级亮点

1. **视觉与教材双站统一**：切换为与《MIT 18.01 中文自学学案》同源的书卷精装学术风（支持日间米纸 / 夜间护眼一键切换），首屏内置可交互的**拉格朗日中值定理切线滑块卡片**。
2. **MIT 18.01 全书（第 0–36 章）零幻觉融合**：
   - 通过 `scripts/extract_guide_index.py` 解析全部 37 章 Markdown 与真实站点 HTML，生成白名单索引 `js/study-guide-index.js`（37 章、336 道分层练习、75 张原生几何 SVG 图，锚点 100% 校验）。
   - 对话中禁止大模型自由编造页码或 URL，仅允许输出合法 `[REF:chX]` 标记，由前端确定性渲染为**学案依据卡 + 站内伴读抽屉 + 全屏原文直达**。
   - 课程范围护栏升级为三级：一级核心重点区（第 0–13 章 + 第 32 章深度核验）、二级学案拓展区（第 14–36 章单变量积分与级数）、三级真超纲区（多元微积分/实变复变礼貌拒答）。
3. **判分可信度与自检重构（P0 止血修复）**：
   - 彻底废弃旧版整段文本抓数 `numericValues().some(...)` 逻辑，改为**独立「最终答案栏」与「解题过程区」分离**，杜绝“平均斜率 6，试过 3，最终 c=6”被误判正确。
   - 内置 `auditRubricConsistency()` 前端自检：校验批改评分表各步骤得分之和是否等于总分、是否与正文结论自相矛盾（呼应 K03 纠错），不一致时自动高亮警示并支持一键重批。
4. **流式体验与迁移闭环**：
   - 接入 SSE 流式输出（`ReadableStream` + 停止生成）与局部 MathJax 节流排版；
   - 错题本严格区分**「已回读」**（打开学案）与**「已复核」**（独立通过迁移检验题才点亮）；
   - 新增 LaTeX 快捷符号栏、多模态纯文本通道诚实降级与公共机一键清除本地 Key。
5. **答辩期临时限流代理**：
   - 提供 `worker/proxy-worker.js`（Cloudflare Worker，详见 `worker/DEPLOY_PROXY.md`），默认使用 `deepseek-chat`，可由管理员配置视觉模型。代理使用 CORS 白名单、单 IP 限流与 `DEMO_ENABLED` 开关，密钥通过 Worker Secret 配置。

## 聊天附件与线上部署

- 使用 DeepSeek 官方 Key 时，在「API 设置」填写个人 Key 并选择 `deepseek-flash`。也可填写支持浏览器跨域访问的 OpenAI 兼容视觉接口。若使用自定义模型名，可勾选「此模型支持图片输入」。文字通道和离线通道会提示先连接视觉模型。
- 聊天区支持选取、拖入和粘贴图片，也支持提取 PDF 前 8 页的文字。接通视觉模型后，PDF 中无文本的页面会作为图片发送。图片保留在当前页面会话中，刷新后可重新上传。
- GitHub Pages 使用 `main` 分支根目录。实时文字或图片回答依赖模型服务。若要访客免填 Key，请部署 Worker 并按代理指南接入。

---

## 目录结构（零构建，直接托管 GitHub Pages）

```text
├── index.html                  # 主页面骨架
├── assets/
│   ├── theme.css               # 书卷风日/夜双主题样式与工作台布局
│   └── figs/                   # 75 张 MIT 18.01 原生教学 SVG 矢量插图
├── js/
│   ├── study-guide-index.js    # 脚本提取的 37 章白名单索引
│   ├── study_guide_index.json  # 同源结构化 JSON 数据
│   ├── prompts.js              # V2 系统提示词、六模式提示词与三级范围护栏
│   ├── question-bank.js        # 真实双源题库（深度核验母题 + 全书 336 题）
│   ├── grader.js               # 分离式判分引擎 + Rubric 评分表一致性自检
│   ├── api.js                  # 三轨双通道 SSE 流式客户端 + 离线示例兜底
│   └── app.js                  # 主状态管理、伴读抽屉、交互卡片与错题迁移
├── worker/
│   ├── proxy-worker.js         # Cloudflare Worker 答辩期临时限流代理
│   ├── wrangler.toml           # Worker 配置模板
│   └── DEPLOY_PROXY.md         # 3 分钟部署与关停指南
└── scripts/
    └── extract_guide_index.py  # MIT 18.01 索引自动提取与锚点校验脚本
```

---

## 版权与署名声明

- 融合学案中文作者署名：`UmTairstsuSama（Songqi）`；
- 源课程依据：MIT OpenCourseWare 18.01 Single Variable Calculus（David Jerison, Fall 2006），遵循 **CC BY-NC-SA 4.0** 协议；学案中的中文讲解与自编解答均为原创整理，非 MIT 官方答案。
