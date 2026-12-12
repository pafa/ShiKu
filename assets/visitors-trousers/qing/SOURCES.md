# 青禾 · 条纹衬衫与牛仔裤

青禾是 ShiKu 的虚构访客。本版的头发、脸、颈肩、双手、衬衫、牛仔裤和运动鞋取自同一次全身摄影测量。作者的[人物名册](https://huggingface.co/datasets/digitalrealitylab/HSRD-100/blob/9cc5e9c138dd310dc88c95c80e5db0a3ecb7971a/manifest/persons.jsonl)记录被摄者当时 21 岁，未注明国籍。角色名、背景与展馆中的动作均不代表被摄者本人。

## 采集与署名

Digital Reality Lab / HumanScanRepository · [HSRD-100，HSR0028-Body-058](https://huggingface.co/datasets/digitalrealitylab/HSRD-100/tree/9cc5e9c138dd310dc88c95c80e5db0a3ecb7971a/data/HSR0028/HSR0028-Body-058) · [原件的许可说明](https://huggingface.co/datasets/digitalrealitylab/HSRD-100/blob/9cc5e9c138dd310dc88c95c80e5db0a3ecb7971a/README.md#license) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。ShiKu 制作馆内改编版本。下载使用时请保留作者、来源、许可及修改说明。

## 馆内制作

- 整身网格来自同一采集的 [LOD2](https://huggingface.co/datasets/digitalrealitylab/HSRD-100/blob/9cc5e9c138dd310dc88c95c80e5db0a3ecb7971a/data/HSR0028/HSR0028-Body-058/scans/HSR0028-Body-058-Scan-LOD2.zip)，面部局部配准使用 [LOD0](https://huggingface.co/datasets/digitalrealitylab/HSRD-100/blob/9cc5e9c138dd310dc88c95c80e5db0a3ecb7971a/data/HSR0028/HSR0028-Body-058/scans/HSR0028-Body-058-Scan-LOD0.zip) 的密集表面。校平视线、调整嘴角与拍摄时的前后错步，重新绑定骨架、手背方向和眼睑。
- 移除握持物，用同一人的另一只手镜像补齐。手臂与衣身在原件中局部粘连，改编时重建袖筒与袖口，用原衣料和另一侧裤袋补齐遮挡区域。修补裤腿内缝，清除鞋下摄影台的痕迹，按鞋跟与鞋头轮廓补做平底。近看手指、袖肩和裤袋接缝仍有简化。
- `portrait.glb` 使用 4096 像素色图。漫游时优先读取 `walking.bin` 中的 gzip 压缩 GLB 和 WebP 色图，`gallery.glb` 使用同一漫游网格和 JPEG 色图。两档都包含眨眼形变。[选人肖像、四面图与眼部图集](../../visitors-fitted/qing/SOURCES.md)
- [动作资料](../../visitors-whole/motions/SOURCES.md)独立于人物拍摄。步行时结合实测动作和足部接地校正，借助双脚承重调节骨盆高度。可在[试走室](../../../walk-study.html)观察。
