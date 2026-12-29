# Dot web demo

Type a conversation and see the promises Dot finds, with dates and the words they came from. Then approve a drafted follow-up.
It runs the same understanding code as the phone app. The demo stores nothing and sends no email. The text does go to an AI model (Groq or Gemini).

## Try it on your computer

1. Copy `demo/.env.example` to `demo/.env` and put in a Groq key, a Gemini key, or both. Git ignores this file.
2. From the repo root, run:

   ```
   deno run --env-file=demo/.env --allow-net --allow-env --allow-read=demo/public demo/server.ts
   ```
3. Open http://localhost:8088

Tests (no keys needed): `deno test -A demo`

## Put it on Huawei Cloud (ECS)

1. In the Huawei Cloud console, create a small **ECS** server with Ubuntu 24.04 and a public IP (EIP). Check the price, and set a budget alert.
2. In its security group, allow inbound TCP **80** from anywhere and TCP **22** only from your own IP.
3. Log in to the server and run:

   ```
   sudo apt update && sudo apt install -y docker.io docker-buildx git
   git clone --depth 1 https://github.com/Sarim-Khan-err/weare-ai.git && cd weare-ai
   cp demo/.env.example demo/.env && chmod 600 demo/.env
   nano demo/.env
   sudo docker build -f demo/Dockerfile -t dot-demo .
   sudo docker run -d --name dot-demo --restart unless-stopped --env-file demo/.env -p 80:8088 dot-demo
   curl http://localhost/health
   ```
4. Open `http://<public IP>`. If it doesn't load, check the security group, then `sudo docker logs dot-demo`.
5. For the competition form, take screenshots of the ECS page in the console and of the demo at its public address.

To update: `git pull`, build again, `sudo docker rm -f dot-demo`, then the same `docker run`.

Limits: 6 requests a minute per visitor and 300 a day in total (`DAILY_LIMIT`), so a public page can't use up the AI quota.
The address is plain HTTP. Add a domain and HTTPS before using it for anything beyond a demo.
