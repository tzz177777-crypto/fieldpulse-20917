# FieldPulse · 从值班室宽表到现场巡检卡片

任务 #20917 · B5 跨端适配 · FastAPI + React · 中等 · 子项 #11904

向受测者发放 TASK.md 与 initial_workspace/，由运行环境预置 offline/ 离线依赖，通过 FIELDPULSE_OFFLINE 指定其路径。评测方保留 reference_solution/、verifier/ 与 evidence/，在独立副本中运行验收。

## 本次交付复核

沿用 Antigravity 的巡检界面规范。初始工程、参考工程与锁定依赖均已核对。保留原始基线报告，同时附上本次使用独立数据库重跑的[四态日志](evidence/recheck/selftest-log.txt)与[参考结果](evidence/recheck/report.json)。初始版 11/26、裁切版 17/26，两种参考布局均为 26/26。四态验收以失败项目及退出码核对。8 行列表的紧凑响应为 1,736 字节，全量为 5,310 字节。本次两种布局首次可操作时间的中位数分别为 101.2 / 96.5 ms，仅反映本机模拟视口和负载。

完成下文的离线安装后，可另行执行 python verifier/run_path.py --evidence runs/path。脚本通过 API 新增一条随机标题工单，以同一 ID 对照桌面、详情接口、CSV 和 JSON。随后在 844×390 视口逐一触碰按钮中心，记录尺寸、是否遮挡及写入后回读值。见[事件及数据](evidence/path/path.json)、[桌面](evidence/path/desktop.png)与[横屏](evidence/path/touch.png)。触屏由 Chromium 模拟。容器路径未实跑。

## 工程索引

一道两轮全栈适配题。初始工程能在 1440×900 桌面完成巡检协作，在手机端会出现宽表溢出和触屏不可见的行操作。参考工程提供两种可切换的方案。验收器用真实 HTTP、Chromium 触屏事件和实际下载文件判定结果。

| 内容 | 入口 |
| --- | --- |
| 给开发者的完整任务、接口和交互约定 | [TASK.md](TASK.md) |
| 初始源码和桌面回归测试 | [initial_workspace](initial_workspace/) |
| 参考源码和增量补丁 | [reference_solution](reference_solution/) · [solution.patch](reference_solution/solution.patch) |
| 验收器和四态自检 | [verifier](verifier/) |
| 离线 Python wheel 和 npm 压缩包 | [offline](offline/) |
| 参考报告和实测证据 | [报告](evidence/report.json) · [四态日志](evidence/selftest-log.txt) · [截图](evidence/screenshots/) |
| 权属、AI 用途及第三方许可 | [PROVENANCE_AND_LICENSE.md](PROVENANCE_AND_LICENSE.md) |

## 本地复现

在解压出的 `fieldpulse-fastapi-react-responsive` 根目录运行以下命令。建议 Windows 使用较短的解压路径。离线缓存面向 Windows x64 和 Linux x64 glibc，需自备 CPython 3.12（含 pip、venv、SQLite）、Node.js 22，以及验收用的本机 Chrome、Edge 或 Playwright Chromium。后台服务和浏览器访问均为本地回环地址。无需 npm 联网安装。

### 1. 核对原始文件

```sh
python verifier/check_package.py --hashes --evidence
```

只有标准库也可执行。支持 GNU 工具的环境还可运行 `sha256sum -c SHA256SUMS.txt`。清单覆盖交付时除自身外的文件。重跑会更新截图、随机测试数据及时间，建议用下文的 `--evidence` 另存新结果。只检查结构、种子和锁文件时运行 `python verifier/check_package.py`。

### 2. 启动并手动体验

```sh
python initial_workspace/scripts/run_stack.py
```

访问 [工作台](http://127.0.0.1:4173/) 与 [健康检查](http://127.0.0.1:8000/api/health)。用 Ctrl+C 停止后运行 `python reference_solution/scripts/run_stack.py`。在 POSIX Shell 中也可运行 `./reference_solution/scripts/start_all.sh`。如需指定 Python 解释器，给 Shell 脚本设置 `PYTHON` 环境变量。

- 默认端口为 8000 和 4173，可用 `--api-port 8100 --web-port 4273` 调整。启动器自动按锁文件从同级 `offline/` 恢复依赖、执行 Vite 生产构建并启动两个监听端口。缺失的 Python 包写在对应工程的 `.local/python`，前端依赖和产物写在 `frontend/node_modules` 与 `frontend/dist`。每次启动重新构建源码。
- SQLite 初次启动从 `backend/seed.json` 导入 90 条数据，以后复用 `.local/orders.db`。可用 `FIELDPULSE_DB` 指向新的数据库路径。草稿保存在浏览器当前源的本地存储中，切换演示工程时建议使用新的隐私窗口。
- 桌面试用时选择两条记录，更新状态、指派或归档。点标题查看详情，填写备注，再调整窗口宽度。手机端可点筛选、选条件、应用，或通过详情继续编辑。
- [方案 A](http://127.0.0.1:4173/) 使用 CSS Grid 和媒体查询决定显示的组件。ResizeObserver 读取 CSS 定义的数据策略，供请求层选择投影。 [方案 B](http://127.0.0.1:4173/?layout=adaptive) 用 `matchMedia` 和 `useSyncExternalStore` 切换挂载的视图树，抽屉经 React Portal 挂到文档主体。两者共用业务控件、API 和顶层草稿状态。`frontend/src/responsive.jsx` 中可直接比较两个分支。
- 紧凑列表仅查询九个字段，选中详情再按 ID 加载。游标是当前筛选及排序结果的整数偏移量，适用于本题的轻量分页。并发新增或归档会改变偏移位置。跨断点重新从第一页加载列表，保留筛选、当前工单和逐单草稿。选中项暂时不在当前页时，移动列表提供返回该工单的入口。

### 3. 在独立虚拟环境中验收

```sh
python -m venv .venv
```

Windows PowerShell 可直接指定虚拟环境解释器，无需激活脚本。

```powershell
.\.venv\Scripts\python.exe -m pip install --no-index --find-links offline/wheels -r verifier/requirements.lock
.\.venv\Scripts\python.exe verifier/run_verifier.py --evidence runs/solution
.\.venv\Scripts\python.exe verifier/selftest_matrix.py --evidence runs/matrix
```

Linux 可使用 Shell 包装脚本。

```sh
. .venv/bin/activate
python -m pip install --no-index --find-links offline/wheels -r verifier/requirements.lock
./verifier/run_verifier.sh --evidence runs/solution
./verifier/selftest_matrix.sh --evidence runs/matrix
```

如需指定本机 Chromium，在运行前把 `CHROME_PATH` 设为浏览器可执行文件的绝对路径。验收器按顺序尝试 Chrome、Edge、Playwright Chromium，本包不重新分发浏览器。无需手动启动应用。每次运行复制待测工程，使用临时 SQLite 文件和动态端口，等待两个服务均返回 HTTP 200，完成后停止进程。只应在合适的隔离环境中启动可信待测工程。

以下示例使用已安装验收依赖的 Python 解释器。第一个命令应返回 1，后两个应返回 0。

```sh
python verifier/run_verifier.py --workspace initial_workspace --evidence runs/baseline
python verifier/run_verifier.py --workspace reference_solution --layout css --evidence runs/css
python verifier/run_verifier.py --workspace reference_solution --layout adaptive --evidence runs/adaptive
```

若在初始工程副本上作答，把 `--workspace` 指向该工程根目录。保留 `scripts/run_stack.py` 和端口选项。直接启动其他位置的工程时可通过 `FIELDPULSE_OFFLINE` 指定包内 `offline` 的绝对路径。还可在任一工程目录中执行 `python -m pytest tests -q`，单独检查原有分页、搜索、批量事务和备注持久化。

### 4. 复核补丁

在一份干净初始工程副本中运行。示例假设副本 `candidate` 与 `reference_solution` 同级。Windows 的 Git 若启用 `core.autocrlf`，默认应用补丁时会把改动的文本转成 CRLF。下面只对当前命令关闭转换，使结果与包内 LF 源文件逐字节一致。

```sh
cd candidate
git -c core.autocrlf=false apply --check ../reference_solution/solution.patch
git -c core.autocrlf=false apply ../reference_solution/solution.patch
cd ..
python verifier/run_verifier.py --workspace candidate --evidence runs/patched
```

[补丁校验](evidence/patch-check.txt)记录了字节级比对。[再次冷启动](evidence/repeat-start/report.json)使用仅由离线包还原的虚拟环境和应用补丁后的工作区。[默认端口启动](evidence/offline-launch.json)记录了空环境自动安装应用依赖时的 HTTP 状态。

## 四态结果与检查方法

| 状态 | 本机实测 | 关键证据 |
| --- | --- | --- |
| [初始工程](evidence/matrix/initial/report.json) | FAIL · 11/26 | 桌面回归通过。固定 390 px 视口的文档宽度为 1260 px，操作仅悬停时显示。 |
| [裁切补丁](evidence/matrix/clipped/report.json) | FAIL · 17/26 | 消除页面横向滚动后，长标题仍超出边界，分区被隐藏，桌面批量状态控件缺失。 |
| [参考 A](evidence/report.json) | PASS · 26/26 | CSS 响应式布局和原生模态面板。 |
| [备选 B](evidence/matrix/alternative-B/report.json) | PASS · 26/26 | 媒体查询订阅、按需挂载视图和 Portal 抽屉。 |

- `blackbox.py` 包含 3 项 API 契约测试，另将 `browser.cjs` 的 23 组真实浏览器断言作为独立 pytest 用例记录。4 项视口检查、4 项动态数据几何检查、1 项首屏性能检查、1 项平板详情检查、4 项手机触控与分页检查、1 项动态缩放检查、7 项桌面回归和 1 项离线草稿检查合计 23 项。
- 每次运行通过 POST 新增两条带随机编号和长标题的记录。定位可见数据行后检查实际文字、每行文字的矩形、视口边界、可见性和 `elementsFromPoint` 顶层命中。控件可纵向滚动到可见位置，不能横向平移后过关。手机端用原生触摸事件操作。浏览器自动缩小宽页面时额外创建固定 CSS 视口，记录真实溢出。
- 轻量接口比较相同筛选和相同行数的 JSON 字节量。手机首屏从导航开始计时，到第一条可见工单的详情按钮中心可以命中的动画帧为止，取三个新页面的中位数。本地性能数据会受主机负载影响。
- 对照补丁只在临时副本中注入。自检要求前两种状态在指定项目失败、初始工程通过全部桌面回归、两种解法均全过。浏览器无法启动、服务不可用和用例数量不符均不能作为有效负例。

## 可选容器启动

自备 Docker 24+、Compose v2.17+ 和 BuildKit，使用 Linux/amd64 容器。离线使用前需在本地镜像库中准备 `python:3.12-slim-bookworm` 和 `node:22-bookworm-slim`。两个工程分别使用自己的 Compose 文件，通过额外构建上下文引用共享的 `../offline`。机器上只需启动其中一个。

```sh
cd reference_solution
docker compose up -d --build --wait
docker compose down
```

容器将 SQLite 存在命名卷。验收器在宿主机独立运行，不会修改手工启动的数据库。本包实测环境为 Windows x64、Python 3.12.14、Node 22.17.0、Playwright 1.62.1 和 Chromium 159。本机未安装 Docker，容器路径未实跑。
