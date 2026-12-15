// Website text for Back Office items (keyed by Back Office item id).
// Used only to fill empty fields when an item is first imported; anything edited in Admin is kept.
// Compatible models were checked against retailer listings for each battery part number (Dec 2026).

const RAM3 = 'DDR3 SO-DIMM (204-pin) Laptop RAM';
const RAM4 = 'DDR4 SO-DIMM (260-pin) Laptop RAM';
const ramDesc = (gen) => gen === 3
  ? 'Laptop အတွက် DDR3 SO-DIMM RAM (204-pin)။ DDR3 slot ပါတဲ့ Laptop တွေမှာ တပ်လို့ရပါတယ်။ DDR3L (1.35V) လိုတဲ့ Laptop ဆိုရင် DDR3L ကို ရွေးပါ။ RAM တိုးချင်ရင် Laptop Model ပြောပြီး ဆိုင်မှာ တပ်ဆင်ပေးပါတယ်။'
  : 'Laptop အတွက် DDR4 SO-DIMM RAM (260-pin, 1.2V)။ DDR4 slot ပါတဲ့ Laptop တွေမှာ တပ်လို့ရပါတယ်။ Speed မတူရင် နိမ့်တဲ့ speed နဲ့ အလုပ်လုပ်ပါတယ်။ RAM တိုးချင်ရင် Laptop Model ပြောပြီး ဆိုင်မှာ တပ်ဆင်ပေးပါတယ်။';
const ssdSata = 'Laptop/PC ရဲ့ 2.5" SATA bay မှာ တပ်လို့ရတဲ့ SSD။ HDD အဟောင်းကို SSD ပြောင်းရင် Windows ဖွင့်တာ၊ Program ဖွင့်တာ အများကြီး မြန်လာပါတယ်။ Data ပြောင်းရွှေ့ပေးခြင်း၊ Windows တင်ပေးခြင်း ဆိုင်မှာ လုပ်ပေးပါတယ်။';
const m2Sata = 'M.2 SATA (NGFF, B+M key) SSD။ Laptop ရဲ့ M.2 slot က SATA ကို ထောက်ပံ့မှ တပ်လို့ရပါတယ် — NVMe-only slot မှာ မရပါ။ မသေချာရင် Laptop Model ပို့ပြီး အရင်မေးပါ။';
const m2Nvme = 'M.2 NVMe (PCIe, M key) SSD — SATA SSD ထက် အများကြီး မြန်ပါတယ်။ Laptop ရဲ့ M.2 slot က NVMe/PCIe ကို ထောက်ပံ့မှ တပ်လို့ရပါတယ်။ မသေချာရင် Laptop Model ပို့ပြီး အရင်မေးပါ။';
const batt = 'Laptop Battery အသစ်။ ဝယ်ခင် Battery အဟောင်းပေါ်က Part Number နဲ့ ကိုက်/မကိုက် စစ်ပါ — Model တူပေမယ့် Battery အမျိုးအစား မတူတာ ရှိနိုင်ပါတယ်။ ဆိုင်မှာ တပ်ဆင်ပေးပါတယ်။';
const adapter = 'Laptop Adapter (Charger)။ ဝယ်ခင် Adapter အဟောင်းရဲ့ Volt/Watt နဲ့ ထိပ်ပေါက် (Pin size) တူ/မတူ စစ်ပါ။ Watt နည်းတဲ့ Adapter သုံးရင် Charge နှေးပြီး ပူတတ်ပါတယ်။';

module.exports = {
  // ---- RAM (Back Office: RAM)
  2011: { name: 'Laptop RAM DDR3 1600MHz 8GB', short_note: RAM3 + ' · PC3-12800', description: ramDesc(3), featured: true },
  2009: { name: 'Laptop RAM DDR3L 1600MHz 4GB', short_note: 'DDR3L 1.35V SO-DIMM · PC3L-12800', description: ramDesc(3) },
  2007: { name: 'Laptop RAM DDR3 2GB', short_note: RAM3, description: ramDesc(3) },
  2025: { name: 'Laptop RAM DDR4 2400MHz 16GB', short_note: RAM4 + ' · PC4-19200', description: ramDesc(4), featured: true },
  2023: { name: 'Laptop RAM DDR4 2400MHz 4GB', short_note: RAM4 + ' · PC4-19200', description: ramDesc(4) },
  2013: { name: 'Laptop RAM DDR4 2400MHz 8GB', short_note: RAM4 + ' · PC4-19200', description: ramDesc(4) },
  2015: { name: 'Laptop RAM DDR4 2666MHz 8GB', short_note: RAM4 + ' · PC4-21300', description: ramDesc(4), featured: true },
  39: { name: 'Laptop RAM DDR3 4GB', short_note: RAM3, description: ramDesc(3) },
  38: { name: 'Laptop RAM DDR3 8GB', short_note: RAM3, description: ramDesc(3) },

  // ---- SSD / HDD
  2076: { name: 'M.2 SATA (NGFF) SSD 1TB', short_note: 'M.2 2280 · SATA · B+M key', description: m2Sata },
  2062: { name: 'M.2 SATA (NGFF) SSD 256GB', short_note: 'M.2 2280 · SATA · B+M key', description: m2Sata },
  2058: { name: 'M.2 SATA (NGFF) SSD 128GB', short_note: 'M.2 2280 · SATA · B+M key', description: m2Sata },
  53: { name: 'M.2 SATA (NGFF) SSD 256GB', short_note: 'M.2 2280 · SATA · B+M key', description: m2Sata },
  2070: { name: 'M.2 NVMe SSD 1TB', short_note: 'M.2 2280 · NVMe PCIe · M key', description: m2Nvme, featured: true },
  2064: { name: 'M.2 NVMe SSD 256GB', short_note: 'M.2 2280 · NVMe PCIe · M key', description: m2Nvme },
  2037: { name: '2.5" SATA SSD 1TB', short_note: '2.5" SATA III', description: ssdSata },
  2029: { name: '2.5" SATA SSD 120GB', short_note: '2.5" SATA III', description: ssdSata },
  2030: { name: '2.5" SATA SSD 128GB', short_note: '2.5" SATA III', description: ssdSata },
  2041: { name: '2.5" SATA SSD 240GB', short_note: '2.5" SATA III', description: ssdSata },
  2035: { name: '2.5" SATA SSD 256GB', short_note: '2.5" SATA III', description: ssdSata, featured: true },
  2036: { name: '2.5" SATA SSD 500GB', short_note: '2.5" SATA III', description: ssdSata },
  48: { name: '2.5" SATA SSD 1TB', short_note: '2.5" SATA III', description: ssdSata },
  49: { name: '2.5" SATA SSD 500GB', short_note: '2.5" SATA III', description: ssdSata },
  2884: { name: 'Colorful 2.5" SATA SSD 256GB (Used)', brand: 'Other', short_note: '2.5" SATA · ဖြုတ်ပစ္စည်း', description: ssdSata },
  2942: { name: '2.5" SATA SSD 256GB (Used)', short_note: '2.5" SATA · ဖြုတ်ပစ္စည်း', description: ssdSata },
  2943: { name: '2.5" SATA SSD 480GB (Used)', short_note: '2.5" SATA · ဖြုတ်ပစ္စည်း', description: ssdSata },
  5: { name: 'Kingston SSD 512GB (Used)', brand: 'Other', description: ssdSata },
  60: { name: 'Laptop HDD 500GB 2.5"', short_note: '2.5" SATA HDD', description: 'Laptop အတွက် 2.5" SATA Hard Disk။ Data သိမ်းဖို့ ဈေးသက်သာပါတယ်။ အမြန်နှုန်း လိုရင် SSD ကို ရွေးပါ။' },
  2467: { name: 'M.2 SSD Case (USB)', short_note: 'M.2 SSD ကို External Drive လုပ်ရန်', description: 'M.2 SSD ကို USB External Drive အဖြစ် ပြောင်းသုံးလို့ရတဲ့ Case။ Laptop ကနေ ဖြုတ်ထားတဲ့ SSD ကို ပြန်သုံးချင်ရင် အဆင်ပြေပါတယ်။' },
  483: { name: 'M.2 SSD Case to USB 3.1', short_note: 'M.2 SSD → USB 3.1' },
  312: { name: 'M.2 SSD Case EB131 (NGFF)', short_note: 'M.2 SATA (NGFF) SSD → USB' },
  340: { name: '2.5" HDD/SSD External Case K01-C', short_note: '2.5" SATA → USB' },
  313: { name: 'ORICO 2.5" HDD/SSD Enclosure 25PW1', brand: 'Other', short_note: '2.5" SATA → USB' },
  2419: { name: 'ShuoLe 2.5" Hard Disk Case (Type-C)', short_note: '2.5" SATA → Type-C' },
  2418: { name: 'ShuoLe 2.5" Hard Disk Case (USB)', short_note: '2.5" SATA → USB' },

  // ---- Batteries
  3116: { name: 'Dell YRDD6 Laptop Battery (42Wh)', brand: 'Dell', part_no: 'YRDD6', short_note: '3-cell · 11.4V · 42Wh',
    compatible: 'Dell Inspiron 14 3493 / 5480 / 5481 / 5482 / 5485 / 5491 / 5493\nDell Inspiron 15 3501 / 3582 / 3583 / 3584 / 3593\nDell Inspiron 15 5584 / 5590 / 5591 / 5593 / 5594\nDell Vostro 5481 / 5490 / 5581 / 5590\nDell Latitude 3500\nAlt P/N: VM732, 1VX1H',
    description: batt + ' Model တချို့မှာ 56Wh (33YDH) battery လည်း သုံးလို့ အရင်စစ်ပါ။' },
  3027: { name: 'Dell WDX0R Laptop Battery (42Wh)', brand: 'Dell', part_no: 'WDX0R', short_note: '3-cell · 11.4V · 42Wh',
    compatible: 'Dell Inspiron 13 5368 / 5378 / 5379 / 7368 / 7378\nDell Inspiron 14 7460\nDell Inspiron 15 5565 / 5567 / 5568 / 5570 / 5578\nDell Inspiron 15 7560 / 7569 / 7570 / 7579 / 7580\nDell Latitude 3480 / 3490 / 3580 / 3590\nAlt P/N: FC92N, 3CRH3, T2JX4',
    description: batt + ' Latitude 3480/3490/3580/3590 မှာ YRDD6 နဲ့ 33YDH battery လည်း ရှိလို့ အရင်စစ်ပါ။' },
  3112: { name: 'Dell G91J0 Laptop Battery (41Wh)', brand: 'Dell', part_no: 'G91J0', short_note: '3-cell · 11.25V · 41Wh',
    compatible: 'Dell Inspiron 15 3510 / 3511 / 3515 / 3520 / 3525 / 3530\nDell Inspiron 13 5310 / 5320\nDell Inspiron 14 5410 / 5415 / 5418 / 5420\nDell Inspiron 15 5510 / 5515 / 5518\nDell Latitude 3320 / 3330 / 3420 / 3520\nDell Vostro 15 3510 / 3520',
    description: batt + ' ဒီ Laptop တွေမှာ 54Wh (V6W33) battery အရှည်လည်း ရှိလို့ battery အဟောင်းရဲ့ အရွယ်ကို စစ်ပါ။' },
  3028: { name: 'Dell G91J0 Laptop Battery (41Wh)', brand: 'Dell', part_no: 'G91J0', short_note: '3-cell · 11.25V · 41Wh',
    compatible: 'Dell Inspiron 15 3510 / 3511 / 3515 / 3520 / 3525 / 3530\nDell Inspiron 14 5410 / 5415 / 5418 / 5420\nDell Latitude 3320 / 3330 / 3420 / 3520\nDell Vostro 15 3510 / 3520', description: batt },
  3136: { name: 'Dell Inspiron / Latitude 3520 Battery', brand: 'Dell', short_note: 'Dell 3520 series အတွက်',
    compatible: 'Dell Inspiron 15 3520\nDell Latitude 3520', description: batt },
  3137: { name: 'Dell 3520 Battery (Original)', brand: 'Dell', short_note: 'Original · Dell 3520 series',
    compatible: 'Dell Inspiron 15 3520\nDell Latitude 3520', description: batt },
  3111: { name: 'Dell JTG7N Laptop Battery', brand: 'Dell', part_no: 'JTG7N', description: batt },
  3114: { name: 'HP HS04 Laptop Battery', brand: 'HP', part_no: 'HS04', short_note: '4-cell · 14.8V',
    compatible: 'HP 240 G4 / 245 G4 / 250 G4 / 255 G4\nHP Notebook 14 / 15 (14-ac, 15-ac, 15-af series)\nHP Pavilion 14-ac\nAlt P/N: HS03, HSTNN-LB6U, 807956-001', description: batt },
  3025: { name: 'HP SS03XL Laptop Battery', brand: 'HP', part_no: 'SS03XL', short_note: '3-cell · 11.55V',
    compatible: 'HP EliteBook 730 G5 / 735 G5 / 740 G5 / 745 G5\nHP EliteBook 830 G5 / 836 G5 / 840 G5 / 846 G5\nHP ZBook 14u G5\nAlt P/N: HSTNN-LB8G, 933321-855', description: batt },
  3117: { name: 'HP RE03XL Laptop Battery (45Wh)', brand: 'HP', part_no: 'RE03XL', short_note: '3-cell · 11.55V · 45Wh',
    compatible: 'HP ProBook 430 G6 / 440 G6 / 445 G6 / 450 G6\nHP ProBook 430 G7 / 440 G7 / 445 G7 / 450 G7\nAlt P/N: L32656-002, HSTNN-DB9A', description: batt },
  3113: { name: 'HP BH-R004 Laptop Battery', brand: 'HP', part_no: 'BH-R004', description: batt },
  3118: { name: 'Lenovo L17L2PB1 Laptop Battery', brand: 'Lenovo', part_no: 'L17L2PB1', short_note: '2-cell · 7.7V',
    compatible: 'Lenovo IdeaPad 330-14 / 330-15 series\nLenovo IdeaPad S145-15AST\nLenovo V330-14IKB / V330-14ARR\nLenovo V130-14\nAlt P/N: L17M2PB1, L17C2PB1, L17M2PB2',
    description: batt + ' IdeaPad 330 series မှာ battery ပုံစံ ၂ မျိုး ရှိလို့ battery အဟောင်းနဲ့ အရင်တိုက်စစ်ပါ။' },
  3098: { name: 'Lenovo ThinkPad T470 / T480 Battery (3-cell)', brand: 'Lenovo', short_note: '3-cell · 11.4V · 24Wh',
    compatible: 'Lenovo ThinkPad T470\nLenovo ThinkPad T480\nLenovo ThinkPad A475 / A485',
    description: batt + ' T470/T480 မှာ အတွင်း battery (01AV421 ဆက်တိုက်) နဲ့ အပြင်ဖြုတ်လို့ရတဲ့ battery (61 / 01AV422) ၂ လုံး ရှိလို့ ဘယ်တစ်လုံးလဲ အရင်ပြောပါ။' },
  3026: { name: 'Lenovo ThinkPad T480 Battery', brand: 'Lenovo', compatible: 'Lenovo ThinkPad T480\nLenovo ThinkPad T470',
    description: batt + ' T480 မှာ အတွင်း battery နဲ့ အပြင် battery ၂ လုံး ရှိလို့ ဘယ်တစ်လုံးလဲ အရင်ပြောပါ။' },
  3115: { name: 'Acer AL14A32 Laptop Battery', brand: 'Acer', part_no: 'AL14A32', short_note: '6-cell · 11.1V',
    compatible: 'Acer Aspire E5-411 / E5-421 / E5-471 / E5-511 / E5-521 / E5-531 / E5-551 / E5-571 / E5-572\nAcer Aspire E14 / E15\nAcer Aspire V3-472 / V3-572\nAcer TravelMate P246 / P256 / P276\nAcer Extensa 2509 / 2510\nAlt P/N: KT.00603.008', description: batt },
  3119: { name: 'Acer AS16A5K Laptop Battery', brand: 'Acer', part_no: 'AS16A5K', short_note: '4-cell · 14.6V',
    compatible: 'Acer Aspire E5-475 / E5-523 / E5-553 / E5-575 / E5-576 / E5-774\nAcer Aspire F5-573 / F5-771\nAcer TravelMate P249 / P259\nAlt P/N: AS16A7K, AS16A8K, KT.00605.002', description: batt },

  // ---- Adapters / chargers
  3109: { name: 'Dell Type-C 65W Adapter', brand: 'Dell', short_note: 'USB-C · 65W', description: adapter + ' USB-C (PD) နဲ့ Charge လုပ်လို့ရတဲ့ Laptop တွေအတွက်။', featured: true },
  347: { name: 'Dell Type-C 90W Adapter', brand: 'Dell', short_note: 'USB-C · 90W', description: adapter },
  3110: { name: 'Dell 130W Adapter', brand: 'Dell', short_note: '130W', description: adapter },
  346: { name: 'Dell Adapter 65W (4.5 x 3.0mm)', brand: 'Dell', short_note: '19.5V · ထိပ်ပေါက် 4.5 x 3.0mm', description: adapter },
  3040: { name: 'Dell Adapter (4.5 x 2.0mm)', brand: 'Dell', short_note: 'ထိပ်ပေါက် 4.5mm', description: adapter },
  2277: { name: 'Dell Adapter 65W (7.4 x 5.0mm)', brand: 'Dell', short_note: '19.5V · ထိပ်ပေါက် 7.4 x 5.0mm', description: adapter },
  2283: { name: 'HP Type-C Adapter', brand: 'HP', short_note: 'USB-C', description: adapter },
  2282: { name: 'HP Adapter 65W (4.5 x 3.0mm)', brand: 'HP', short_note: '19.5V · ထိပ်ပေါက် 4.5 x 3.0mm (Blue tip)', description: adapter, featured: true },
  2278: { name: 'Lenovo Adapter 65W (4.0 x 1.7mm)', brand: 'Lenovo', short_note: '20V · ထိပ်ပေါက် 4.0 x 1.7mm', description: adapter },
  2279: { name: 'Lenovo Type-C Adapter', brand: 'Lenovo', short_note: 'USB-C', description: adapter },
  348: { name: 'Lenovo Adapter (Square USB tip)', brand: 'Lenovo', short_note: 'Slim tip (ThinkPad / IdeaPad)', description: adapter },
  2312: { name: 'Lenovo Type-C to 4.0 x 1.7mm PD Adapter', brand: 'Lenovo', short_note: 'USB-C PD → 4.0 x 1.7mm' },
  2271: { name: 'Acer Adapter (3.0 x 1.0mm)', brand: 'Acer', short_note: 'ထိပ်ပေါက် 3.0 x 1.0mm', description: adapter },
  2272: { name: 'Acer Adapter (5.5 x 1.7mm)', brand: 'Acer', short_note: 'ထိပ်ပေါက် 5.5 x 1.7mm', description: adapter },
  349: { name: 'Asus Adapter (4.0 x 1.35mm)', brand: 'Asus', short_note: 'ထိပ်ပေါက် 4.0 x 1.35mm', description: adapter },
  2285: { name: 'Asus Adapter (4.5 x 3.0mm)', brand: 'Asus', short_note: 'ထိပ်ပေါက် 4.5 x 3.0mm', description: adapter },
  350: { name: '65W Universal Laptop Adapter (6 tips)', brand: 'Other', short_note: 'ထိပ်ပေါက် ၆ မျိုး ပါ', description: adapter },
  2318: { name: 'Universal Multi Laptop Adapter', brand: 'Other', short_note: 'ထိပ်ပေါက် အမျိုးမျိုး', description: adapter },
  2354: { name: 'Laptop Power Cable (Adapter AC cord)', short_note: 'Adapter ↔ ပလပ်ပေါက် ကြိုး' },
  325: { name: 'Type-C (Female) to DC Converter — Dell 4.5 x 3.0mm', brand: 'Dell', short_note: 'USB-C Charger နဲ့ Dell Laptop Charge လုပ်ရန်' },
  326: { name: 'Type-C (Female) to DC Converter — HP 4.5 x 3.0mm', brand: 'HP', short_note: 'USB-C Charger နဲ့ HP Laptop Charge လုပ်ရန်' },
  327: { name: 'Type-C (Female) to DC Converter — Lenovo 4.0 x 1.7mm', brand: 'Lenovo', short_note: 'USB-C Charger နဲ့ Lenovo Laptop Charge လုပ်ရန်' },
  477: { name: 'Type-C (Female) to DC Converter — Asus 4.0 x 1.35mm', brand: 'Asus', short_note: 'USB-C Charger နဲ့ Asus Laptop Charge လုပ်ရန်' },
  478: { name: 'Type-C (Female) to DC Converter — Acer 3.0 x 1.1mm', brand: 'Acer', short_note: 'USB-C Charger နဲ့ Acer Laptop Charge လုပ်ရန်' },
  479: { name: 'Type-C (Female) to DC Converter — Acer 3.0 x 1.35mm', brand: 'Acer', short_note: 'USB-C Charger နဲ့ Acer Laptop Charge လုပ်ရန်' },

  // ---- Screen
  2156: { name: 'Laptop LCD Screen 14" HD Slim (30-pin)', short_note: '14" · HD · Slim · eDP 30-pin',
    description: 'Laptop 14" Slim LCD (HD, 30-pin eDP)။ Screen ကွဲ/အစင်း/အမည်းကွက် ဖြစ်ရင် လဲလို့ရပါတယ်။ Screen တွေက ထိပ်/ဘေး screw နေရာ၊ pin နေရာ မတူတာ ရှိလို့ Laptop Model ဒါမှမဟုတ် Screen နောက်ကျောက Model sticker ပုံ ပို့ပြီး အရင်စစ်ပါ။ ဆိုင်မှာ တပ်ဆင်ပေးပါတယ်။', featured: true },

  // ---- Cooling
  334: { name: 'Thermal Grease MX-6 (CPU compound)', short_note: 'CPU/GPU heatsink အတွက်', description: 'Laptop ပူလာရင် Fan သန့်ရှင်းပြီး Thermal paste အသစ် ပြန်လိမ်းပေးရင် အပူချိန် ကျပါတယ်။ ဆိုင်မှာ Laptop Cleaning + Thermal paste ဝန်ဆောင်မှုလည်း ရပါတယ်။' },
  2400: { name: 'Thermal Grease MX-6 (CPU compound)', short_note: 'CPU/GPU heatsink အတွက်' },
};
