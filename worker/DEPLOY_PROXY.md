# 数分智学伴 V2 · 答辩期临时限流代理部署指南

本代理用于答辩评审期间向任课教师/评委提供**零配置开箱即用**的真实模型体验，答辩结束后可将 `DEMO_ENABLED` 设为 `"false"` 一键关停。前端、Git 仓库和提交压缩包中**绝不存放任何 API Key**。

## 1. 部署到 Cloudflare Workers（约 3 分钟）

1. 在本机安装/登录 Wrangler（或直接在 Cloudflare Dashboard 网页端新建 Worker 并粘贴 `proxy-worker.js`）：
   ```bash
   npx wrangler login
   cd worker
   npx wrangler secret put DEEPSEEK_API_KEY
   # 按提示粘贴 DeepSeek API Key（不会写入任何本地文件）
   npx wrangler deploy
   ```
2. 部署成功后会得到类似 `https://shufen-zhixueban-proxy.<your-subdomain>.workers.dev` 的地址（强烈建议在 Cloudflare 绑定自定义子域，以获得更稳定的校园网直连体验）。
3. 验证健康检查接口：
   ```bash
   curl https://<你的Worker域名>/api/health
   # 期望返回：{"ok":true,"demoEnabled":true,"visionSupported":false,"model":"deepseek-chat","service":"shufen-zhixueban-v2-proxy"}
   ```

## 2. 可选：启用公共图片识别

在 Worker 配置中设置 `VISION_ENABLED = "true"`、`VISION_MODEL`（服务商实际视觉模型名）和 `UPSTREAM_URL`（完整的 OpenAI 兼容 `/chat/completions` 地址），以 `npx wrangler secret put VISION_API_KEY` 配置对应密钥。重新部署后，确认健康接口同时返回 `demoEnabled: true` 和 `visionSupported: true`，再用一张只含题目的图片验证回答。视觉请求上限为 12 MiB，纯文本代理请求上限为 64 KiB。

## 3. 将代理地址接入前端

打开 `index.html` 中 `<script>` 配置行，将 `window.SX_PROXY_URL` 设置为你的 Worker 域名（不包含末尾斜杠）：
```html
<script>window.SX_PROXY_URL = "https://你的Worker域名";</script>
```
此后，访客无需填写个人 API Key，即可通过演示代理对话。默认的 DeepSeek 文本配置支持文字，图片需要启用上面的视觉配置。

## 4. 答辩结束后一键关停

在 Cloudflare Worker 环境变量中将 `DEMO_ENABLED` 改为 `false`（或在命令行重新部署），前端会自动礼貌提示“答辩公共试用期已结束，请在右上角填写个人 API Key 继续使用”。
