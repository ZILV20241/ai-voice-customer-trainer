# AI 顾客语音对练系统

面向售后工程师、客服和坐席团队的浏览器语音对练系统。员工扮演工程师，
AI 扮演不同性格和诉求的顾客，通过真实语音完成外呼训练；通话结束后自动
生成评分、对话证据和补训建议。

仓库内置的是智能清洁设备售后示例场景，可继续替换成自己的行业、产品流程、
话术规范和评分规则。

## 每日 60 练

训练大厅提供新手教学、专项特训、实战闯关和随机挑战。顾客会轮换说话方式和音色。每次有效练习增加一次当日进度，通关数按场景去重。点击「场景库」筛选小红书图文或视频。通话中说「方便发一下已有的视频吗？」或点「索取图文或视频」，再从顾客卡片打开原帖。涉及带电、漏水或发热时请勿要求复现。

查看 [升级、验收与回退说明](UPGRADE.md)。首次部署请在 .env 中替换 INITIAL_PASSWORD 占位值。已有数据库不会重新初始化。请勿把真实员工账号、客户信息、带分享凭据的链接或服务密钥提交到公开仓库。

## 功能

- 浏览器内持续语音通话，不接运营商号码
- AI 顾客由 DeepSeek 驱动，支持人物设定、隐藏事实和追问
- 阿里云 `qwen3-asr-flash` 中文语音识别，适合低延迟电话场景
- 阿里云 `qwen3-tts-flash` 合成自然中文男女声
- 本地 CPU Whisper 作为可选备用识别方案
- 68 个售后场景（含 60 个图文和视频案例）与六维百分制评分
- 管理员、班组长工作台、训练记录和补训名单
- 全中文响应式界面，使用 Radix Themes 与 Pipecat Voice UI Kit
- Docker 单镜像包含前端与后端，SQLite 保存训练数据

## 技术架构

```text
浏览器麦克风
    ↓ WebRTC
Pipecat 实时语音管线
    ├─ 静音检测 VAD
    ├─ Qwen3-ASR 语音识别
    ├─ DeepSeek 顾客角色模型
    ├─ Qwen3-TTS 语音合成
    └─ 评分与训练记录
            ↓
         SQLite
```

## 快速启动

要求：Linux 或安装 Docker Compose 的环境，建议至少 2 vCPU、4 GiB 内存。

```bash
cp .env.example .env
# 编辑 .env，填写 DEEPSEEK_API_KEY 和 DASHSCOPE_API_KEY
docker compose -f compose.yaml build
docker compose -f compose.yaml up -d
```

服务启动后：

- 网页与 API：`http://服务器地址:3020`
- 语音识别服务：`http://127.0.0.1:8000`
- 就绪检查：`http://服务器地址:3020/api/ready`

浏览器麦克风要求安全上下文。正式使用请通过 HTTPS 域名访问，可在服务器上
使用 Nginx、Caddy 或其他反向代理把 443 转发到 `127.0.0.1:3020`。
仓库中的 `Caddyfile` 是可选的 Caddy 配置示例。

## 配置

复制 `.env.example` 为 `.env`。真实 `.env` 已被 Git 忽略。

| 变量 | 说明 |
| --- | --- |
| `PUBLIC_HOST` | 对外 HTTPS 域名 |
| `DEEPSEEK_API_KEY` | DeepSeek 顾客大脑与评分模型密钥 |
| `DASHSCOPE_API_KEY` | 阿里云百炼语音识别与合成密钥 |
| `INITIAL_PASSWORD` | 首次部署的初始密码，生产环境必须修改 |
| `EMPLOYEE_ROSTER` | `账号=姓名` 列表，使用英文逗号分隔 |
| `STT_PROVIDER` | `cloud` 或留空以使用本地 Whisper |
| `STT_MODEL` | 默认 `qwen3-asr-flash` |
| `TTS_MODEL` | 默认 `qwen3-tts-flash` |

初始化账号示例：

```dotenv
INITIAL_PASSWORD=ReplaceWithAStrongPassword
EMPLOYEE_ROSTER=zhangsan=张三,lisi=李四,wangwu=王五
```

系统会创建一个 `admin` 管理员和上述员工账号，并强制首次登录改密。公开
仓库只包含 `demo` 演示账号；真实员工名单必须保存在部署环境，不要提交。

## 示例岗位与场景

原有 8 题围绕扫地机器人售后，包括地板蜡水印、瓷砖水膜、厨房油污、装修粉尘、
清洁剂残留、拖布烘干、清洗槽异味和大理石腐蚀咨询。场景、提示词、评分维度
均可在 `backend/app/scenarios.py`、`backend/app/prompts.py` 和
`backend/app/evaluator.py` 中修改。

## 数据与安全

- `.env`、密钥、员工名单、数据库、录音、证书和截图默认不会进入 Git
- 对话与评分保存在命名卷 `trainer_data` 的 SQLite 文件中
- 调用外部模型服务会产生相应费用，并应遵守服务商的数据处理条款
- 公网上线前应配置 HTTPS、强密码、备份、访问日志和最小化权限
- 如果密钥曾在聊天记录、日志或截图中出现，应立即撤销并重新创建

## 开发

后端主要使用 Python 3.12、FastAPI、Pipecat 和 SQLite。前端使用 React 19、
TypeScript、Vite、Radix Themes 与 Pipecat Voice UI Kit。

```bash
cd frontend
npm install --legacy-peer-deps
npm run build
```

完整运行仍建议使用 Docker，以便前端构建产物、Python 依赖和音频库保持一致。

## 开源组件

本项目复用并集成了 Pipecat、`@pipecat-ai/voice-ui-kit`、Radix Themes、
React、Vite、FastAPI 和 faster-whisper 等开源项目。各组件的版权与许可证
归原项目所有，详见 `THIRD_PARTY_NOTICES.md`。

## 许可证

本仓库原创代码采用 MIT License，详见 `LICENSE`。
