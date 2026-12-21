<!-- Modified by PrisamaX0124, 2026-10-11: 修复一些 AI 语病和非人类表述。 -->
# CRT-Sign-Web-Editor

一个仿[重庆轨道交通](https://zh.wikipedia.org/wiki/重庆轨道交通)风格的导视牌网页编辑器。

可以直接在浏览器里制作导向标识牌、站台吊板和线路图，完成后导出 SVG 或 PNG。纯前端，无需安装依赖或构建。

## 在线使用

### [导向标识](https://prisamax0124.github.io/CRT-Sign-Web-Editor/) · [换乘标识](https://prisamax0124.github.io/CRT-Sign-Web-Editor/index.html?editor=transfer) · [站台标识](https://prisamax0124.github.io/CRT-Sign-Web-Editor/platform.html)

这个项目原本是我在自己的 Minecraft 建筑服务器 [GrandMaster Craft](https://chinadlrs.com/mc/3) 里制作轨道交通导视牌的自用工具。

后来陆续补充了一些功能，并加入了站台吊板和纵向线路图编辑器，就整理成了现在的开源版本。

希望能方便有类似需求的人使用，比如同样在 Minecraft 里建设轨道交通的玩家。

三个编辑器统一使用桌面布局。导向和站台编辑器支持键盘快捷键。中英文字体主要使用 MiSans，数字和线路号使用 Frutiger。


<img width="1280" height="675" alt="image" src="https://github.com/user-attachments/assets/662173bf-2bb4-4377-b422-54499e59859e" />

*（↑ 在 GrandMaster Craft 旧世界轨道交通 4/10号线 上云岭站中的实际使用效果）*


## 如何使用？

1. 打开对应页面，添加元素或站点，选中后在右侧修改内容。站台页也可以批量填写站名和换乘信息。
2. 调整尺寸、排版和颜色。内置上海、重庆、成都、北京地铁配色，默认输入线路号自动匹配颜色，也可以自己创建色板。在站台页开启「线路底纹」，自带重庆纹样，也可以点「上传底纹」自定义。大小和深浅可分别调整和重置。
3. 导出 **PNG** 用作图片或游戏贴图，也支持导出 **SVG** 保留矢量与内嵌字体。需要以后继续编辑时，也可以下载 **项目 JSON**。

要把图片地址贴到游戏里，点「导出 PNG」旁的「上传到图床…」图标。支持 ImgBB 和 Freeimage.host，可以同时上传到两家。[图片上传和转发服务说明](docs/image-upload.md)

编辑内容会自动保存在当前浏览器中。换设备或长期保存时，建议另存项目 JSON；常用排版可以存为预设，方便下次复用。

三个编辑器各有自己的「我的项目」。可用卡片或列表查看项目，点击项目名打开。在「我的项目」中导入文件会另建项目，旧自动存档会迁移并保留原文。换乘页右栏的「导入项目」会替换当前项目的两个版式，可以一步撤销。每份导向项目可保存多套整牌或单行预设，预设随项目备份和复制。[保存方式与测试清单](docs/platform-projects.md)

### 本站信息

在站台标识编辑器顶部选择「本站信息」，在右侧「尺寸与排版」中选择横向（512 × 640 像素）或纵向。纵向宽度为 192 像素，高度默认为 1280 像素，可在「高度」中输入 128 至 8192 之间的数值。点站点列表中的定位按钮即可更换本站。站名、站号和线路色随项目更新。可在「外观」中设置底纹，批量生成时每站一张。

### 制牌时的常用操作

- 站台页打开「批量编辑」，选中原有内容后直接粘贴 Excel 表格。各列依次为编号、中文站名、英文站名、换乘线路、状态。可带表头，中间留空的列也要保留。需保留编号开头的零时，请先把表格中的编号设为文本。
- 在电脑上右键单击导向元素、换乘色带或站台牌面空白处，选择「复制样式」，再右键单击同类目标，选择「粘贴样式」。可在同一页面内切换项目后粘贴，刷新页面后需重新复制。
- 导出区会显示待确认的数量。点击「导出前检查」查看详情。提醒不影响下载，手机上可以在导出菜单里查看。
- 窗口宽度为 769 至 1099 像素时，左栏自动收起。点画布左侧按钮可重新展开，恢复宽屏时回到原来的状态。
- 三种编辑器的新预设都随项目复制和备份。站台和换乘编辑器的「旧版共用预设」仍在左栏，载入后可另存到当前项目。导向项目可保存整牌或单行，站台项目可保存整份站台设置，换乘项目可同时保存两种版式。

## 本地部署

下载完整目录后，双击 `index.html` 或 `platform.html` 即可使用。请保留 `fonts/` 和 `fonts-export/`，用于字体显示和导出。

也可以运行 `python -m http.server 8000`，然后打开 <http://localhost:8000>。部署到 GitHub Pages 时，选择 `main` 分支的根目录。

站台页选中内容后，点右侧标题旁的返回按钮即可回到标识牌设置。导出、导入项目和保存预设都在标识牌设置中。

仓库根目录直接用于开发和部署。测试方式见[开发指南](docs/development.md)，功能变更见[修改记录](docs/fork-changes.md)。

## 来源与许可

本项目基于 [endcreeper861/JR-Guidance-Sign-Web-Editor](https://github.com/endcreeper861/JR-Guidance-Sign-Web-Editor) 修改，保留原作者历史，代码沿用 [Apache License 2.0](LICENSE)。来源说明见 [NOTICE](NOTICE)。

MiSans 字体（由小米推出，可按 [《MiSans 字体知识产权许可协议》](https://hyperos.mi.com/font-download/MiSans字体知识产权许可协议.pdf) 免费使用及商用）；Frutiger 字体由原仓库提供；方向图标和大部分服务设施图标来自 [signmaker-main](https://github.com/hcrk9/signmaker/) ，中国铁路图标按提供的路徽整理。字体、图标等第三方素材遵循各自的授权，不因本仓库的代码开源而改变。

码头、机场、客渡码头和直升机场图标按现行国标表 1 的图样重绘。[GB/T 10001.3—2021 客运货运符号](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=16B9A39C15C3C97305CC4975865DBAE0)

内置底纹改编自 Hachi 的《重庆轨道交通全线路底纹》，按署名—非商业性使用 4.0 国际许可提供。[底纹作者、修改说明与许可](assets/platform-patterns.txt)

## 致谢

感谢重庆轨道交通导视系统的设计者，这些导视牌的设计是这个编辑器主要的参考。
也感谢原作者 [endcreeper861](https://github.com/endcreeper861) 开源 [JR-Guidance-Sign-Web-Editor](https://github.com/endcreeper861/JR-Guidance-Sign-Web-Editor)，让我能在原作的基础上继续修改，做成现在这个编辑器。
