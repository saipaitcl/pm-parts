# PM Parts — Laptop Part Website

`https://pmparts.pmbusiness.cloud` — Laptop Part ရောင်းတဲ့ website (Customer View) + Admin (`/admin`)။
Node.js 20 · Express · PostgreSQL 16 · Docker Compose · Caddy (HTTPS)။ PM 3D shop ရဲ့ code ကို အခြေခံထားပါတယ်။

## Customer View
- `/` Home — Model/Part No. ရှာရန် · အမျိုးအစား ၁၀ မျိုး · Popular Parts
- `/catalog` — အမျိုးအစား tab · Brand filter · စကားလုံးအများကြီး ရှာ (ဥပမာ `dell 5480 keyboard` — နာမည်၊ Part No.၊ Brand၊ ကိုက်ညီတဲ့ Model စာရင်းထဲက ရှာ)
- `/p/<slug>` — Brand · Part No. · Condition · Warranty · Compatible Models · ฿ ဈေး + ကျပ်ဈေး (ငွေလဲနှုန်းနဲ့)
- Cart → Order (လာယူ/ထိုင်းပို့/မြန်မာပို့ · PromptPay/KBZPay/Wave/ငွေသား · slip upload) · `/track` Order ရှာ

## Admin View (`/admin`)
- Dashboard · Orders (slip စစ်၊ status ပြောင်း) · + ဘောင်ချာ (ဆိုင်ရောင်း)
- Parts — Model/Part No. နဲ့ ရှာ၊ Stock ပြင်၊ Part အသစ် (Brand, Part No., Condition, Warranty, Compatible Models, ပုံ)
- Profit & Loss · ငွေစာရင်း · Settings (ဖုန်း၊ QR၊ ပို့ခ၊ ငွေလဲနှုန်း၊ Telegram) · ဝန်ထမ်း
- **Owner** — ဈေး၊ ဝယ်ဈေး၊ Settings၊ account · **Staff** — Order နဲ့ Stock သာ (ဝယ်ဈေး မမြင်ရ)

## VPS (Hostinger · 31.97.190.164)
- Code: `/opt/pm-parts` · App: `127.0.0.1:3030` · DB: `pmparts` (container အတွင်းသာ)
- Caddy: `/etc/caddy/Caddyfile` ထဲမှာ `deploy/Caddyfile.pmparts` block
- DNS: `pmparts` A → 31.97.190.164

Code အသစ်တင်ရန်:
```bash
rsync -a --exclude node_modules --exclude .env --exclude .git ./ root@31.97.190.164:/opt/pm-parts/
ssh root@31.97.190.164 'cd /opt/pm-parts && docker compose up -d --build'
```
Backup:
```bash
docker compose exec db pg_dump -U pmparts pmparts > pmparts-$(date +%F).sql
docker run --rm -v pm-parts_uploads:/u -v $PWD:/b alpine tar czf /b/pmparts-uploads-$(date +%F).tgz -C /u .
```

## နောက်အဆင့်
- pmbusiness.cloud Back Office နဲ့ Stock/ဈေး ချိတ်ဆက်ခြင်း (Back Office VPS ပေါ်ရောက်ရင်)
- Excel ကနေ Part အများကြီး တစ်ခါတည်း import
- ထိုင်း ဘာသာ
