#!/bin/sh
# Smoke test on the VPS: ./smoke.sh <admin-password>
B=${2:-http://127.0.0.1:3030}
J=$(mktemp)
csrf() { grep -o 'name="_csrf" value="[^"]*"' | head -1 | sed 's/.*value="//;s/"//'; }
for u in / /catalog "/catalog?q=dell+5480" /track /cart; do
  printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' -c $J -b $J "$B$u")" "$u"
done
T=$(curl -s -c $J -b $J $B/admin/login | csrf)
curl -s -o /dev/null -w 'login %{http_code} -> %{redirect_url}\n' -c $J -b $J --data-urlencode "_csrf=$T" --data-urlencode "username=admin" --data-urlencode "password=$1" $B/admin/login
T=$(curl -s -c $J -b $J $B/admin/products/new | csrf)
curl -s -o /dev/null -w 'save %{http_code}\n' -c $J -b $J -F "_csrf=$T" -F "name=SMOKE TEST Dell Latitude 5480 Keyboard" -F category=keyboard -F brand=Dell -F part_no=0HJ2PF -F condition=new -F warranty="3 months" -F kind=retail -F base_price=650 -F cost_price=400 -F "compatible=Dell Latitude 5480
Dell Latitude 5490" -F track_stock=on -F stock_qty=3 -F active=on $B/admin/products/save
printf 'search hit: '; curl -s "$B/catalog?q=latitude+5490+keyboard" | grep -c 'SMOKE TEST'
printf 'brand filter hit: '; curl -s "$B/catalog?brand=Dell&cat=keyboard" | grep -c 'SMOKE TEST'
printf 'miss: '; curl -s "$B/catalog?q=hp+5490" | grep -c 'SMOKE TEST'
S=$(curl -s "$B/catalog?q=0HJ2PF" | grep -o '/p/[a-z0-9-]*' | head -1)
printf 'product %s: ' "$S"; curl -s "$B$S" | grep -o 'Compatible\|Part No\.\|In stock\|฿650' | sort -u | tr '\n' ' '; echo
printf 'cost hidden from public: '; curl -s "$B$S" | grep -c '400' 
printf 'admin list: '; curl -s -b $J "$B/admin/products?q=5480" | grep -c 'SMOKE TEST'
rm -f $J
