# Zero-Throttling External Keep-Alive Worker

GitHub Actions throttles scheduled workflows (`cron: '*/5 * * * *'`) on public/free repositories down to roughly once per day, so it cannot wake Render within its 15-minute idle window after deploys or restarts.

The Spring Boot backend includes `KeepAliveScheduler` to self-ping `RENDER_EXTERNAL_URL` every 8 minutes **while running**. To guarantee it wakes immediately after any Render deploy or platform restart too, pick either free option below:

## Option A: cron-job.org / UptimeRobot (No CLI required, ~60 seconds)
1. Sign up for a free account at [cron-job.org](https://cron-job.org) or [UptimeRobot](https://uptimerobot.com/).
2. Create an HTTP `GET` job/monitor:
   - **URL**: `https://peerdsatracker.onrender.com/actuator/health`
   - **Interval**: Every **10 minutes** (or **5 minutes**).
   - **Timeout**: `30s`+.

## Option B: Cloudflare Worker (Exact 8-minute cron, 100k free requests/day)
```bash
cd infra/keep-alive-worker
npx wrangler login
npx wrangler deploy
```

> Both options keep **only** the single Spring Boot backend (`peerdsa-backend`) awake (~744 hours/month, inside Render's 750 free instance hours/month). Leave `peerdsa-analytics` unpinged so it sleeps when idle.
