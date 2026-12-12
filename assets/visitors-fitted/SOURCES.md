# 展厅里的两位访客

青禾与行川是 ShiKu 设计的虚构青年角色。两人的头部、发型、颈部、上衣和衣袖重新建模。手部、下装、骨架和鞋履沿用或改作自原有的授权资产。

| 访客 | 新造型与制作记录 | 沿用的素材 |
| --- | --- | --- |
| 青禾 | [齐颌短发、珍珠耳钉、象牙白罗纹衫与深咖长裤](../visitors-trousers/qing/SOURCES.md) | [Atelier Brown / ddd 的 Kana](../visitors-natural/qing/SOURCES.md)，HSR0028 运动鞋 |
| 行川 | [侧分短发、驼色麂皮夹克与炭灰长裤](heng/SOURCES.md) | [Yukihiro Iwayama 的人体摄影重建](../visitors-natural/heng/SOURCES.md)，HSR0042 运动鞋 |

## 制作与查看

两人各用一组由 OpenAI ImageGen 生成的正、侧、背面造型参考。根据这些视图在三维空间里定义头骨、下颌、鼻梁、眉眼与发型的曲面轮廓，按方向投射纹理。衣服用单独生成的服饰参考制版，袖子沿肩、肘、腕布置。脸部的 `Blink` 形变由上下眼睑的局部顶点控制，每位访客的眨眼时间独立。

在登录页打开「近看人物」即可旋转并试走。「查看造型参考」展示对应的生成图。两张选人肖像 `card.webp` 直接取自实时近景模型的渲染。面容和衣物随视角、骨架与现场光照变化。发束跟随头骨，未模拟逐根发丝或布料动力学。

- `portrait.glb` 保留近景网格和细节纹理。
- `gallery.glb` 使用较简的漫游网格，保留相同骨架与眼睑形变。
- `walking.bin` 将漫游网格的纹理压缩为 WebP，再对 GLB 进行 gzip 压缩。

ShiKu 自制的角色设计与造型参考在项目有权授权的范围内按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 提供，转载署名 ShiKu。第三方素材保留各自许可和署名要求，详见上表和[步行动作资料](../visitors-whole/motions/SOURCES.md)。逐文件记录见[素材目录](../credits.json)。
