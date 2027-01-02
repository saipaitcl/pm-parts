# PM Parts — Laptop Part Website

`https://pmparts.pmbusiness.cloud` — Laptop Part ရောင်းတဲ့ website (Customer View) + Admin (`/admin`)။
Node.js 20 · Express · PostgreSQL 16 · Docker Compose · Caddy (HTTPS)။ PM 3D shop ရဲ့ code ကို အခြေခံထားပါတယ်။

## Customer View
- `/` Home — Model/Part No. ရှာရန် · အမျိုးအစား ၁၀ မျိုး · Popular Parts
- `/catalog` — အမျိုးအစား tab · Brand filter · စကားလုံးအများကြီး ရှာ (ဥပမာ `dell e5440 keyboard` — နာမည်၊ Part No.၊ Brand၊ ကိုက်ညီတဲ့ Model စာရင်းထဲက ရှာ)
- `/p/<slug>` — Brand · Part No. · Condition · Warranty · Compatible Models · ฿ ဈေး + ကျပ်ဈေး (ငွေလဲနှုန်းနဲ့)
- Cart → Order (လာယူ/ထိုင်းပို့/မြန်မာပို့ · MMQR/ငွေသား · slip upload) · `/track` Order ရှာ

## Admin View (`/admin`)
- Dashboard · Orders (slip စစ်၊ status ပြောင်း) · + ဘောင်ချာ (ဆိုင်ရောင်း)
- Parts — Model/Part No. နဲ့ ရှာ၊ Stock ပြင်၊ Part အသစ် (Brand, Part No., Condition, Warranty, Compatible Models, ပုံ)
- Profit & Loss · ငွေစာရင်း · Settings (ဖုန်း၊ QR၊ ပို့ခ၊ ငွေလဲနှုန်း၊ Telegram) · ဝန်ထမ်း
- **Owner** — ဈေး၊ ဝယ်ဈေး၊ Settings၊ account · **Staff** — Order နဲ့ Stock သာ (ဝယ်ဈေး မမြင်ရ)

## Photo bot (Telegram)
Staff က ပုံ ၄ ပုံ + model (caption) ပို့ရင် logo ထည့်ပြီး website ပေါ် တန်းတင်ပေးတယ် (`src/lib/photobot.js`၊ logo ပုံစံက `src/lib/watermark.js`)။
1. @BotFather မှာ bot အသစ်ဖွင့်ပြီး token ကို `/admin/settings` → Photo bot token မှာ ထည့် (order alert bot နဲ့ မတူရ)
2. `/admin/users` → Get code → staff က bot ဆီ `/link CODE` ပို့
3. Model မရှိရင် ဖျောက်ထားတဲ့ part အသစ် ဖွင့်တယ် — owner က ဈေးထည့်ပြီး ဖွင့်ရမယ်

## Order အကြောင်းကြားချက် (Telegram)
- Order အသစ် နဲ့ လက်ကျန်နည်းတာ — ဖြစ်တာနဲ့ ဝန်ထမ်း group ဆီ ချက်ချင်း (`src/lib/telegram.js`)
- မနက် ၉ နာရီ (မြန်မာချိန်) စာတစ်စောင် — slip စစ်ဖို့ကျန်၊ pre-order ရက်ကျော်၊ ငွေပြန်အမ်းဖို့ကျန် (`src/lib/alerts.js`)။ ဘာမှမကျန်ရင် မပို့ဘူး
- ငွေပြန်အမ်းဖို့ကျန်တာကို owner ဆီ သီးသန့်ပါ ပို့တယ် — owner က Photo bot နဲ့ `/link` ချိတ်ထားရမယ်
- Group အတွက် `/admin/settings` မှာ Telegram bot token (order alerts) နဲ့ chat ID ထည့်ထားရမယ်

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
