set -eu
temp=$(mktemp -d)
cp -r saas/. "$temp"
cd "$temp"
sed -i 's|https://ghostop-workspace.asborsody.workers.dev|http://127.0.0.1:8787|g' wrangler.toml
export TEST_CODE="$(openssl rand -hex 32)"
echo "export const ownerHash='$(printf %s "$TEST_CODE"|sha256sum|cut -d' ' -f1)', emailHash='$(printf %s operator@example.test|sha256sum|cut -d' ' -f1)'" > bootstrap.mjs
# Allow loopback in this throwaway copy only. Production auth continues to require HTTPS.
sed -i "s@!origin.startsWith('https://')@origin!=='http://127.0.0.1:8787'@" auth.mjs
npm install --no-save --ignore-scripts playwright-core@1.55.0
export TEST_BROWSER=1
npx --yes wrangler@4 dev --local --test-scheduled --port 8787 >runtime.log 2>&1 &
pid=$!
trap 'kill "$pid" || true; tail -40 runtime.log' EXIT
for i in $(seq 1 90); do
 if curl -fs http://127.0.0.1:8787/api/health; then break; fi
 sleep 1
done
node smoke.mjs
curl -fsS 'http://127.0.0.1:8787/__scheduled?cron=5+0+*+*+*'
curl -fsS http://127.0.0.1:8787/api/health | grep '"lastRun":"'
