-- ============================================================
-- Migration: 202612310005_update_algae_taxonomy_mappings_v2.sql
-- Description: 以 v2 清單更新藻類 (Algae) 分類中英文對照至 public.taxonomy_mappings
--              來源：seaweed_taxonomy_mapping_20261231_v2.csv（有效 159 筆，已略過 80 筆無中文譯名）
-- ============================================================

BEGIN;

-- 移除 v1 曾寫入但於 v2 已清空或刪除的 38 筆對照
DELETE FROM public.taxonomy_mappings
WHERE taxa_type = 'algae'
  AND (
  (rank = 'class' AND name_eng = 'Bangiophyceae') OR
  (rank = 'class' AND name_eng = 'Florideophyceae') OR
  (rank = 'class' AND name_eng = 'Phaeophyceae') OR
  (rank = 'class' AND name_eng = 'Ulvophyceae') OR
  (rank = 'family' AND name_eng = 'Callithamniaceae') OR
  (rank = 'family' AND name_eng = 'Cladophoraceae') OR
  (rank = 'family' AND name_eng = 'Lithophyllaceae') OR
  (rank = 'family' AND name_eng = 'Lomentariaceae') OR
  (rank = 'family' AND name_eng = 'Polyphysaceae') OR
  (rank = 'family' AND name_eng = 'Pterocladiaceae') OR
  (rank = 'family' AND name_eng = 'Ulotrichaceae') OR
  (rank = 'genus' AND name_eng = 'Bryocladia') OR
  (rank = 'genus' AND name_eng = 'Derbesia') OR
  (rank = 'genus' AND name_eng = 'Dichotomaria') OR
  (rank = 'genus' AND name_eng = 'Gayralia') OR
  (rank = 'genus' AND name_eng = 'Gelidiophycus') OR
  (rank = 'genus' AND name_eng = 'Gymnogongrus') OR
  (rank = 'genus' AND name_eng = 'Hydrolithon') OR
  (rank = 'genus' AND name_eng = 'Lithothamnion') OR
  (rank = 'genus' AND name_eng = 'Lophosiphonia') OR
  (rank = 'genus' AND name_eng = 'Melanothamnus') OR
  (rank = 'genus' AND name_eng = 'Neoralfsia') OR
  (rank = 'genus' AND name_eng = 'Palisada') OR
  (rank = 'genus' AND name_eng = 'Parvocaulis') OR
  (rank = 'genus' AND name_eng = 'Phyllymenia') OR
  (rank = 'genus' AND name_eng = 'Prionitis') OR
  (rank = 'genus' AND name_eng = 'Pseudoceramium') OR
  (rank = 'genus' AND name_eng = 'Pseudoralfsia') OR
  (rank = 'genus' AND name_eng = 'Pyropia') OR
  (rank = 'genus' AND name_eng = 'Rhipidosiphon') OR
  (rank = 'informal_group' AND name_eng = 'Brown Algae') OR
  (rank = 'informal_group' AND name_eng = 'Green Algae') OR
  (rank = 'informal_group' AND name_eng = 'Red Algae') OR
  (rank = 'order' AND name_eng = 'Halymeniales') OR
  (rank = 'order' AND name_eng = 'Ishigeales') OR
  (rank = 'order' AND name_eng = 'Peyssonneliales') OR
  (rank = 'order' AND name_eng = 'Plocamiales') OR
  (rank = 'phylum' AND name_eng = 'Ochrophyta')
);

INSERT INTO public.taxonomy_mappings (taxa_type, rank, name_eng, name_chi)
VALUES
  ('algae', 'phylum', 'Chlorophyta', '綠藻門'),
  ('algae', 'phylum', 'Rhodophyta', '紅藻門'),
  ('algae', 'order', 'Acrochaetiales', '頂絲藻目'),
  ('algae', 'order', 'Bangiales', '紅毛菜目'),
  ('algae', 'order', 'Bonnemaisoniales', '柏桉藻目'),
  ('algae', 'order', 'Bryopsidales', '羽藻目'),
  ('algae', 'order', 'Ceramiales', '仙菜目'),
  ('algae', 'order', 'Cladophorales', '剛毛藻目'),
  ('algae', 'order', 'Corallinales', '珊瑚藻目'),
  ('algae', 'order', 'Dasycladales', '絨枝藻目'),
  ('algae', 'order', 'Dictyotales', '網地藻目'),
  ('algae', 'order', 'Ectocarpales', '水雲目'),
  ('algae', 'order', 'Fucales', '墨角藻目'),
  ('algae', 'order', 'Gelidiales', '石花菜目'),
  ('algae', 'order', 'Gigartinales', '杉藻目'),
  ('algae', 'order', 'Gracilariales', '江蘺目'),
  ('algae', 'order', 'Hildenbrandiales', '胭脂藻目'),
  ('algae', 'order', 'Nemaliales', '海索麵目'),
  ('algae', 'order', 'Ralfsiales', '褐殼藻目'),
  ('algae', 'order', 'Rhodymeniales', '紅皮藻目'),
  ('algae', 'order', 'Sphacelariales', '黑頂藻目'),
  ('algae', 'order', 'Ulotrichales', '絲藻目'),
  ('algae', 'order', 'Ulvales', '石蓴目'),
  ('algae', 'family', 'Acrochaetiaceae', '頂絲藻科'),
  ('algae', 'family', 'Bangiaceae', '紅毛藻科'),
  ('algae', 'family', 'Bonnemaisoniaceae', '柏桉藻科'),
  ('algae', 'family', 'Boodleaceae', '布多藻科'),
  ('algae', 'family', 'Bryopsidaceae', '羽藻科'),
  ('algae', 'family', 'Caulacanthaceae', '莖刺藻科'),
  ('algae', 'family', 'Caulerpaceae', '蕨藻科'),
  ('algae', 'family', 'Ceramiaceae', '仙菜科'),
  ('algae', 'family', 'Champiaceae', '環節藻科'),
  ('algae', 'family', 'Codiaceae', '松藻科'),
  ('algae', 'family', 'Corallinaceae', '珊瑚藻科'),
  ('algae', 'family', 'Dasycladaceae', '絨枝藻科'),
  ('algae', 'family', 'Delesseriaceae', '紅葉藻科'),
  ('algae', 'family', 'Derbesiaceae', '德氏藻科'),
  ('algae', 'family', 'Dictyotaceae', '網地藻科'),
  ('algae', 'family', 'Ectocarpaceae', '水雲科'),
  ('algae', 'family', 'Elachistaceae', '短毛藻科'),
  ('algae', 'family', 'Endocladiaceae', '內枝藻科'),
  ('algae', 'family', 'Fucaceae', '墨角藻科'),
  ('algae', 'family', 'Galaxauraceae', '乳節藻科'),
  ('algae', 'family', 'Gelidiaceae', '石花菜科'),
  ('algae', 'family', 'Gigartinaceae', '杉藻科'),
  ('algae', 'family', 'Gloiosiphoniaceae', '黏管藻科'),
  ('algae', 'family', 'Gracilariaceae', '江蘺科'),
  ('algae', 'family', 'Halymeniaceae', '海膜科'),
  ('algae', 'family', 'Hildenbrandiaceae', '胭脂藻科'),
  ('algae', 'family', 'Ishigeaceae', '鐵釘菜科'),
  ('algae', 'family', 'Liagoraceae', '粉枝藻科'),
  ('algae', 'family', 'Monostromataceae', '礁膜科'),
  ('algae', 'family', 'Nemaliaceae', '海索麵科'),
  ('algae', 'family', 'Peyssonneliaceae', '耳殼藻科'),
  ('algae', 'family', 'Phyllophoraceae', '育葉藻科'),
  ('algae', 'family', 'Plocamiaceae', '海頭紅科'),
  ('algae', 'family', 'Ralfsiaceae', '褐殼藻科'),
  ('algae', 'family', 'Rhodomelaceae', '松節藻科'),
  ('algae', 'family', 'Rhodymeniaceae', '紅皮藻科'),
  ('algae', 'family', 'Sargassaceae', '馬尾藻科'),
  ('algae', 'family', 'Schizymeniaceae', '裂膜藻科'),
  ('algae', 'family', 'Scytosiphonaceae', '萱藻科'),
  ('algae', 'family', 'Sebdeniaceae', '黏滑藻科'),
  ('algae', 'family', 'Siphonocladaceae', '管枝藻科'),
  ('algae', 'family', 'Solieriaceae', '紅翎菜科'),
  ('algae', 'family', 'Sphacelariaceae', '黑頂藻科'),
  ('algae', 'family', 'Udoteaceae', '鈣扇藻科'),
  ('algae', 'family', 'Ulvaceae', '石蓴科'),
  ('algae', 'family', 'Valoniaceae', '法囊藻科'),
  ('algae', 'genus', 'Acanthophora', '魚棲苔屬'),
  ('algae', 'genus', 'Acrochaetium', '頂絲藻屬'),
  ('algae', 'genus', 'Acrosorium', '頂群藻屬'),
  ('algae', 'genus', 'Actinotrichia', '幅毛藻屬'),
  ('algae', 'genus', 'Amphiroa', '叉節藻屬'),
  ('algae', 'genus', 'Asparagopsis', '海門冬屬'),
  ('algae', 'genus', 'Bangia', '紅毛菜屬'),
  ('algae', 'genus', 'Boodlea', '布多藻屬'),
  ('algae', 'genus', 'Bostrychia', '卷枝藻屬'),
  ('algae', 'genus', 'Bryopsis', '羽藻屬'),
  ('algae', 'genus', 'Callithamnion', '絹絲藻屬'),
  ('algae', 'genus', 'Caloglossa', '鷓鴣菜屬'),
  ('algae', 'genus', 'Campylaephora', '凝菜屬'),
  ('algae', 'genus', 'Catenella', '鏈藻屬'),
  ('algae', 'genus', 'Caulacanthus', '莖刺藻屬'),
  ('algae', 'genus', 'Caulerpa', '蕨藻屬'),
  ('algae', 'genus', 'Centroceras', '縱胞藻屬'),
  ('algae', 'genus', 'Ceratodictyon', '伴綿藻屬'),
  ('algae', 'genus', 'Chaetomorpha', '硬毛藻屬'),
  ('algae', 'genus', 'Champia', '環節藻屬'),
  ('algae', 'genus', 'Chondracanthus', '軟刺藻屬'),
  ('algae', 'genus', 'Chondria', '軟骨藻屬'),
  ('algae', 'genus', 'Chondrophycus', '軟骨凹頂藻屬'),
  ('algae', 'genus', 'Chroodactylon', '色指藻屬'),
  ('algae', 'genus', 'Cladophora', '剛毛藻屬'),
  ('algae', 'genus', 'Codium', '松藻屬'),
  ('algae', 'genus', 'Colaconema', '寄絲藻屬'),
  ('algae', 'genus', 'Colpomenia', '囊藻屬'),
  ('algae', 'genus', 'Corallina', '珊瑚藻屬'),
  ('algae', 'genus', 'Dermonema', '皮絲藻屬'),
  ('algae', 'genus', 'Dictyopteris', '網翼藻屬'),
  ('algae', 'genus', 'Dictyosphaeria', '網球藻屬'),
  ('algae', 'genus', 'Dictyota', '網地藻屬'),
  ('algae', 'genus', 'Ectocarpus', '水雲屬'),
  ('algae', 'genus', 'Elachista', '短毛藻屬'),
  ('algae', 'genus', 'Erythrocladia', '紅枝藻屬'),
  ('algae', 'genus', 'Erythrotrichia', '星絲藻屬'),
  ('algae', 'genus', 'Feldmannia', '費氏藻屬'),
  ('algae', 'genus', 'Galaxaura', '乳節藻屬'),
  ('algae', 'genus', 'Gelidium', '石花菜屬'),
  ('algae', 'genus', 'Gloiopeltis', '海蘿屬'),
  ('algae', 'genus', 'Gloiosiphonia', '黏管藻屬'),
  ('algae', 'genus', 'Gracilaria', '江蘺屬'),
  ('algae', 'genus', 'Grateloupia', '蜈蚣藻屬'),
  ('algae', 'genus', 'Herposiphonia', '爬管藻屬'),
  ('algae', 'genus', 'Hildenbrandia', '胭脂藻屬'),
  ('algae', 'genus', 'Hincksia', '褐茸藻屬'),
  ('algae', 'genus', 'Hydroclathrus', '網胰藻屬'),
  ('algae', 'genus', 'Hypnea', '沙菜屬'),
  ('algae', 'genus', 'Ishige', '鐵釘菜屬'),
  ('algae', 'genus', 'Jania', '叉珊藻屬'),
  ('algae', 'genus', 'Laurencia', '凹頂藻屬'),
  ('algae', 'genus', 'Leveillea', '海蘚藻屬'),
  ('algae', 'genus', 'Lobophora', '匍扇藻屬'),
  ('algae', 'genus', 'Monostroma', '礁膜屬'),
  ('algae', 'genus', 'Myagropsis', '囊鏈藻屬'),
  ('algae', 'genus', 'Nemalion', '海索麵屬'),
  ('algae', 'genus', 'Neomeris', '蠕藻屬'),
  ('algae', 'genus', 'Padina', '團扇藻屬'),
  ('algae', 'genus', 'Petalonia', '幅葉藻屬'),
  ('algae', 'genus', 'Petrospongium', '石棉藻屬'),
  ('algae', 'genus', 'Peyssonnelia', '耳殼藻屬'),
  ('algae', 'genus', 'Phyllodictyon', '葉網藻屬'),
  ('algae', 'genus', 'Plocamium', '海頭紅屬'),
  ('algae', 'genus', 'Pneophyllum', '呼葉藻屬'),
  ('algae', 'genus', 'Polysiphonia', '多管藻屬'),
  ('algae', 'genus', 'Pterocladiella', '擬雞毛菜屬'),
  ('algae', 'genus', 'Ralfsia', '褐殼藻屬'),
  ('algae', 'genus', 'Rhizoclonium', '根枝藻屬'),
  ('algae', 'genus', 'Rhodymenia', '紅皮藻屬'),
  ('algae', 'genus', 'Sahlingia', '沙哈林藻屬'),
  ('algae', 'genus', 'Sargassum', '馬尾藻屬'),
  ('algae', 'genus', 'Schizymenia', '裂膜藻屬'),
  ('algae', 'genus', 'Scinaia', '鮮奈藻屬'),
  ('algae', 'genus', 'Scytosiphon', '萱藻屬'),
  ('algae', 'genus', 'Sebdenia', '黏滑藻屬'),
  ('algae', 'genus', 'Silvetia', '鹿角菜屬'),
  ('algae', 'genus', 'Spatoglossum', '褐舌藻屬'),
  ('algae', 'genus', 'Sphacelaria', '黑頂藻屬'),
  ('algae', 'genus', 'Spyridia', '籃子藻屬'),
  ('algae', 'genus', 'Stylonema', '莖絲藻屬'),
  ('algae', 'genus', 'Taenioma', '綬帶藻屬'),
  ('algae', 'genus', 'Tricleocarpa', '果胞藻屬'),
  ('algae', 'genus', 'Turbinaria', '喇叭藻屬'),
  ('algae', 'genus', 'Ulothrix', '絲藻屬'),
  ('algae', 'genus', 'Ulva', '石蓴屬'),
  ('algae', 'genus', 'Ulvella', '笠帽藻屬'),
  ('algae', 'genus', 'Valoniopsis', '指枝藻屬'),
  ('algae', 'genus', 'Wurdemannia', '層孢藻屬'),
  ('algae', 'genus', 'Zonaria', '圈扇藻屬')
ON CONFLICT (rank, taxa_type, name_eng) DO UPDATE SET
  name_chi = EXCLUDED.name_chi;

COMMIT;
