#!/usr/bin/env bash
# Smoke tests for auth/me/catalog/pages/support/upload. Usage: BASE=http://localhost:4011/api bash test/b1.sh
B=${BASE:-http://localhost:4011/api}
j() { curl -s -w ' [%{http_code}]' -H 'content-type: application/json' "$@"; echo; }
P=07$((RANDOM%90+10))$((RANDOM%900000+100000))
echo "== register (missing consents)"; j -X POST $B/auth/register -d "{\"name\":\"Amina Test\",\"phone\":\"$P\",\"password\":\"secret123\"}"
echo "== register bad phone/pw"; j -X POST $B/auth/register -d '{"name":"A","phone":"123","password":"x","consents":[]}'
echo "== register ok"; R=$(curl -s -H 'content-type: application/json' -X POST $B/auth/register -d "{\"name\":\"Amina Test\",\"phone\":\"$P\",\"password\":\"secret123\",\"email\":\"a$P@x.co\",\"consents\":[\"terms-of-service\",\"privacy-policy\"]}"); echo $R
T=$(echo $R | sed 's/.*"token":"\([^"]*\)".*/\1/'); A="authorization: Bearer $T"
echo "== register duplicate"; j -X POST $B/auth/register -d "{\"name\":\"Amina Test\",\"phone\":\"+254${P:1}\",\"password\":\"secret123\",\"consents\":[\"terms-of-service\",\"privacy-policy\"]}"
echo "== login ok"; j -X POST $B/auth/login -d "{\"phone\":\"$P\",\"password\":\"secret123\"}" | cut -c1-120
echo "== login bad"; j -X POST $B/auth/login -d "{\"phone\":\"$P\",\"password\":\"nope1234\"}"
echo "== otp request"; O=$(curl -s -H 'content-type: application/json' -X POST $B/auth/otp/request -d "{\"phone\":\"$P\"}"); echo $O
C=$(echo $O | sed 's/.*"devCode":"\([0-9]*\)".*/\1/')
echo "== otp too soon"; j -X POST $B/auth/otp/request -d "{\"phone\":\"$P\"}"
echo "== otp verify wrong"; j -X POST $B/auth/otp/verify -d "{\"phone\":\"$P\",\"code\":\"000000\"}"
echo "== otp verify ok"; j -X POST $B/auth/otp/verify -d "{\"phone\":\"$P\",\"code\":\"$C\"}" | cut -c1-160
echo "== otp reuse"; j -X POST $B/auth/otp/verify -d "{\"phone\":\"$P\",\"code\":\"$C\"}"
echo "== otp unknown phone"; j -X POST $B/auth/otp/request -d '{"phone":"0799000111"}'
echo "== reset flow"; sleep 31; O=$(curl -s -H 'content-type: application/json' -X POST $B/auth/otp/request -d "{\"phone\":\"$P\",\"purpose\":\"reset\"}"); C=$(echo $O | sed 's/.*"devCode":"\([0-9]*\)".*/\1/')
j -X POST $B/auth/password/reset -d "{\"phone\":\"$P\",\"code\":\"$C\",\"password\":\"newpass123\"}"
j -X POST $B/auth/login -d "{\"phone\":\"$P\",\"password\":\"newpass123\"}" | cut -c1-60
echo "== me"; j -H "$A" $B/me; j $B/me
echo "== patch me"; j -H "$A" -X PATCH $B/me -d '{"name":"Amina K","lang":"sw"}'; j -H "$A" -X PATCH $B/me -d '{"lang":"fr"}'
echo "== password change"; j -H "$A" -X POST $B/me/password -d '{"current":"bad","next":"abcdefgh"}'; j -H "$A" -X POST $B/me/password -d '{"current":"newpass123","next":"abcdefgh"}'
echo "== location w/o consent"; j -H "$A" -X POST $B/me/location -d '{"lat":-0.3,"lng":36.07}'
echo "== consent on"; j -H "$A" -X PATCH $B/me/consent -d '{"location":true}' | cut -c1-200
echo "== location with consent"; j -H "$A" -X POST $B/me/location -d '{"lat":-0.3,"lng":36.07,"accuracy":12}'; j -H "$A" -X POST $B/me/location -d '{"lat":999,"lng":36}'
echo "== addresses"; AD=$(curl -s -H "$A" -H 'content-type: application/json' -X POST $B/me/addresses -d '{"label":"Home","lat":-0.29,"lng":36.08,"landmark":"Blue gate"}'); echo $AD
ID=$(echo $AD | sed 's/.*"id":"\([^"]*\)".*/\1/')
j -H "$A" -X POST $B/me/addresses -d '{"label":"Work","lat":-0.28,"lng":36.07,"isDefault":true,"areaId":"nope"}'
j -H "$A" -X POST $B/me/addresses -d '{"label":"Work","lat":-0.28,"lng":36.07,"isDefault":true}'
j -H "$A" -X PATCH $B/me/addresses/$ID -d '{"landmark":"Red gate"}'; j -H "$A" $B/me/addresses
j -H "$A" -X DELETE $B/me/addresses/$ID; j -H "$A" -X DELETE $B/me/addresses/$ID
echo "== notifications / push"; j -H "$A" $B/me/notifications; j -H "$A" -X POST $B/me/notifications/read -d '{}'
j -H "$A" -X POST $B/me/push -d '{"subscription":{"endpoint":"https://push.example/abc","keys":{"p256dh":"k","auth":"a"}}}'; j -H "$A" -X POST $B/me/push -d '{"subscription":{}}'
echo "== consent off"; j -H "$A" -X PATCH $B/me/consent -d '{"location":false}' | cut -c1-80
echo "== catalog"; j $B/config | cut -c1-150; j $B/areas | cut -c1-120; j $B/categories | cut -c1-120; j "$B/providers?lat=-0.3&lng=36.07&limit=3"; j "$B/providers/00000000-0000-0000-0000-000000000000"; j "$B/providers/xyz"; j "$B/search?q=a"; j "$B/search?q=laundry"; j $B/stations
echo "== quote"
j -X POST $B/quote -d '{"catId":"groceries","mode":"boda","from":{"lat":-0.28,"lng":36.07},"to":{"lat":-0.30,"lng":36.09},"itemsTotal":1500,"rush":true}'
j -X POST $B/quote -d '{"catId":"groceries","mode":"foot","from":{"lat":-0.28,"lng":36.07},"to":{"lat":-0.40,"lng":36.2},"itemsTotal":1500}'
j -X POST $B/quote -d '{"catId":"laundry","mode":"boda","from":{"lat":-0.28,"lng":36.07},"to":{"lat":-0.30,"lng":36.09},"itemsTotal":1000,"laundry":{"speed":"express"}}'
j -X POST $B/quote -d '{"catId":"fundi","mode":"boda","to":{"lat":-0.30,"lng":36.09}}'
j -X POST $B/quote -d '{"catId":"zzz","mode":"boda","to":{"lat":-0.30,"lng":36.09}}'
echo "== pages"; j $B/pages | cut -c1-200; j $B/pages/terms-of-service | cut -c1-120; j $B/pages/nope
j -H "$A" -X POST $B/consents -d '{"slug":"privacy-policy"}'; j -X POST $B/consents -d '{"slug":"privacy-policy"}'; j -H "$A" $B/consents | cut -c1-200
echo "== tickets"; TK=$(curl -s -H "$A" -H 'content-type: application/json' -X POST $B/tickets -d '{"subject":"Rider late","message":"Where is my order?"}'); echo $TK
TI=$(echo $TK | sed 's/.*"id":"\([^"]*\)".*/\1/')
j -H "$A" -X POST $B/tickets -d '{"subject":"x","message":""}'; j -H "$A" -X POST $B/tickets -d '{"subject":"Order issue","message":"hi","orderId":"SHNOPE"}'
j -H "$A" -X POST $B/tickets/$TI/messages -d '{"body":"Any update?"}'; j -H "$A" $B/tickets/$TI | cut -c1-400; j -H "$A" $B/tickets | cut -c1-200; j $B/tickets
echo "== upload"; printf '\x89PNG\r\n\x1a\n0000' > /tmp/claude-0/t.png; echo hi > /tmp/claude-0/t.txt
curl -s -w ' [%{http_code}]\n' -H "$A" -F file=@/tmp/claude-0/t.png\;type=image/png $B/upload
curl -s -w ' [%{http_code}]\n' -H "$A" -F file=@/tmp/claude-0/t.png\;type=image/png "$B/upload?kind=video"
curl -s -w ' [%{http_code}]\n' -H "$A" -F file=@/tmp/claude-0/t.txt\;type=text/plain $B/upload
curl -s -w ' [%{http_code}]\n' -H "$A" -X POST $B/upload
curl -s -w ' [%{http_code}]\n' -F file=@/tmp/claude-0/t.png\;type=image/png $B/upload
