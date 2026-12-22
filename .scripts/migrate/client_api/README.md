# 旧客户端 API 链接迁移

在 docs_all 根目录执行，使用 Python 3.10+、Node.js、Git 和 curl。默认使用相邻的 spreading-site-template-new 仓库，需要已安装 TypeScript 依赖。可通过 `--framework` 指定其他框架目录。运行前确认工作区 MDX 与基准提交一致。将每轮输出放在新目录，保留第一轮清单供复核。

```sh
tools=.scripts/migrate/client_api
run=$(mktemp -d)
python3 "$tools/migrate.py" --out "$run/plan"
python3 "$tools/verify.py" "$run/plan/mapping.csv" "$run/live.json"
python3 "$tools/migrate.py" --out "$run/applied" --live "$run/live.json" --apply
python3 "$tools/migrate.py" --out "$run/after" --live "$run/live.json"
python3 "$tools/check.py" "$run/applied" "$run/after" "$run/live.json" --base HEAD
```

1. 脚本从中英文配置和侧边栏定位页面，递归追踪 MDX 导入。调用框架的 API 解析器提取标题与 ParamField 锚点。独立 API 页从功能列表提取。旧 Effects 链接按原版本匹配，不自动升级到 v3。
2. 按 SDK、语言、平台、所属类和 API 名查找目标。共享文件没有独立路由时按旧域名选择语言。静态分析覆盖导入文件的所有分支，不判断浏览器实际执行了哪一支。
3. 检查 mapping.csv。exact 包含归一化和已知别名，label 使用显示文本辅助消歧，page 为类型页，external 为独立站点。variants.csv 只记录其他格式。review.csv 包含未解决项。DocsView 和 WhiteBoardView 仍使用原版 API 文档，保留原链接，标记为 preserved 并单列在 preserved.csv，不计入待迁移数量。
4. verify.py 对目标页面去重并请求，验证 HTTP 200 和 HTML id 或具名锚点。缓存会复用已成功获取的页面，重新验线上版本时使用新缓存。只有 --apply 会修改 MDX。未通过线上检查的完整链接保留原文。白板 Web 的拼接错误单独映射到 Express Web 功能列表使用的类限定锚点 loginroom-zegoexpressengine。
5. 复跑确认没有新增修改。check.py 从 Git 基准重放替换并逐字节对比，写入 verified.csv。anchor_count 为空表示没有片段，大于 1 表示页面有重复锚点，浏览器通常定位第一个。验证不保证重载签名和业务语义完全一致。

未挂载页面和普通文章不处理。legacy-sdk 表示无对应 SDK 索引，no-route 表示当前语言及平台未找到可用路由，missing 表示缺少可确认的目标，label-conflict 表示显示文本和链接冲突。为避免误导，不用产品首页代替已下线的方法。

英文桌面端 Effects 旧链接标记为 ignored，单列在 ignored.csv。中文小程序的链接按来源产品选择实时音视频或实时语音的 API 页面。updatePlayerState 和 updatePlayerNetStatus 优先使用功能列表中的 ZegoExpressEngine 类限定锚点。
