# DragonEnglish

一款基于第一性原理设计的多轮次、抗遗忘单词学习软件。

## 功能特性

- **多轮次学习**：生词优先、熟词殿后，按掌握程度自动重排，反复巩固
- **三档难度**：Basic / Medium / Advanced，中文释义的可见性逐级收紧
- **语音朗读**：点击即可听单词发音，支持自定义语音
- **统计面板**：热力图、直方图与巴别塔漏斗图，支持导出图片
- **护眼配色**：柔和的绿色主题，适合长时间阅读
- **标签页管理**：批量打开页面、标签持久化、按学习/复习状态用颜色区分
- **卡片模式**：单张大卡片纵向展示，支持手柄 / 键盘远屏操作
- **深色模式与音效**：一键切换深色主题，操作带有合成提示音
- **字体设置**：单词 / 释义 / 例句三档字号独立调节
- **观察面板**：记录标记、发音、复习等行为的时间分布

## 页面预览

| 首页（目录与标签页） | 使用手册 | 观察面板 |
| --- | --- | --- |
| ![首页](example_pictures/homepage.png) | ![使用手册](example_pictures/help.png) | ![观察面板](example_pictures/observability.png) |

## 安装

```bash
pip install -r requirements.txt
```

## 快速开始

### 1. 准备词库数据

创建 `vocabulary.json` 文件（参考 `vocabulary.json.example`）：

```json
[
    {
        "word_order": 1,
        "word": "example",
        "phonetic_us": "/ɪɡˈzæmpəl/",
        "paraphrase_en": "a thing characteristic of its kind",
        "paraphrase_zh": "例子；榜样",
        "examples": [
            {"en": "This is an example sentence.", "zh": "这是一个例句。"}
        ]
    }
]
```

### 2. 初始化数据库

```bash
python init_db.py
```

### 3. 启动应用

```bash
python app.py
```

访问 http://localhost:8080 即可开始学习。

## 词库数据与付费说明

**软件本身完全开源**，可自由使用、修改与分发。但随附的**完整词库数据**是付费内容：

- 仓库内置的 `vocabulary.json.example` 仅包含示例 **2000** 个单词，完整词库约 **20000** 个单词。
- 你完全可以**自行准备词库数据**：按 `vocabulary.json` 的格式整理后，运行 `python init_db.py import` 导入即可，**无需向我购买**。
- 若想直接获取整理好的完整词库：

| 项目 | 内容 |
|--------|--------|
| 价格 | **49 元人民币** |
| QQ 群 | **826057648** |
| 邮箱 | **alfred.long@qq.com** |

## API 接口

| 方法 | 接口 | 说明 |
|--------|----------|-------------|
| GET | `/v1/learn/info` | 获取单词总数与生词数 |
| GET | `/v1/learn/page` | 获取某一页的单词 |
| GET | `/v1/learn/page_status` | 获取已标记页数 |
| GET | `/v1/stats` | 获取用于图表的统计数据 |
| POST | `/v1/learn/mark` | 切换单词的生词状态 |
| POST | `/v1/learn/debug` | 切换单词的重点复习状态 |
| POST | `/v1/reorder` | 按掌握程度重排单词（开启新一轮） |
| GET | `/v1/rounds` | 获取各学习轮次的记录（用于巴别塔） |

## 使用说明

### 基本流程

1. **浏览目录**：点击页码打开对应的标签页
2. **学习单词**：点击标签开始学习
3. **标记生词**：点击星标按钮标记不熟悉的单词
4. **完成本轮**：悬停标签点 × 完成学习并关闭
5. **再来一轮**：打乱顺序开启新一轮（生词在前、熟词在后）

### 难度等级

| 等级 | 中文内容 | 眼睛按钮 |
|-------|-----------------|----------|
| Basic | 始终显示 | 无 |
| Medium | 默认隐藏，点击显示 | 有 |
| Advanced | 始终不显示 | 无 |

### 标签页颜色

- **黄色**：含生词的页面（需要学习）
- **绿色**：已掌握的页面（用于复习）

### 卡片模式（远屏学习）

点击控制栏的手柄图标进入卡片模式：

- **翻卡**：手柄 LB / RB，或键盘 ← / →
- **选择按钮**：左摇杆上 / 下 / 左 / 右，或键盘方向键，在四个动作按钮间移动焦点
- **确认**：手柄 A 键，或键盘 Enter
- 再次点击手柄图标退出；在目录页点击会提示「请先打开单词页」

## 技术栈

- 后端：Flask（Python）
- 前端：原生 JavaScript、CSS
- 数据库：SQLite + SQLAlchemy ORM

## 项目结构

```
DragonEnglish/
├── app.py              # Flask 应用
├── models.py           # 数据库模型
├── config.py           # 配置
├── init_db.py          # 数据库初始化
├── templates/
│   └── index.html      # 主页面
├── static/
│   ├── styles.css      # 样式
│   └── app.js          # 前端逻辑
└── instance/
    └── dragon_english.db
```

## 许可证

MIT

## 作者

Alfred

---

*"Veni, vidi, vici."* — Julius Caesar
