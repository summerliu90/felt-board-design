# 实体黑板报打印实现

## 分层与打印队列

画布在 `canvas.physical` 中记录实际宽高和每厘米的编辑单位。打印区通过 `printItems` 从可见顶层图层生成打印件。用唯一的 `D编号 · 底图 名称` 关联同编号文字。打印件只保存图层引用，不写回或拆分用户编组。手动合并仍可使用。

`sourceWarnings` 沿编组层级累计变换，按裁切后的源像素、实际缩放及画布单位计算有效 DPI。检查隐藏层时跳过整个隐藏子树。低于 150 DPI 的位图提示更换源文件。

## 两种排版

- 矩形排版使用 `physical.mjs`。按实际尺寸切片、比较多种装箱顺序，允许移动完整素材。保存或导出可编辑画板前检查越界与重叠。
- 轮廓套排使用 `contour.ts` 和 `nest.mjs`。读取带透明度的打印件，以 1 毫米网格统计每列可见区间，试排不同顺序和方向。网页使用 7 毫米网格间隔，已分片的素材不再旋转。矩形方案更省纸时退回矩形排版。
- 只有当前进程生成、通过轮廓计算并冻结的排版可在 PDF 中交叠透明外框。手动或外部载入的布局仍接受矩形安全检查。套排不写入原工程，重新打开工作区后需重新计算。

## 输出与内存

`legend.ts` 用打印件在队列中的序号生成 CUT 编号，按页面阅读顺序列出。预览清单置于纸张下方。PDF 索引附在校准页，必要时续页。底部留白不足时不在素材页绘制页脚。

`Renderer` 对软件画布使用 `dispose()`，异常路径也释放像素缓冲。复杂图层按不低于 300 DPI 和估算源密度的较大值渲染，单块最多 1536 × 1536 像素。每个裁切图层合成一个 RGB 图像及透明蒙版，减少接缝。单件 6400 万像素防护仍然保留。普通图片及时嵌入，支持的文字与形状保留矢量输出。

## 批量重建矩形版

在 `editor/web` 下运行。输入目录应包含从本地服务读取的 `full-result-final.json` 工程快照，源素材和字体需要在同一服务可读。默认使用活动画板，也可在最后传入画板 ID 或名称。建议在独立输出目录运行，脚本会覆盖同名生成文件。

```bash
pnpm exec esbuild rebuild-print-v008.ts --bundle --platform=node --packages=external --format=esm --outfile=node_modules/.cache/rebuild-print.mjs
node node_modules/.cache/rebuild-print.mjs "$INPUT_DIR" node_modules/canvaskit-wasm/bin/canvaskit.wasm
```

默认连接本机 7789 端口。可用 `design-manifest.json` 的 `printUnits` 指定打印件到图层名称或 ID 列表的映射。省略清单时沿用网页的自动识别。脚本比较 A3 横竖两种矩形布局，生成打印计划、导入命令、工程包和 PDF。轮廓套排请在网页中使用。
