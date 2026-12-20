# RNA 与 AI 研究图谱 · RNA & AI Research Atlas

**[在线打开交互图谱](https://xwangrs.github.io/rna-ai-research-atlas/)**　·　**[Explore in English](https://xwangrs.github.io/rna-ai-research-atlas/?lang=en#main)**　·　[五页双语 PDF · Bilingual PDF](./output/pdf/RNA与AI研究图谱-中英双语.pdf)　·　[下载离线版 · Download offline HTML](https://github.com/xwangrs/rna-ai-research-atlas/raw/refs/heads/main/%E6%89%93%E5%BC%80%E5%9B%BE%E8%B0%B1.html)

给定 RNA 序列和细胞环境，能否预测它的功能，以及改变序列或环境的后果？

Given an RNA sequence and its cellular context, can we predict its function and what happens when the sequence or environment changes?

[![研究全图 · Overview of the RNA and AI research atlas](./研究全图.png)](https://xwangrs.github.io/rna-ai-research-atlas/#main)

## 阅读路线 · Reading the atlas

**研究主线**　[研究全图](https://xwangrs.github.io/rna-ai-research-atlas/#main) → [Lennart 的初步发现](https://xwangrs.github.io/rna-ai-research-atlas/#lennart) → [验证方案 · 反应性预测](https://xwangrs.github.io/rna-ai-research-atlas/#probe)  
**Research path**　[Overview](https://xwangrs.github.io/rna-ai-research-atlas/?lang=en#main) → [Lennart’s early findings](https://xwangrs.github.io/rna-ai-research-atlas/?lang=en#lennart) → [Reactivity test plan](https://xwangrs.github.io/rna-ai-research-atlas/?lang=en#probe)

[2026 前沿文献 · 2026 studies](https://xwangrs.github.io/rna-ai-research-atlas/#recent)　·　[独立案例 · 铁蛋白 · Ferritin case study](https://xwangrs.github.io/rna-ai-research-atlas/#iron)

顶部箭头标出阅读顺序。分隔线后的「2026 前沿文献」和「独立案例 · 铁蛋白」可以单独阅读。全图顶部可直接点击两种测量结果，蓝色的「化学探针读数」通向验证方案，紫色的「蛋白质产量」通向铁蛋白案例。

The arrows mark the reading order. The 2026 studies and the ferritin case stand apart from this path. On the overview, select **Probe readings** to see the proposed test or **Protein output** to explore the independent case.

| 图谱与高清图片 · Views and full-resolution images | 中文 | English |
| --- | --- | --- |
| [研究全图 · Overview](./研究全图.png) | 从研究目标读到三个核心问题。沿「改变后会怎样？」进入「扰动与泛化」，金色的「序列背景依赖」是 Lennart 的切入点。 | Follow **What if we change it?** to **Perturbations and generalization**. The gold **Sequence context** node marks Lennart’s starting point. |
| [Lennart 的初步发现 · Lennart’s early findings](./Lennart的研究.png) | 按 01 至 05 看阶段性观察。打开 04 和 05，查看参照片段和不同窗口组合。每一步旁边都列有独立文献。 | Read the preliminary observations in order. Open 04 and 05 to see the shared reference and different window sets. Each step has a related study. |
| [验证方案 · 反应性预测 · Reactivity test plan](./反应性预测.png) | 要检验的是模型能否预测同一个位点在两个片段中的化学探针读数差。这是下一步方案，Lennart 已报告的结果在前一页。 | The proposed test asks whether the model can predict a change in the chemical probe reading at a single site across fragments. The preceding page covers the results reported so far. |
| [2026 前沿文献 · 2026 studies](./2026年进展.png) | 配对、结构、功能和设计验证各占一列。每列从三项研究引出一个 Lennart 可以追问的问题。 | The four columns cover pairing, structure, function and design validation. Each connects three studies to an open question for Lennart. |
| [独立案例 · 铁蛋白 · Ferritin case study](./铁蛋白案例.png) | 两项独立研究说明铁供应和天然变异如何影响铁蛋白合成。它们没有验证 Lennart 的预测。最下方的模型问题仍待检验。 | Two studies illustrate how iron supply and a natural variant affect ferritin production. They did not test Lennart’s predictions. The final model question remains open. |

较窄的窗口会显示短标题或精简摘要。点击节点可查看完整的双语说明。PDF 顶部的导航可跳到其他页面，左上角图标可回到总图，部分节点可打开论文。

Smaller windows use shorter titles or summaries. Select a card for the full explanation in both languages. Use the navigation at the top of each PDF page to switch views. The logo returns to the overview and selected cards link to the original papers.

## 文献与证据 · Papers and evidence

文献索引截至 2026 年 12 月 20 日，共 43 篇。23 篇标为 2026 年，含 18 篇期刊论文和 5 篇预印本。索引可同时搜索中文、英文、论文原题和模型名。「预印本」包括全部年份，「Lennart 专题」列出专题直接引用的 13 篇工作。

The index covers 43 publications through 20 December 2026. The 23 entries dated 2026 include 18 journal articles and 5 preprints. Search in Chinese or English, including original titles and model names. **Preprints** covers all years. **Lennart’s work** lists the 13 papers cited directly in that view.

Lennart 的数字来自阶段性交流，尚未独立复算。排序正确率和响应相关系数衡量不同的问题，两套窗口组合也不能当作独立重复。未报告的数值以「缺项」或破折号标出。重新配对机制和下游功能影响仍待验证。公开分享前请核对未发表内容的共享范围。

Lennart’s figures come from preliminary reports and have not been independently verified. Ranking accuracy and correlation between responses address different questions. The window sets are not independent replications. A dash marks an unreported value. Alternative pairing and downstream functional effects remain open questions. Check permission before sharing unpublished results publicly.

## 离线阅读 · Offline access

下载并双击 `打开图谱.html` 即可在浏览器中阅读。默认中英对照，可切换到中文或英文。正文、图表和文献索引均可离线使用，论文外链需要联网。

Download and open `打开图谱.html` in a browser. It starts in bilingual mode. Choose **EN**, **Both** or **中文** in the header or the detail panel. Only links to the original publications require an internet connection.

## 操作与维护 · Controls and maintenance

- 点击节点查看详情，按 Esc 关闭。用鼠标拖动节点或连线可调整位置，拖动画布可平移，用滚轮或双指缩放。「回到全图」将当前布局缩放到窗口内，「重置布局」恢复默认分层。语言、视图和屏幕宽度类别不同，保存的布局也各自独立。
- Select a node for details and press Esc to close. Drag nodes or links with a mouse to adjust their positions. Drag the canvas to pan, and use the wheel or pinch to zoom. **Fit view** fits the current layout to the screen. **Reset** restores the default tiers. Layouts are saved separately for each language, view and screen size category.
- 网址参数可指定语言和专题，例如 `?lang=en#lennart`。Supported language values are `zh`, `dual` and `en`. View names are `#main`, `#recent`, `#lennart`, `#probe` and `#iron`.
- [data.json](./data.json) 的 `focus_graph` 保存图谱结构、中文文案、数值和论文链接。[en.json](./en.json) 使用相同的节点与论文 ID 保存译文。The two languages share graph IDs, numerical chart data and publication links. The `views` list sets the reading order. The `group` field distinguishes the research path from supporting material. The `nav`, `shortNav`, `tag`, `summary` and `brief` fields supply the bilingual headers.
- 运行 `python3 build_offline.py` 校验数据和翻译并生成单文件。Run this command in the project directory to validate and rebuild the self-contained HTML.
- 模块版预览可用 `python3 -m http.server 8000 --bind 127.0.0.1`。Open the modular version at <http://127.0.0.1:8000/>.
- 运行 `node export_previews.cjs` 可重新导出五张 3360 × 1980 PNG 和五页 PDF。Use Node.js with Playwright and Chrome or Chromium. Set `CHROME_PATH` to choose a browser. To update one PNG, pass its view ID, for example `node export_previews.cjs main`.

图谱的交互、配色和构建方式参考并改编自 [xwangrs/robot-arm-research-atlas](https://github.com/xwangrs/robot-arm-research-atlas)。The interaction design, color palette and build process are adapted from the robot-arm research atlas.
