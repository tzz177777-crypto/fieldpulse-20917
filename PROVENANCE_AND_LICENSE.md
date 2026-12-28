# 来源、授权与第三方许可

## 原创范围

FieldPulse 的两轮任务文案、FastAPI 业务源码、React 界面及内联图标、样式、数据库结构、种子生成器、90 条合成工单、启动脚本、补丁、验收用例和四态对照均为本项目 100% 原创内容，使用 AI 编程助手完成开发和实测。截图和报告由随包工程在本机浏览器中运行生成。项目使用委托提供的功能需求和界面设计规范，未复制其他应用源码或界面素材。

`backend/make_seed.py` 用虚构站名、班组成员、设备类型和固定起始时间组合出十个站点的记录。两套工程使用同一份 `backend/seed.json`。动态探针只在验收时写入临时库，包含随机十六进制标识。人物、时间和工单均为模拟信息，没有采集客户数据、真实巡检台账、账号凭据、外链图片、外部字体或受限闭源素材。

`offline/` 下的第三方软件包、工具自身的版权声明和依赖锁文件中的上游元数据归相应权利人所有。Python、Node.js、操作系统字体、浏览器及可选容器基础镜像由运行环境提供。应用和测试无需访问模型 API、私有仓库或外部数据源。

## 原创内容授权

在提交者有权授予的范围内，收到本包的个人和组织均可在全球范围内永久、非独占、免许可费地使用原创源码、任务、合成数据及生成的测试材料，包括用于 **AI 模型训练、微调、评测、验证、修改、改写、加工、复制、合并、发布、分发、再许可和商业使用**。可自行重新设计交互或替换实现。再分发本包原创部分时保留以下版权及许可声明。第三方依赖遵循各自许可。

### MIT License

Copyright (c) 2026 FieldPulse contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## 离线依赖清单

此表按发行包标注。锁文件给出确切版本及 npm 完整性值，未修改的 `.whl` 和 `.tgz` 保留上游随附的许可证、NOTICE 和第三方声明。

| 发行包 | 许可 |
| --- | --- |
| React 18.3.1、React DOM 18.3.1、scheduler、loose-envify、js-tokens | MIT |
| Vite 5.4.11、Rollup 及其平台包、esbuild 及其平台包、PostCSS、nanoid、@types/estree | MIT |
| source-map-js | BSD-3-Clause |
| picocolors | ISC |
| FastAPI 0.115.6、Pydantic 2.10.3、pydantic-core、annotated-types、anyio、h11 | MIT |
| Uvicorn 0.34.0、Starlette、click、colorama、idna | BSD-3-Clause |
| HTTPX 0.28.1、httpcore | BSD-3-Clause |
| pytest 8.3.4、pluggy、iniconfig | MIT |
| packaging | Apache-2.0 或 BSD-2-Clause |
| typing_extensions | PSF-2.0 |
| certifi | MPL-2.0 |
| Playwright 1.62.1、playwright-core 1.62.1 | Apache-2.0 |
| Python 标准库、内置 SQLite 引擎 | PSF 许可、SQLite 公有领域 |

Python 包许可文件可在 wheel 的 `.dist-info/` 或其 `licenses/` 目录内查阅。npm 包通常附 `LICENSE` 或 `LICENSE.md`，esbuild 平台二进制对应主包 `esbuild-0.21.5.tgz` 的 MIT 声明。Playwright 包随附其第三方声明。certifi 的源码和证书数据可在所附 wheel 中读取。依赖原始发行渠道为 PyPI 和 npm 公共注册表。

## 本次补充材料

任务 #20917 的题面调整、复验脚本、事件记录和截图沿用上文原创内容授权。界面沿用 Antigravity 的项目设计规范，Codex 辅助实现与自动化复测。测试数据为本地合成工单，验证时使用临时数据库。自动化复验记录不代表人工资质认证。
