import json
from pathlib import Path

SUBJECTS_PATH = Path(r"C:\Users\22334\Desktop\tiku\src\data\subjects.json")

MNEMONICS: dict[str, dict[str, object]] = {
    # ===================== CV 四、简答题 (20) =====================
    "cv-h-4c869659": {
        "rhyme": "均值等权易模糊，高斯加权保边缘",
        "keywords": ["均值等权", "高斯正态加权", "轻度随机噪声", "高斯噪声"],
    },
    "cv-h-36f6fc68": {
        "rhyme": "中值排序除椒盐，高斯线性平正态",
        "keywords": ["中值非线性排序", "剔除极值椒盐噪", "高斯线性加权", "正态分布高斯噪"],
    },
    "cv-h-b0419023": {
        "rhyme": "高滤算梯非极抑，双阈滞后连真边",
        "keywords": ["高斯滤波去噪", "Sobel算梯度", "非极大值抑制", "双阈值滞后连接"],
    },
    "cv-h-92639421": {
        "rhyme": "高斯只看空间近，双边再加像素亲",
        "keywords": ["空间域距离权重", "值域灰度相似度", "同质平滑", "跨边降权保边"],
    },
    "cv-h-2edb638e": {
        "rhyme": "建DoG找极值，定主向产描述",
        "keywords": ["DoG尺度空间", "极值精确定位", "梯度主方向", "4×4×8=128维"],
    },
    "cv-h-fda5f24b": {
        "rhyme": "求梯构矩算响应，阈值非极找角点",
        "keywords": ["Ix/Iy梯度", "二阶矩矩阵M", "R=det−α·trace²", "邻域梯度分布"],
    },
    "cv-h-4a234996": {
        "rhyme": "双小平坦一大小边，双大即为真角点",
        "keywords": ["λ₁λ₂皆小=平坦", "一大一小=边缘", "λ₁λ₂皆大=角点", "R>0角点/R<0边"],
    },
    "cv-h-c34406e7": {
        "rhyme": "先定主向再旋转，四乘四格八直方",
        "keywords": ["梯度主方向", "坐标轴旋转对齐", "4×4子区域×8向", "128维归一化"],
    },
    "cv-h-49f7dc0c": {
        "rhyme": "捷径不断梯，零参防退化",
        "keywords": ["缓解梯度消失", "恒等映射防退化", "无额外参数", "支持极深网络"],
    },
    "cv-h-8ea43243": {
        "rhyme": "YOLO一阶快如风，Faster双阶准小目",
        "keywords": ["单阶段实时快", "小目标略弱", "双阶段RPN精", "速度较慢"],
    },
    "cv-h-b80da682": {
        "rhyme": "提特征RPN荐框，RoI对齐再分修",
        "keywords": ["共享特征图", "RPN生成候选框", "RoI池化/对齐", "分类+边框精修"],
    },
    "cv-h-ff9c2086": {
        "rhyme": "FCN分像素不分个，Mask先框再抠图",
        "keywords": ["语义像素级分类", "实例区分个体", "先检测框定位", "并行Mask分支"],
    },
    "cv-h-e255f566": {
        "rhyme": "语义只管是何类，实例再分第几个",
        "keywords": ["语义:FCN/U-Net", "全卷积+跳跃", "实例:Mask R-CNN", "检测+像素Mask"],
    },
    "cv-h-97a2b1a2": {
        "rhyme": "对称U型编解码，跳连融合小样本强",
        "keywords": ["编码下采样", "解码上采样", "跳跃连接融细节", "医学小样本精准"],
    },
    "cv-h-61b0c6fa": {
        "rhyme": "卷积带参提特征，池化无参降维稳",
        "keywords": ["卷积权共享可学", "平移等变提局部", "池化无参下采样", "降维+平移不变"],
    },
    "cv-h-93183609": {
        "rhyme": "初定K点算近簇，均值更新直到稳",
        "keywords": ["初始化K中心", "分配最近簇", "更新簇均值", "缺点:定K/敏噪/球簇"],
    },
    "cv-h-1601f7eb": {
        "rhyme": "密度爬山找峰值，免设K值任形状",
        "keywords": ["核密度估计", "均值漂移向量", "无需指定K", "支持任意形状簇"],
    },
    "cv-h-dabb0f0a": {
        "rhyme": "提特匹配RANSAC筛，单应变换融无缝",
        "keywords": ["SIFT提取匹配", "RANSAC去误匹", "求解单应矩阵", "投影与图像融合"],
    },
    "cv-h-276db904": {
        "rhyme": "像素建图权相似，最小割价均衡分",
        "keywords": ["加权无向图", "归一化割Ncut", "防切孤立小点", "无监督全局一致"],
    },
    "cv-h-e64b8b8c": {
        "rhyme": "互相关快怕变亮，归一去均稳光照",
        "keywords": ["CC点乘求和", "怕整体亮度偏移", "NCC减均除标差", "抗线性光照变化"],
    },

    # ===================== CV 五、综合题 (20) =====================
    "cv-h-6ca5de7d": {
        "rhyme": "左负右正中加倍，一二一乘右减左",
        "keywords": ["核[-1,0,1;-2,0,2;-1,0,1]", "中心对齐图像块", "逐元素相乘求和", "右列−左列"],
    },
    "cv-h-edd9e84b": {
        "rhyme": "核转百八对称免，对齐乘加再归一",
        "keywords": ["核旋转180°", "对称不变对齐", "逐元素乘加", "除核元素和归一"],
    },
    "cv-h-826be9c1": {
        "rhyme": "翻核滑窗对元素，乘积求和得新值",
        "keywords": ["卷积核翻转", "滑动对齐窗口", "点乘求和", "按需归一化"],
    },
    "cv-h-5baa29b1": {
        "rhyme": "上负下正中加倍，下减上得纵梯度",
        "keywords": ["核[-1,-2,-1;0,0,0;1,2,1]", "逐元素相乘求和", "底行−顶行", "测水平边缘"],
    },
    "cv-h-7195d562": {
        "rhyme": "九格全加除以九，均值替换中心点",
        "keywords": ["3×3邻域9像素", "求和÷9", "替换中心像素"],
    },
    "cv-h-ffe2ba94": {
        "rhyme": "九数排序取第五，中位替换去噪点",
        "keywords": ["提取9像素", "从小到大排序", "取第5个数中位数", "替换中心值"],
    },
    "cv-h-5bc396f3": {
        "rhyme": "抽样拟合算误差，阈值以内皆内点",
        "keywords": ["随机抽最小点集", "求平移(+2,+2)", "重投影误差<ε", "ABCD全为内点"],
    },
    "cv-h-f6034771": {
        "rhyme": "四邻八邻减中心，值大边缘零平坦",
        "keywords": ["4邻-4/8邻-8核", "乘加求响应", "|响应|大=边/噪", "响应=0平坦"],
    },
    "cv-h-60736f77": {
        "rhyme": "采帧预处YOLO推，NMS追踪再告警",
        "keywords": ["视频抽帧预处理", "YOLO实时推理", "NMS去重追踪", "异常判定告警"],
    },
    "cv-h-1ac2453e": {
        "rhyme": "预增归形再U网，Dice训完形态修",
        "keywords": ["归一化+数据增强", "U-Net+Dice Loss", "二值化阈值", "去小噪+形态学"],
    },
    "cv-h-a56eb291": {
        "rhyme": "ResFPN配RPN，对齐插值双分支",
        "keywords": ["ResNet+FPN", "RoIAlign双线性插值", "取消两次量化", "分类回归+Mask"],
    },
    "cv-h-4fbee8d3": {
        "rhyme": "车库采预检人车，规则判违触发警",
        "keywords": ["视频预处理", "YOLOv5/v8检测", "禁停/闯入规则", "免滑窗低延迟"],
    },
    "cv-h-3d39958f": {
        "rhyme": "绿道CLAHE强对比，U网分割病灶明",
        "keywords": ["绿通道+CLAHE", "U-Net编解码跳连", "病灶概率阈值", "小样本精度高"],
    },
    "cv-h-9dc3194c": {
        "rhyme": "提SIFT聚词典，编直方图训SVM",
        "keywords": ["局部SIFT特征", "K-Means聚视觉词", "词频直方图编码", "SVM分类训练"],
    },
    "cv-h-6735422e": {
        "rhyme": "残差学差防退化，学习批量优化器",
        "keywords": ["F(x)=H(x)−x", "LR+Cosine衰减", "Batch/WD/Epoch", "BN与数据增强"],
    },
    "cv-h-59dc8e80": {
        "rhyme": "全连接换卷积层，转置上采跳连精",
        "keywords": ["FC改全卷积", "任意尺寸输入", "转置卷积上采样", "跳连融深浅层"],
    },
    "cv-h-ef729467": {
        "rhyme": "已知K快选K-M，未知形状选漂移",
        "keywords": ["K-Means需K球簇", "计算快敏初始值", "漂移免K任意簇", "算力够选漂移"],
    },
    "cv-h-21ae111b": {
        "rhyme": "反传恒等自带一，梯度直通稳如山",
        "keywords": ["∂L/∂x含常数1", "梯度高速公路", "CNN深层退化", "ResNet稳步提升"],
    },
    "cv-h-4c37a33a": {
        "rhyme": "SIFT准百二八维，SURF快六十四维",
        "keywords": ["DoG+128维梯度", "高精度慢速", "积分图+64维Haar", "实时受限用SURF"],
    },
    "cv-h-260ba757": {
        "rhyme": "语义分块不分个，实例只管前景体，全景全图加ID",
        "keywords": ["语义:像素类别", "实例:前景+个体", "全景:stuff+thing", "全图统一标ID"],
    },

    # ===================== LLM 四、简答题 (8) =====================
    "llm-h-f03b21ce": {
        "rhyme": "统神预大四步走，频率分布自监督",
        "keywords": ["统计 n-gram", "神经分布式表示", "预训练+微调", "大模型对齐涌现"],
    },
    "llm-h-354ba00d": {
        "rhyme": "预训SFT再奖模，强化对齐四步成",
        "keywords": ["预训练打基础", "SFT遵指令", "RM学偏好", "RLHF/DPO对齐"],
    },
    "llm-h-c7d85268": {
        "rhyme": "数切样本张切矩，流切层级零分片",
        "keywords": ["DP切样本同步梯", "TP层内切矩阵", "PP按层微批次", "ZeRO分片按需取"],
    },
    "llm-h-0c0cf5ca": {
        "rhyme": "大参长文零少学，对话对齐涌现强",
        "keywords": ["超大规模长上下文", "零/少样本泛化", "多轮对话对齐", "推理代码涌现"],
    },
    "llm-h-8a26fa01": {
        "rhyme": "监微奖模PPO，有用诚实又无害",
        "keywords": ["SFT→RM→PPO", "KL散度约束", "标注与评估闭环", "HHH:有用诚实无害"],
    },
    "llm-h-8dbbaabc": {
        "rhyme": "采洗去重过质量，隐安标分切采标",
        "keywords": ["采集清洗", "精确/近似去重", "质量隐私安全过滤", "标准化分词打包配比"],
    },
    "llm-h-20e90426": {
        "rhyme": "BPE高频WordPiece似，Unigram删减字节无OOV",
        "keywords": ["BPE合并最高频", "WordPiece似然增益", "Unigram自底删除", "字节级BPE无OOV"],
    },
    "llm-h-b85e16b9": {
        "rhyme": "构训缩对推压安，底座应用闭环连",
        "keywords": ["Transformer底座", "预训+缩放规律", "SFT/RLHF对齐", "RAG/LoRA/量化评估"],
    },

    # ===================== LLM 五、论述题 (6) =====================
    "llm-h-493abbd8": {
        "rhyme": "预训无标学续写，微调配对懂指令",
        "keywords": ["预训:海量无标续写", "SFT:指令-回答配对", "继承而非替代", "对齐用户意图格式"],
    },
    "llm-h-3f053281": {
        "rhyme": "准检生控四步走，最新文档防编造",
        "keywords": ["资料准备切块向量", "检索最新元数据", "生成标注出处", "质量控制过滤过期"],
    },
    "llm-h-150b0612": {
        "rhyme": "分编预测再追加，循环直到遇结束",
        "keywords": ["切分词元token", "上下文向量编码", "预测下一词", "自回归循环/EOS"],
    },
    "llm-h-69cc74b5": {
        "rhyme": "明任定角划重点，限形限长给示例",
        "keywords": ["明确具体任务", "角色与受众层次", "重点范围(QKV)", "格式长度+示例"],
    },
    "llm-h-1c109ef0": {
        "rhyme": "源洗重安搭五维，宁缺毋滥保安全",
        "keywords": ["来源合法合规", "清洗去噪纠错", "文档段落去重", "隐私版权+领域配比"],
    },
    "llm-h-86846698": {
        "rhyme": "采样随机温KP调，制度求稳创求活",
        "keywords": ["概率分布采样随机", "温度缩logits", "Top-k/Top-p动态", "参数不改知识边界"],
    },

    # ===================== NLP 四、简答题 (5) =====================
    "nlp-h-629dd08d": {
        "rhyme": "词法切词标词性，句法成分与依存",
        "keywords": ["中文分词", "词性标注/NER", "成分短语树CFG", "依存关系树"],
    },
    "nlp-h-aa464f90": {
        "rhyme": "实体关系加事件，规则统计深度连",
        "keywords": ["NER实体识别", "RE关系抽取", "EE触发词+论元", "规则/CRF/BERT"],
    },
    "nlp-h-ac22f739": {
        "rhyme": "文档知识开放域，抽取查询DrQA",
        "keywords": ["固定文档阅读理解", "知识库KBQA", "开放域DrQA", "检索器+阅读器"],
    },
    "nlp-h-03d55d40": {
        "rhyme": "篇句方面三粒度，显式直白隐式推",
        "keywords": ["篇章级整体极性", "句子级极性", "方面级特定属性", "显式/隐式情感"],
    },
    "nlp-h-c08f6075": {
        "rhyme": "统计循环到自注，V/G对抗再GPT",
        "keywords": ["n-gram统计", "RNN/LSTM/GRU", "VAE与GAN", "Transformer/GPT"],
    },

    # ===================== NLP 五、计算题 (4) =====================
    "nlp-h-9c1d0c6c": {
        "rhyme": "遗输候更出隐态，σ控门tanh算值",
        "keywords": ["遗忘门f_t=σ", "输入门i_t+候选c̃_t", "c_t=f⊙c+i⊙c̃", "输出门o_t与h_t"],
    },
    "nlp-h-9528db75": {
        "rhyme": "滑窗乘加ReLU清负，池化取大或均值",
        "keywords": ["O=⌊(N−K+2P)/s⌋+1", "ReLU=max(0,x)", "最大池化", "平均池化"],
    },
    "nlp-h-658bc8e2": {
        "rhyme": "更重两门控候选，插值旧态与新态",
        "keywords": ["更新门z_t=σ", "重置门r_t=σ", "候选h̃_t=tanh", "(1−z)⊙h+z⊙h̃"],
    },
    "nlp-h-e45452d6": {
        "rhyme": "初递终回四步走，动态规划找最优",
        "keywords": ["初始化δ₁=π·b", "递推max·a·b", "记录指针ψ", "终止argmax回溯"],
    },
}

subs = json.loads(SUBJECTS_PATH.read_text(encoding="utf-8"))
orig_uids = [q["uid"] for s in subs for q in s["questions"]]

attached = 0
missing = []
for s in subs:
    for q in s["questions"]:
        if q["kind"] == "subjective":
            m = MNEMONICS.get(q["uid"])
            if not m:
                missing.append((s["id"], q["uid"], q["question"][:30]))
                continue
            rhyme = str(m["rhyme"]).strip()
            kws = [str(k).strip() for k in m["keywords"] if str(k).strip()]  # type: ignore[union-attr]
            assert rhyme and 2 <= len(kws) <= 6, f"Bad mnemonic for {q['uid']}: {m}"
            q["mnemonic"] = {"rhyme": rhyme, "keywords": kws}
            attached += 1

assert not missing, f"Missing mnemonics: {missing}"
new_uids = [q["uid"] for s in subs for q in s["questions"]]
assert orig_uids == new_uids, "UIDs mutated!"

SUBJECTS_PATH.write_text(json.dumps(subs, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"SUCCESS: attached {attached}/63 mnemonics, total={len(new_uids)}, 0 UID changes")
