-- ============================================================
-- Migration: 202701020004_insert_bird_genus_taxonomy_mappings.sql
-- Description: 補充 taxa_group = 'Bird' 在 public.taxonomy_mappings 中
--              缺少中文名的 309 個屬（genus）對照（採用中國內地官方譯名，繁體字書寫）
-- ============================================================

INSERT INTO public.taxonomy_mappings (taxa_type, rank, name_eng, name_chi)
VALUES
  -- 鷹形目 Accipitriformes / 鷹科 Accipitridae
  ('fauna', 'genus', 'Aegypius', '禿鷲屬'),           -- 禿鷲
  ('fauna', 'genus', 'Aquila', '鵰屬'),               -- 白腹隼鵰、白肩鵰、草原鵰
  ('fauna', 'genus', 'Astur', '蒼鷹屬'),              -- 蒼鷹
  ('fauna', 'genus', 'Aviceda', '鵑隼屬'),            -- 褐冠鵑隼、黑冠鵑隼
  ('fauna', 'genus', 'Butastur', '鵟鷹屬'),           -- 灰臉鵟鷹
  ('fauna', 'genus', 'Buteo', '鵟屬'),                -- 普通鵟
  ('fauna', 'genus', 'Circaetus', '短趾鵰屬'),        -- 短趾鵰
  ('fauna', 'genus', 'Circus', '鷂屬'),               -- 白頭鷂、白尾鷂、鵲鷂
  ('fauna', 'genus', 'Clanga', '烏鵰屬'),             -- 烏鵰
  ('fauna', 'genus', 'Elanus', '黑翅鳶屬'),           -- 黑翅鳶
  ('fauna', 'genus', 'Haliastur', '栗鳶屬'),          -- 栗鳶
  ('fauna', 'genus', 'Hieraaetus', '隼鵰屬'),         -- 靴隼鵰
  ('fauna', 'genus', 'Ictinaetus', '林鵰屬'),         -- 林鵰
  ('fauna', 'genus', 'Lophospiza', '鳳頭鷹屬'),       -- 鳳頭鷹
  ('fauna', 'genus', 'Milvus', '鳶屬'),               -- 黑鳶
  ('fauna', 'genus', 'Nisaetus', '鷹鵰屬'),           -- 鷹鵰
  ('fauna', 'genus', 'Pernis', '蜂鷹屬'),             -- 鳳頭蜂鷹
  ('fauna', 'genus', 'Spilornis', '蛇鵰屬'),          -- 蛇鵰
  ('fauna', 'genus', 'Tachyspiza', '松雀鷹屬'),       -- 褐耳鷹、日本松雀鷹、赤腹鷹
  -- 鷹形目 Accipitriformes / 鶚科 Pandionidae
  ('fauna', 'genus', 'Pandion', '鶚屬'),              -- 鶚

  -- 雁形目 Anseriformes / 鴨科 Anatidae
  ('fauna', 'genus', 'Aix', '鴛鴦屬'),                -- 鴛鴦、林鴛鴦
  ('fauna', 'genus', 'Anas', '鴨屬'),                 -- 針尾鴨、綠翅鴨
  ('fauna', 'genus', 'Anser', '雁屬'),                -- 白額雁、灰雁、鴻雁
  ('fauna', 'genus', 'Aythya', '潛鴨屬'),             -- 青頭潛鴨、紅頭潛鴨、鳳頭潛鴨
  ('fauna', 'genus', 'Bucephala', '鵲鴨屬'),          -- 鵲鴨
  ('fauna', 'genus', 'Cygnus', '天鵝屬'),             -- 黑天鵝、大天鵝
  ('fauna', 'genus', 'Dendrocygna', '樹鴨屬'),        -- 栗樹鴨
  ('fauna', 'genus', 'Mareca', '赤頸鴨屬'),           -- 綠眉鴨、羅紋鴨、赤頸鴨、赤膀鴨
  ('fauna', 'genus', 'Melanitta', '海番鴨屬'),        -- 黑海番鴨、絲絨海番鴨
  ('fauna', 'genus', 'Mergellus', '白秋沙鴨屬'),      -- 白秋沙鴨
  ('fauna', 'genus', 'Mergus', '秋沙鴨屬'),           -- 紅胸秋沙鴨、中華秋沙鴨
  ('fauna', 'genus', 'Netta', '狹嘴潛鴨屬'),          -- 赤嘴潛鴨
  ('fauna', 'genus', 'Nettapus', '棉鳧屬'),           -- 棉鳧
  ('fauna', 'genus', 'Sibirionetta', '花臉鴨屬'),     -- 花臉鴨
  ('fauna', 'genus', 'Spatula', '琵嘴鴨屬'),          -- 琵嘴鴨、白眉鴨
  ('fauna', 'genus', 'Tadorna', '麻鴨屬'),            -- 赤麻鴨、翹鼻麻鴨

  -- 雨燕目 Apodiformes / 雨燕科 Apodidae
  ('fauna', 'genus', 'Aerodramus', '金絲燕屬'),       -- 短嘴金絲燕
  ('fauna', 'genus', 'Apus', '雨燕屬'),               -- 普通雨燕、小白腰雨燕、白腰雨燕
  ('fauna', 'genus', 'Hirundapus', '針尾雨燕屬'),     -- 白喉針尾雨燕、灰喉針尾雨燕

  -- 夜鷹目 Caprimulgiformes / 夜鷹科 Caprimulgidae
  ('fauna', 'genus', 'Caprimulgus', '夜鷹屬'),        -- 林夜鷹、普通夜鷹

  -- 鴴形目 Charadriiformes / 海雀科 Alcidae
  ('fauna', 'genus', 'Synthliboramphus', '扁嘴海雀屬'), -- 扁嘴海雀、冠海雀
  -- 鴴形目 / 石鴴科 Burhinidae
  ('fauna', 'genus', 'Esacus', '大石鴴屬'),           -- 大石鴴
  -- 鴴形目 / 鴴科 Charadriidae
  ('fauna', 'genus', 'Anarhynchus', '彎嘴鴴屬'),      -- 環頸鴴、青藏沙鴴
  ('fauna', 'genus', 'Charadrius', '鴴屬'),           -- 金眶鴴、劍鴴、長嘴鴴
  ('fauna', 'genus', 'Pluvialis', '金斑鴴屬'),        -- 歐金鴴、太平洋金斑鴴、灰斑鴴
  -- 鴴形目 / 燕鴴科 Glareolidae
  ('fauna', 'genus', 'Glareola', '燕鴴屬'),           -- 灰燕鴴、普通燕鴴
  -- 鴴形目 / 蠣鷸科 Haematopodidae
  ('fauna', 'genus', 'Haematopus', '蠣鷸屬'),         -- 蠣鷸
  -- 鴴形目 / 水雉科 Jacanidae
  ('fauna', 'genus', 'Hydrophasianus', '水雉屬'),     -- 水雉
  -- 鴴形目 / 鷗科 Laridae
  ('fauna', 'genus', 'Anous', '玄燕鷗屬'),            -- 玄燕鷗、白頂玄燕鷗
  ('fauna', 'genus', 'Chlidonias', '浮鷗屬'),         -- 鬚浮鷗、白翅浮鷗
  ('fauna', 'genus', 'Chroicocephalus', '棕頭鷗屬'),  -- 棕頭鷗、細嘴鷗、紅嘴鷗
  ('fauna', 'genus', 'Gelochelidon', '噪鷗屬'),       -- 鷗嘴噪鷗
  ('fauna', 'genus', 'Hydrocoloeus', '小鷗屬'),       -- 小鷗
  ('fauna', 'genus', 'Hydroprogne', '巨燕鷗屬'),      -- 紅嘴巨燕鷗
  ('fauna', 'genus', 'Ichthyaetus', '漁鷗屬'),        -- 漁鷗、遺鷗
  ('fauna', 'genus', 'Larus', '鷗屬'),                -- 普通海鷗、黑尾鷗
  ('fauna', 'genus', 'Leucophaeus', '笑鷗屬'),        -- 弗氏鷗
  ('fauna', 'genus', 'Onychoprion', '烏燕鷗屬'),      -- 白腰燕鷗、褐翅燕鷗、烏燕鷗
  ('fauna', 'genus', 'Rissa', '三趾鷗屬'),            -- 三趾鷗
  ('fauna', 'genus', 'Saundersilarus', '黑嘴鷗屬'),   -- 黑嘴鷗
  ('fauna', 'genus', 'Sterna', '燕鷗屬'),             -- 粉紅燕鷗、普通燕鷗、黑枕燕鷗
  ('fauna', 'genus', 'Sternula', '小燕鷗屬'),         -- 白額燕鷗
  -- 鴴形目 / 反嘴鷸科 Recurvirostridae
  ('fauna', 'genus', 'Himantopus', '長腳鷸屬'),       -- 黑翅長腳鷸
  ('fauna', 'genus', 'Recurvirostra', '反嘴鷸屬'),    -- 反嘴鷸
  -- 鴴形目 / 彩鷸科 Rostratulidae
  ('fauna', 'genus', 'Rostratula', '彩鷸屬'),         -- 彩鷸
  -- 鴴形目 / 鷸科 Scolopacidae
  ('fauna', 'genus', 'Actitis', '磯鷸屬'),            -- 磯鷸
  ('fauna', 'genus', 'Arenaria', '翻石鷸屬'),         -- 翻石鷸
  ('fauna', 'genus', 'Calidris', '濱鷸屬'),           -- 尖尾濱鷸、三趾濱鷸、黑腹濱鷸
  ('fauna', 'genus', 'Gallinago', '沙錐屬'),          -- 扇尾沙錐、拉氏沙錐、大沙錐
  ('fauna', 'genus', 'Limnodromus', '半蹼鷸屬'),      -- 長嘴鷸、半蹼鷸
  ('fauna', 'genus', 'Limosa', '塍鷸屬'),             -- 斑尾塍鷸、黑尾塍鷸
  ('fauna', 'genus', 'Numenius', '杓鷸屬'),           -- 白腰杓鷸、紅腰杓鷸、小杓鷸
  ('fauna', 'genus', 'Phalaropus', '瓣蹼鷸屬'),       -- 灰瓣蹼鷸、紅頸瓣蹼鷸
  ('fauna', 'genus', 'Scolopax', '丘鷸屬'),           -- 丘鷸
  -- 鴴形目 / 賊鷗科 Stercorariidae
  ('fauna', 'genus', 'Stercorarius', '賊鷗屬'),       -- 長尾賊鷗、短尾賊鷗

  -- 鸛形目 Ciconiiformes / 鸛科 Ciconiidae
  ('fauna', 'genus', 'Anastomus', '鉗嘴鸛屬'),        -- 鉗嘴鸛
  ('fauna', 'genus', 'Ciconia', '鸛屬'),              -- 東方白鸛、黑鸛

  -- 鴿形目 Columbiformes / 鳩鴿科 Columbidae
  ('fauna', 'genus', 'Chalcophaps', '金鳩屬'),        -- 綠翅金鳩
  ('fauna', 'genus', 'Columba', '鴿屬'),              -- 原鴿
  ('fauna', 'genus', 'Geopelia', '姬地鳩屬'),         -- 姬地鳩、斑肩姬地鳩、斑姬地鳩
  ('fauna', 'genus', 'Macropygia', '鵑鳩屬'),         -- 斑尾鵑鳩
  ('fauna', 'genus', 'Ptilinopus', '果鳩屬'),         -- 黑頦果鳩
  ('fauna', 'genus', 'Spilopelia', '副斑鳩屬'),       -- 珠頸斑鳩
  ('fauna', 'genus', 'Streptopelia', '斑鳩屬'),       -- 灰斑鳩、山斑鳩、火斑鳩

  -- 佛法僧目 Coraciiformes / 翠鳥科 Alcedinidae
  ('fauna', 'genus', 'Alcedo', '翠鳥屬'),             -- 普通翠鳥
  ('fauna', 'genus', 'Ceryle', '斑魚狗屬'),           -- 斑魚狗
  ('fauna', 'genus', 'Ceyx', '三趾翠鳥屬'),           -- 三趾翠鳥
  ('fauna', 'genus', 'Dacelo', '笑翠鳥屬'),           -- 笑翠鳥
  ('fauna', 'genus', 'Halcyon', '翡翠屬'),            -- 赤翡翠、藍翡翠、白胸翡翠
  ('fauna', 'genus', 'Megaceryle', '魚狗屬'),         -- 冠魚狗
  -- 佛法僧目 / 佛法僧科 Coraciidae
  ('fauna', 'genus', 'Coracias', '佛法僧屬'),         -- 藍胸佛法僧
  ('fauna', 'genus', 'Eurystomus', '三寶鳥屬'),       -- 三寶鳥
  -- 佛法僧目 / 蜂虎科 Meropidae
  ('fauna', 'genus', 'Merops', '蜂虎屬'),             -- 栗喉蜂虎、藍喉蜂虎

  -- 鵑形目 Cuculiformes / 杜鵑科 Cuculidae
  ('fauna', 'genus', 'Cacomantis', '八聲杜鵑屬'),     -- 八聲杜鵑
  ('fauna', 'genus', 'Centropus', '鴉鵑屬'),          -- 小鴉鵑、褐翅鴉鵑
  ('fauna', 'genus', 'Chrysococcyx', '金鵑屬'),       -- 翠金鵑
  ('fauna', 'genus', 'Clamator', '鳳頭鵑屬'),         -- 紅翅鳳頭鵑、斑翅鳳頭鵑
  ('fauna', 'genus', 'Cuculus', '杜鵑屬'),            -- 大杜鵑、四聲杜鵑、東方中杜鵑
  ('fauna', 'genus', 'Eudynamys', '噪鵑屬'),          -- 噪鵑
  ('fauna', 'genus', 'Hierococcyx', '鷹鵑屬'),        -- 北鷹鵑、霍氏鷹鵑、鷹鵑
  ('fauna', 'genus', 'Phaenicophaeus', '地鵑屬'),     -- 綠嘴地鵑
  ('fauna', 'genus', 'Surniculus', '烏鵑屬'),         -- 烏鵑

  -- 隼形目 Falconiformes / 隼科 Falconidae
  ('fauna', 'genus', 'Falco', '隼屬'),                -- 阿穆爾隼、遊隼、燕隼、紅隼

  -- 雞形目 Galliformes / 雉科 Phasianidae
  ('fauna', 'genus', 'Alectoris', '石雞屬'),          -- 石雞
  ('fauna', 'genus', 'Bambusicola', '竹雞屬'),        -- 灰胸竹雞
  ('fauna', 'genus', 'Coturnix', '鵪鶉屬'),           -- 鵪鶉
  ('fauna', 'genus', 'Francolinus', '鷓鴣屬'),        -- 中華鷓鴣
  ('fauna', 'genus', 'Lophura', '鷴屬'),              -- 白鷴
  ('fauna', 'genus', 'Phasianus', '雉屬'),            -- 環頸雉

  -- 潛鳥目 Gaviiformes / 潛鳥科 Gaviidae
  ('fauna', 'genus', 'Gavia', '潛鳥屬'),              -- 黃嘴潛鳥、太平洋潛鳥、紅喉潛鳥

  -- 鶴形目 Gruiformes / 鶴科 Gruidae
  ('fauna', 'genus', 'Grus', '鶴屬'),                 -- 灰鶴、白頭鶴
  ('fauna', 'genus', 'Leucogeranus', '白鶴屬'),       -- 白鶴
  -- 鶴形目 / 秧雞科 Rallidae
  ('fauna', 'genus', 'Amaurornis', '苦惡鳥屬'),       -- 白胸苦惡鳥
  ('fauna', 'genus', 'Fulica', '骨頂雞屬'),           -- 白骨頂
  ('fauna', 'genus', 'Gallicrex', '董雞屬'),          -- 董雞
  ('fauna', 'genus', 'Gallinula', '黑水雞屬'),        -- 黑水雞
  ('fauna', 'genus', 'Lewinia', '棕胸秧雞屬'),        -- 灰胸秧雞
  ('fauna', 'genus', 'Poliolimnas', '白眉田雞屬'),    -- 白眉田雞
  ('fauna', 'genus', 'Porphyrio', '紫水雞屬'),        -- 紫水雞
  ('fauna', 'genus', 'Rallina', '斑秧雞屬'),          -- 灰腳秧雞
  ('fauna', 'genus', 'Rallus', '秧雞屬'),             -- 西方秧雞、普通秧雞

  -- 雀形目 Passeriformes / 葦鶯科 Acrocephalidae
  ('fauna', 'genus', 'Arundinax', '厚嘴葦鶯屬'),      -- 厚嘴葦鶯
  ('fauna', 'genus', 'Iduna', '靴籬鶯屬'),            -- 靴籬鶯、賽氏籬鶯
  -- 雀形目 / 長尾山雀科 Aegithalidae
  ('fauna', 'genus', 'Aegithalos', '長尾山雀屬'),     -- 銀喉長尾山雀、紅頭長尾山雀
  -- 雀形目 / 百靈科 Alaudidae
  ('fauna', 'genus', 'Alauda', '雲雀屬'),             -- 雲雀、小雲雀、白翅百靈
  ('fauna', 'genus', 'Alaudala', '小短趾百靈屬'),     -- 亞洲短趾百靈
  ('fauna', 'genus', 'Calandrella', '短趾百靈屬'),    -- 蒙古短趾百靈
  ('fauna', 'genus', 'Eremophila', '角百靈屬'),       -- 角百靈
  ('fauna', 'genus', 'Galerida', '鳳頭百靈屬'),       -- 鳳頭百靈
  ('fauna', 'genus', 'Melanocorypha', '百靈屬'),      -- 蒙古百靈
  ('fauna', 'genus', 'Mirafra', '歌百靈屬'),          -- 歌百靈
  -- 雀形目 / 燕鵙科 Artamidae
  ('fauna', 'genus', 'Artamus', '燕鵙屬'),            -- 灰燕鵙
  -- 雀形目 / 太平鳥科 Bombycillidae
  ('fauna', 'genus', 'Bombycilla', '太平鳥屬'),       -- 太平鳥、小太平鳥
  -- 雀形目 / 鐵爪鵐科 Calcariidae
  ('fauna', 'genus', 'Calcarius', '鐵爪鵐屬'),        -- 鐵爪鵐
  -- 雀形目 / 鵑鵙科 Campephagidae
  ('fauna', 'genus', 'Coracina', '鵑鵙屬'),           -- 大鵑鵙
  ('fauna', 'genus', 'Lalage', '鳴鵑鵙屬'),           -- 暗灰鵑鵙
  ('fauna', 'genus', 'Pericrocotus', '山椒鳥屬'),     -- 小灰山椒鳥、灰山椒鳥
  -- 雀形目 / 樹鶯科 Cettiidae
  ('fauna', 'genus', 'Hemitesia', '淡腳樹鶯屬'),      -- 淡腳樹鶯
  ('fauna', 'genus', 'Horornis', '山樹鶯屬'),         -- 遠東樹鶯、強腳樹鶯
  ('fauna', 'genus', 'Phyllergates', '擬縫葉鶯屬'),   -- 金頭擬縫葉鶯
  -- 雀形目 / 葉鵯科 Chloropseidae
  ('fauna', 'genus', 'Chloropsis', '葉鵯屬'),         -- 金額葉鵯、橙腹葉鵯
  -- 雀形目 / 扇尾鶯科 Cisticolidae
  ('fauna', 'genus', 'Cisticola', '扇尾鶯屬'),        -- 金頭扇尾鶯、棕扇尾鶯
  ('fauna', 'genus', 'Orthotomus', '縫葉鶯屬'),       -- 長尾縫葉鶯
  ('fauna', 'genus', 'Prinia', '鷦鶯屬'),             -- 黃腹山鷦鶯、純色山鷦鶯
  -- 雀形目 / 鴉科 Corvidae
  ('fauna', 'genus', 'Cissa', '綠鵲屬'),              -- 印支綠鵲
  ('fauna', 'genus', 'Coloeus', '寒鴉屬'),            -- 達烏里寒鴉
  ('fauna', 'genus', 'Corvus', '鴉屬'),               -- 小嘴烏鴉、禿鼻烏鴉、大嘴烏鴉
  ('fauna', 'genus', 'Crypsirina', '盤尾樹鵲屬'),     -- 盤尾樹鵲
  ('fauna', 'genus', 'Cyanocorax', '藍鴉屬'),         -- 綠藍鴉
  ('fauna', 'genus', 'Cyanopica', '灰喜鵲屬'),        -- 灰喜鵲
  ('fauna', 'genus', 'Dendrocitta', '樹鵲屬'),        -- 灰樹鵲
  ('fauna', 'genus', 'Garrulus', '松鴉屬'),           -- 松鴉
  ('fauna', 'genus', 'Pica', '喜鵲屬'),               -- 喜鵲
  -- 雀形目 / 啄花鳥科 Dicaeidae
  ('fauna', 'genus', 'Dicaeum', '啄花鳥屬'),          -- 朱背啄花鳥、紅胸啄花鳥、純色啄花鳥
  -- 雀形目 / 卷尾科 Dicruridae
  ('fauna', 'genus', 'Dicrurus', '卷尾屬'),           -- 鴉嘴卷尾、髮冠卷尾、灰卷尾
  -- 雀形目 / 鵐科 Emberizidae
  ('fauna', 'genus', 'Emberiza', '鵐屬'),             -- 黃胸鵐、褐頭鵐、灰頸鵐
  -- 雀形目 / 梅花雀科 Estrildidae
  ('fauna', 'genus', 'Amandava', '紅梅花雀屬'),       -- 紅梅花雀
  ('fauna', 'genus', 'Estrilda', '梅花雀屬'),         -- 橙頰梅花雀、黑腰梅花雀
  ('fauna', 'genus', 'Lonchura', '文鳥屬'),           -- 栗腹文鳥、白頭文鳥、黑頭文鳥
  ('fauna', 'genus', 'Padda', '禾雀屬'),              -- 禾雀
  -- 雀形目 / 燕雀科 Fringillidae
  ('fauna', 'genus', 'Carduelis', '金翅雀屬'),        -- 紅額金翅雀
  ('fauna', 'genus', 'Carpodacus', '朱雀屬'),         -- 普通朱雀、北朱雀
  ('fauna', 'genus', 'Chloris', '綠金翅雀屬'),        -- 金翅雀
  ('fauna', 'genus', 'Coccothraustes', '錫嘴雀屬'),   -- 錫嘴雀
  ('fauna', 'genus', 'Crithagra', '絲雀屬'),          -- 白腰絲雀、黃額絲雀
  ('fauna', 'genus', 'Eophona', '蠟嘴雀屬'),          -- 黑尾蠟嘴雀、黑頭蠟嘴雀
  ('fauna', 'genus', 'Fringilla', '燕雀屬'),          -- 燕雀
  ('fauna', 'genus', 'Linaria', '朱頂雀屬'),          -- 黃嘴朱頂雀
  ('fauna', 'genus', 'Spinus', '黃雀屬'),             -- 黃雀
  -- 雀形目 / 燕科 Hirundinidae
  ('fauna', 'genus', 'Cecropis', '金腰燕屬'),         -- 金腰燕
  ('fauna', 'genus', 'Delichon', '毛腳燕屬'),         -- 煙腹毛腳燕、白腹毛腳燕
  ('fauna', 'genus', 'Hirundo', '燕屬'),              -- 洋燕、家燕
  ('fauna', 'genus', 'Riparia', '沙燕屬'),            -- 灰喉沙燕、崖沙燕
  -- 雀形目 / 和平鳥科 Irenidae
  ('fauna', 'genus', 'Irena', '和平鳥屬'),            -- 和平鳥
  -- 雀形目 / 伯勞科 Laniidae
  ('fauna', 'genus', 'Lanius', '伯勞屬'),             -- 牛頭伯勞、紅背伯勞、栗背伯勞
  -- 雀形目 / 噪鶥科 Leiothrichidae
  ('fauna', 'genus', 'Alcippe', '雀鶥屬'),            -- 黑眉雀鶥
  ('fauna', 'genus', 'Garrulax', '噪鶥屬'),           -- 畫眉、小黑領噪鶥
  ('fauna', 'genus', 'Ianthocincla', '藍噪鶥屬'),     -- 灰翅噪鶥
  ('fauna', 'genus', 'Leiothrix', '相思鳥屬'),        -- 銀耳相思鳥、紅嘴相思鳥
  ('fauna', 'genus', 'Liocichla', '藪鶥屬'),          -- 紅翅藪鶥
  ('fauna', 'genus', 'Minla', '希鶥屬'),              -- 火尾希鶥
  ('fauna', 'genus', 'Pterorhinus', '白喉噪鶥屬'),    -- 白喉噪鶥、黑喉噪鶥
  -- 雀形目 / 蝗鶯科 Locustellidae
  ('fauna', 'genus', 'Helopsaltes', '小蝗鶯屬'),      -- 小蝗鶯、北蝗鶯、史氏蝗鶯
  ('fauna', 'genus', 'Locustella', '蝗鶯屬'),         -- 北短翅蝗鶯、矛斑蝗鶯
  -- 雀形目 / 吸蜜鳥科 Meliphagidae
  ('fauna', 'genus', 'Entomyzon', '藍臉吸蜜鳥屬'),    -- 藍臉吸蜜鳥
  -- 雀形目 / 王鶲科 Monarchidae
  ('fauna', 'genus', 'Hypothymis', '黑枕王鶲屬'),     -- 黑枕王鶲
  -- 雀形目 / 鶺鴒科 Motacillidae
  ('fauna', 'genus', 'Anthus', '鷚屬'),               -- 紅喉鷚、布氏鷚、北鷚
  ('fauna', 'genus', 'Dendronanthus', '山鶺鴒屬'),    -- 山鶺鴒
  ('fauna', 'genus', 'Motacilla', '鶺鴒屬'),          -- 白鶺鴒、灰鶺鴒、黃頭鶺鴒
  -- 雀形目 / 鶲科 Muscicapidae
  ('fauna', 'genus', 'Brachypteryx', '短翅鶇屬'),     -- 白喉短翅鶇
  ('fauna', 'genus', 'Calliope', '紅喉歌鴝屬'),       -- 紅喉歌鴝
  ('fauna', 'genus', 'Copsychus', '鵲鴝屬'),          -- 白腰鵲鴝、鵲鴝
  ('fauna', 'genus', 'Cyanoptila', '白腹藍鶲屬'),     -- 琉璃藍鶲、白腹藍鶲
  ('fauna', 'genus', 'Cyornis', '藍仙鶲屬'),          -- 白喉林鶲、中華仙鶲、海南藍仙鶲
  ('fauna', 'genus', 'Enicurus', '燕尾屬'),           -- 灰背燕尾
  ('fauna', 'genus', 'Eumyias', '銅藍鶲屬'),          -- 銅藍鶲
  ('fauna', 'genus', 'Ficedula', '姬鶲屬'),           -- 紅喉姬鶲、綠背姬鶲、銹胸藍姬鶲
  ('fauna', 'genus', 'Larvivora', '歌鴝屬'),          -- 日本歌鴝、藍歌鴝、紅尾歌鴝
  ('fauna', 'genus', 'Luscinia', '夜鶯屬'),           -- 藍喉歌鴝
  ('fauna', 'genus', 'Monticola', '磯鶇屬'),          -- 白喉磯鶇、栗腹磯鶇、藍磯鶇
  ('fauna', 'genus', 'Muscicapa', '鶲屬'),            -- 北灰鶲、棕尾褐鶲、灰紋鶲
  ('fauna', 'genus', 'Myiomela', '地鴝屬'),           -- 白尾藍地鴝
  ('fauna', 'genus', 'Myophonus', '嘯鶇屬'),          -- 紫嘯鶇
  ('fauna', 'genus', 'Niltava', '仙鶲屬'),            -- 棕腹大仙鶲、小仙鶲、棕腹藍仙鶲
  ('fauna', 'genus', 'Oenanthe', '䳭屬'),             -- 漠䳭、白頂䳭
  ('fauna', 'genus', 'Phoenicurus', '紅尾鴝屬'),      -- 北紅尾鴝、藍額紅尾鴝
  ('fauna', 'genus', 'Saxicola', '石䳭屬'),           -- 白斑黑石䳭、灰林䳭、東亞石䳭
  -- 雀形目 / 太陽鳥科 Nectariniidae
  ('fauna', 'genus', 'Aethopyga', '太陽鳥屬'),        -- 叉尾太陽鳥、藍喉太陽鳥
  ('fauna', 'genus', 'Chalcoparia', '直嘴太陽鳥屬'),  -- 紫頰直嘴太陽鳥
  ('fauna', 'genus', 'Cinnyris', '花蜜鳥屬'),         -- 黃腹花蜜鳥
  -- 雀形目 / 黃鸝科 Oriolidae
  ('fauna', 'genus', 'Oriolus', '黃鸝屬'),            -- 黑枕黃鸝、鵲色鸝、朱鸝
  -- 雀形目 / 文鬚雀科 Panuridae
  ('fauna', 'genus', 'Panurus', '文鬚雀屬'),          -- 文鬚雀
  -- 雀形目 / 鴉雀科 Paradoxornithidae
  ('fauna', 'genus', 'Chrysomma', '金眼鶥雀屬'),      -- 金眼鶥雀
  ('fauna', 'genus', 'Paradoxornis', '鴉雀屬'),       -- 灰頭鴉雀、點胸鴉雀
  ('fauna', 'genus', 'Suthora', '金色鴉雀屬'),        -- 灰喉鴉雀、棕頭鴉雀
  -- 雀形目 / 山雀科 Paridae
  ('fauna', 'genus', 'Cephalopyrus', '火冠雀屬'),     -- 火冠雀
  ('fauna', 'genus', 'Machlolophus', '黃山雀屬'),     -- 黃頰山雀
  ('fauna', 'genus', 'Pardaliparus', '黃腹山雀屬'),   -- 黃腹山雀
  ('fauna', 'genus', 'Parus', '山雀屬'),              -- 蒼背山雀、綠背山雀
  ('fauna', 'genus', 'Periparus', '煤山雀屬'),        -- 煤山雀
  ('fauna', 'genus', 'Poecile', '高山山雀屬'),        -- 沼澤山雀
  ('fauna', 'genus', 'Sittiparus', '赤腹山雀屬'),     -- 雜色山雀
  -- 雀形目 / 雀科 Passeridae
  ('fauna', 'genus', 'Passer', '麻雀屬'),             -- 山麻雀、家麻雀、黑胸麻雀
  -- 雀形目 / 幽鶥科 Pellorneidae
  ('fauna', 'genus', 'Graminicola', '草鶥屬'),        -- 中華草鶥
  -- 雀形目 / 柳鶯科 Phylloscopidae
  ('fauna', 'genus', 'Phylloscopus', '柳鶯屬'),       -- 棕眉柳鶯、極北柳鶯
  -- 雀形目 / 八色鶇科 Pittidae
  ('fauna', 'genus', 'Pitta', '八色鶇屬'),            -- 藍翅八色鶇、仙八色鶇
  -- 雀形目 / 織布鳥科 Ploceidae
  ('fauna', 'genus', 'Euplectes', '巧織雀屬'),        -- 黃頂巧織雀、紅巧織雀
  ('fauna', 'genus', 'Ploceus', '織雀屬'),            -- 紋胸織雀、黃胸織雀
  -- 雀形目 / 鱗胸鷦鶥科 Pnoepygidae
  ('fauna', 'genus', 'Pnoepyga', '鱗胸鷦鶥屬'),       -- 小鱗胸鷦鶥
  -- 雀形目 / 鵯科 Pycnonotidae
  ('fauna', 'genus', 'Hemixos', '栗背短腳鵯屬'),      -- 栗背短腳鵯
  ('fauna', 'genus', 'Hypsipetes', '短腳鵯屬'),       -- 栗耳短腳鵯、黑短腳鵯
  ('fauna', 'genus', 'Ixos', '綠翅短腳鵯屬'),         -- 綠翅短腳鵯
  ('fauna', 'genus', 'Pycnonotus', '鵯屬'),           -- 白喉紅臀鵯、白眉黃臀鵯
  ('fauna', 'genus', 'Spizixos', '雀嘴鵯屬'),         -- 領雀嘴鵯
  -- 雀形目 / 戴菊科 Regulidae
  ('fauna', 'genus', 'Regulus', '戴菊屬'),            -- 戴菊
  -- 雀形目 / 攀雀科 Remizidae
  ('fauna', 'genus', 'Remiz', '攀雀屬'),              -- 中華攀雀
  -- 雀形目 / 扇尾鶲科 Rhipiduridae
  ('fauna', 'genus', 'Rhipidura', '扇尾鶲屬'),        -- 白喉扇尾鶲
  -- 雀形目 / 鳾科 Sittidae
  ('fauna', 'genus', 'Sitta', '鳾屬'),                -- 普通鳾、絨額鳾
  -- 雀形目 / 仙鶲科 Stenostiridae
  ('fauna', 'genus', 'Culicicapa', '方尾鶲屬'),       -- 方尾鶲
  -- 雀形目 / 椋鳥科 Sturnidae
  ('fauna', 'genus', 'Agropsar', '北椋鳥屬'),         -- 栗頰椋鳥、北椋鳥
  ('fauna', 'genus', 'Aplonis', '輝椋鳥屬'),          -- 亞洲輝椋鳥
  ('fauna', 'genus', 'Gracula', '鷯哥屬'),            -- 鷯哥
  ('fauna', 'genus', 'Gracupica', '斑椋鳥屬'),        -- 斑椋鳥、黑領椋鳥
  ('fauna', 'genus', 'Lamprotornis', '麗椋鳥屬'),     -- 紫輝椋鳥、栗頭麗椋鳥
  ('fauna', 'genus', 'Pastor', '粉紅椋鳥屬'),         -- 粉紅椋鳥
  ('fauna', 'genus', 'Spodiopsar', '絲光椋鳥屬'),     -- 灰椋鳥、絲光椋鳥
  ('fauna', 'genus', 'Sturnia', '亞洲椋鳥屬'),        -- 灰頭椋鳥、灰背椋鳥
  ('fauna', 'genus', 'Sturnus', '椋鳥屬'),            -- 紫翅椋鳥
  -- 雀形目 / 鶯鶥科 Sylviidae
  ('fauna', 'genus', 'Curruca', '鶯鶥屬'),            -- 白喉林鶯
  -- 雀形目 / 唐納雀科 Thraupidae
  ('fauna', 'genus', 'Paroaria', '蠟嘴鵐屬'),         -- 冠紅蠟嘴鵐
  -- 雀形目 / 鶥科 Timaliidae
  ('fauna', 'genus', 'Cyanoderma', '藍膚鶥屬'),       -- 金頭穗鶥、紅頭穗鶥
  ('fauna', 'genus', 'Pomatorhinus', '鉤嘴鶥屬'),     -- 棕頸鉤嘴鶥
  -- 雀形目 / 鶇科 Turdidae
  ('fauna', 'genus', 'Cochoa', '紫鶇屬'),             -- 紫寬嘴鶇
  ('fauna', 'genus', 'Geokichla', '地鶇屬'),          -- 橙頭地鶇、白眉地鶇
  -- 雀形目 / 鶯雀科 Vireonidae
  ('fauna', 'genus', 'Erpornis', '白腹鳳鶥屬'),       -- 白腹鳳鶥
  -- 雀形目 / 繡眼科 Zosteropidae
  ('fauna', 'genus', 'Parayuhina', '白領鳳鶥屬'),     -- 白領鳳鶥
  ('fauna', 'genus', 'Staphida', '栗鳳鶥屬'),         -- 栗頸鳳鶥

  -- 鵜形目 Pelecaniformes / 鷺科 Ardeidae
  ('fauna', 'genus', 'Ardea', '鷺屬'),                -- 大白鷺、蒼鷺、牛背鷺、中白鷺
  ('fauna', 'genus', 'Ardeola', '池鷺屬'),            -- 池鷺、爪哇池鷺
  ('fauna', 'genus', 'Botaurus', '麻鳽屬'),           -- 栗葦鳽、紫背葦鳽、黑鳽
  ('fauna', 'genus', 'Butorides', '綠鷺屬'),          -- 綠鷺
  ('fauna', 'genus', 'Egretta', '白鷺屬'),            -- 黃嘴白鷺、小白鷺、岩鷺
  ('fauna', 'genus', 'Gorsachius', '鳽屬'),           -- 栗鳽、黑冠鳽
  ('fauna', 'genus', 'Nycticorax', '夜鷺屬'),         -- 夜鷺
  -- 鵜形目 / 鵜鶘科 Pelecanidae
  ('fauna', 'genus', 'Pelecanus', '鵜鶘屬'),          -- 卷羽鵜鶘、白鵜鶘
  -- 鵜形目 / 䴉科 Threskiornithidae
  ('fauna', 'genus', 'Platalea', '琵鷺屬'),           -- 白琵鷺、黑臉琵鷺
  ('fauna', 'genus', 'Plegadis', '彩䴉屬'),           -- 彩䴉

  -- 鸏形目 Phaethontiformes / 鸏科 Phaethontidae
  ('fauna', 'genus', 'Phaethon', '鸏屬'),             -- 白尾鸏

  -- 鴷形目 Piciformes / 擬啄木鳥科 Megalaimidae
  ('fauna', 'genus', 'Psilopogon', '擬啄木鳥屬'),     -- 藍喉擬啄木鳥、黑眉擬啄木鳥、大擬啄木鳥
  -- 鴷形目 / 啄木鳥科 Picidae
  ('fauna', 'genus', 'Blythipicus', '栗啄木鳥屬'),    -- 黃嘴栗啄木鳥
  ('fauna', 'genus', 'Dendrocopos', '啄木鳥屬'),      -- 棕腹啄木鳥、大斑啄木鳥
  ('fauna', 'genus', 'Jynx', '蟻鴷屬'),               -- 蟻鴷
  ('fauna', 'genus', 'Micropternus', '棕啄木鳥屬'),   -- 栗啄木鳥
  ('fauna', 'genus', 'Picumnus', '姬啄木鳥屬'),       -- 斑姬啄木鳥
  ('fauna', 'genus', 'Picus', '綠啄木鳥屬'),          -- 灰頭綠啄木鳥

  -- 鸊鷉目 Podicipediformes / 鸊鷉科 Podicipedidae
  ('fauna', 'genus', 'Podiceps', '鸊鷉屬'),           -- 角鸊鷉、鳳頭鸊鷉、黑頸鸊鷉
  ('fauna', 'genus', 'Tachybaptus', '小鸊鷉屬'),      -- 小鸊鷉

  -- 鸌形目 Procellariiformes / 海燕科 Hydrobatidae
  ('fauna', 'genus', 'Hydrobates', '海燕屬'),         -- 黑叉尾海燕
  -- 鸌形目 / 鸌科 Procellariidae
  ('fauna', 'genus', 'Ardenna', '鸌屬'),              -- 淡足鸌、楔尾鸌、短尾鸌
  ('fauna', 'genus', 'Bulweria', '燕鸌屬'),           -- 褐燕鸌
  ('fauna', 'genus', 'Calonectris', '猛鸌屬'),        -- 白額鸌
  ('fauna', 'genus', 'Pterodroma', '圓尾鸌屬'),       -- 信使圓尾鸌

  -- 鸚形目 Psittaciformes / 鳳頭鸚鵡科 Cacatuidae
  ('fauna', 'genus', 'Cacatua', '鳳頭鸚鵡屬'),        -- 白鳳頭鸚鵡、戈氏鳳頭鸚鵡、橙冠鳳頭鸚鵡
  ('fauna', 'genus', 'Nymphicus', '雞尾鸚鵡屬'),      -- 雞尾鸚鵡
  ('fauna', 'genus', 'Probosciger', '棕樹鳳頭鸚鵡屬'), -- 棕樹鳳頭鸚鵡
  -- 鸚形目 / 鸚鵡科 Psittacidae
  ('fauna', 'genus', 'Amazona', '亞馬遜鸚鵡屬'),      -- 斑點鸚哥
  ('fauna', 'genus', 'Ara', '金剛鸚鵡屬'),            -- 小金剛鸚鵡
  ('fauna', 'genus', 'Aratinga', '錐尾鸚哥屬'),       -- 金黃鸚哥
  ('fauna', 'genus', 'Myiopsitta', '僧鸚鵡屬'),       -- 灰胸鸚哥
  ('fauna', 'genus', 'Psittacara', '卡拉錐尾鸚鵡屬'), -- 紅額鸚哥
  -- 鸚形目 / 舊世界鸚鵡科 Psittaculidae
  ('fauna', 'genus', 'Agapornis', '牡丹鸚鵡屬'),      -- 費氏牡丹鸚鵡、桃臉牡丹鸚鵡
  ('fauna', 'genus', 'Eclectus', '折衷鸚鵡屬'),       -- 紅脇綠鸚鵡
  ('fauna', 'genus', 'Eos', '紅吸蜜鸚鵡屬'),          -- 紅鸚鵡
  ('fauna', 'genus', 'Loriculus', '短尾鸚鵡屬'),      -- 短尾鸚鵡
  ('fauna', 'genus', 'Lorius', '噪吸蜜鸚鵡屬'),       -- 噪鸚鵡
  ('fauna', 'genus', 'Melopsittacus', '虎皮鸚鵡屬'),  -- 虎皮鸚鵡
  ('fauna', 'genus', 'Psittacula', '鸚鵡屬'),         -- 緋胸鸚鵡、大紫胸鸚鵡

  -- 鴞形目 Strigiformes / 鴟鴞科 Strigidae
  ('fauna', 'genus', 'Asio', '耳鴞屬'),               -- 短耳鴞
  ('fauna', 'genus', 'Bubo', '鵰鴞屬'),               -- 鵰鴞
  ('fauna', 'genus', 'Glaucidium', '鵂鶹屬'),         -- 斑頭鵂鶹
  ('fauna', 'genus', 'Ketupa', '漁鴞屬'),             -- 褐漁鴞
  ('fauna', 'genus', 'Ninox', '鷹鴞屬'),              -- 北鷹鴞
  ('fauna', 'genus', 'Otus', '角鴞屬'),               -- 琉球角鴞、領角鴞、黃嘴角鴞、紅角鴞
  ('fauna', 'genus', 'Strix', '林鴞屬'),              -- 褐林鴞
  ('fauna', 'genus', 'Taenioptynx', '領鵂鶹屬'),      -- 領鵂鶹

  -- 鰹鳥目 Suliformes / 軍艦鳥科 Fregatidae
  ('fauna', 'genus', 'Fregata', '軍艦鳥屬'),          -- 白腹軍艦鳥、白斑軍艦鳥、黑腹軍艦鳥
  -- 鰹鳥目 / 鸕鷀科 Phalacrocoracidae
  ('fauna', 'genus', 'Phalacrocorax', '鸕鷀屬'),      -- 暗綠背鸕鷀、普通鸕鷀
  -- 鰹鳥目 / 鰹鳥科 Sulidae
  ('fauna', 'genus', 'Sula', '鰹鳥屬'),               -- 藍臉鰹鳥、褐鰹鳥、紅腳鰹鳥

  -- 鷹形目 Accipitriformes / 鷹科 Accipitridae（species 表目前缺 order_eng/family_eng）
  ('fauna', 'genus', 'Icthyophaga', '漁鵰屬')         -- 白腹海鵰
ON CONFLICT (rank, taxa_type, name_eng) DO UPDATE SET
  name_chi = EXCLUDED.name_chi
WHERE public.taxonomy_mappings.name_chi IS NULL
   OR btrim(public.taxonomy_mappings.name_chi) = '';

-- 額外修正 1：將既有簡體字「鹬属」統一為繁體「鷸屬」
UPDATE public.taxonomy_mappings
SET name_chi = '鷸屬'
WHERE taxa_type = 'fauna'
  AND rank = 'genus'
  AND name_eng = 'Tringa'
  AND name_chi = '鹬属';

-- 額外修正 2：補齊白腹海鵰 (Icthyophaga leucogaster, fauna_303) 缺漏的目與科
UPDATE public.species
SET
  order_eng = 'Accipitriformes',
  family_eng = 'Accipitridae'
WHERE taxa_group = 'Bird'
  AND scientific_name = 'Icthyophaga leucogaster'
  AND (order_eng IS NULL OR btrim(order_eng) = '' OR family_eng IS NULL OR btrim(family_eng) = '');
