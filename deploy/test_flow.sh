#!/bin/sh
# End-to-end check on the TEST copy (http://127.0.0.1:3031): purchase -> sales -> cash book -> summary
B=http://127.0.0.1:3031
J=$(mktemp)
P="docker compose -p pmparts-test"
Q() { $P exec -T db psql -U pmparts pmparts -A -t -c "$1"; }
csrf() { grep -o 'name="_csrf" value="[^"]*"' | head -1 | sed 's/.*value="//;s/"//'; }
code() { curl -s -o /dev/null -w '%{http_code}' -c $J -b $J "$B$1"; }

Q "INSERT INTO settings(key,value) VALUES ('internal_margin','10'),('mmk_rate','100'),('summary_key','test-summary-key-0123456789abcdef') ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value" >/dev/null
echo "migrated: $(Q "select count(*) filter (where base_price is not null)||' priced, '||sum(stock_qty)||' stock, '||count(*) filter (where cost_price is not null)||' with cost' from products")"
echo "public catalog items before stock: $(curl -s $B/catalog | grep -c 'class=\"pcard\"')"

T=$(curl -s -c $J -b $J $B/admin/login | csrf)
curl -s -o /dev/null -w 'login %{http_code} %{redirect_url}\n' -c $J -b $J --data-urlencode "_csrf=$T" --data-urlencode username=admin --data-urlencode password=testonly-pass $B/admin/login

R1=$(Q "select id from products where bo_item_id=2011"); R2=$(Q "select id from products where bo_item_id=3116")
SC=$(Q "select id from suppliers where name='PM KT WH (SC)'")
T=$(curl -s -c $J -b $J $B/admin/purchases/new | csrf)
curl -s -o /dev/null -w 'purchase1 %{http_code} %{redirect_url}\n' -c $J -b $J --data-urlencode "_csrf=$T" -d supplier_id=$SC -d purchase_date=2026-12-16 \
  -d product_id=$R1 -d qty=10 -d unit_cost=40000 -d product_id=$R2 -d qty=4 -d unit_cost=95000 -d paid=200000 -d method=cash $B/admin/purchases
T=$(curl -s -c $J -b $J $B/admin/purchases/new | csrf)
curl -s -o /dev/null -w 'purchase2 %{http_code}\n' -c $J -b $J --data-urlencode "_csrf=$T" -d new_supplier="ABC Parts Yangon" -d purchase_date=2026-12-16 \
  -d product_id=$R1 -d qty=10 -d unit_cost=46000 -d paid=0 -d method=cash $B/admin/purchases
echo "RAM after 2 buys (expect stock 20, avg 43000): $(Q "select stock_qty||' / '||cost_price from products where id=$R1")"
echo "battery (expect 4 / 95000): $(Q "select stock_qty||' / '||cost_price from products where id=$R2")"
echo "public catalog items after stock: $(curl -s $B/catalog | grep -c 'class=\"pcard\"')"

T=$(curl -s -c $J -b $J $B/admin/sales/new | csrf)
curl -s -o /dev/null -w 'retail sale %{http_code}\n' -c $J -b $J --data-urlencode "_csrf=$T" -d product_id=$R1 -d desc= -d qty=2 -d price=50000 -d payment=cash -d discount=0 $B/admin/sales
T=$(curl -s -c $J -b $J $B/admin/sales/new | csrf)
curl -s -o /dev/null -w 'internal sale %{http_code}\n' -c $J -b $J --data-urlencode "_csrf=$T" -d buyer_shop=SC -d product_id=$R2 -d desc= -d qty=1 -d price=1 -d payment=cash $B/admin/sales
echo "internal order (expect KT WH (SC) / internal / 104500 / SC): $(Q "select customer_name||' / '||payment||' / '||total||' / '||buyer_shop from orders where source='internal' order by id desc limit 1")"
echo "retail order (expect 100000 cash, cost 43000): $(Q "select o.total||' '||o.payment||' cost '||i.unit_cost from orders o join order_items i on i.order_id=o.id where o.source='shop' order by o.id desc limit 1")"

T=$(curl -s -c $J -b $J $B/admin/cashbook | csrf)
curl -s -o /dev/null -w 'expense %{http_code}\n' -c $J -b $J --data-urlencode "_csrf=$T" -d category=shipping -d amount=5000 -d method=cash -d note=test $B/admin/cashbook/expense
curl -s -c $J -b $J $B/admin/cashbook | grep -o 'ရှိသင့်ငွေ</span><span class="price">[^<]*' | sed 's/.*>/expected cash: /'
T=$(curl -s -c $J -b $J $B/admin/cashbook | csrf)
curl -s -o /dev/null -w 'close %{http_code}\n' -c $J -b $J --data-urlencode "_csrf=$T" -d counted=0 $B/admin/cashbook/close
echo "cashbook row: $(Q "select day||' counted '||counted||' expected '||expected from cashbook")"

echo "summary (no key): $(curl -s -o /dev/null -w '%{http_code}' $B/api/summary)"
curl -s -H 'Authorization: Bearer test-summary-key-0123456789abcdef' "$B/api/summary?from=2026-12-01&to=2026-12-31"; echo
for u in /admin /admin/purchases /admin/purchases/new /admin/cashbook /admin/reports /admin/sales/new /admin/products /admin/settings /admin/ledger / /catalog "/catalog?cat=ram" /cart; do printf '%s %s\n' "$(code "$u")" "$u"; done
S=$(Q "select slug from products where id=$R1"); printf '%s product page\n' "$(code /p/$S)"
curl -s $B/p/$S | grep -o '[0-9,]* Ks\|≈ ฿[0-9,]*' | head -3 | tr '\n' ' '; echo
docker compose -p pmparts-test logs app --tail 5 | grep -i error
rm -f $J
