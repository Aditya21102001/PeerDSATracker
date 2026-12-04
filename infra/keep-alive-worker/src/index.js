export default {
  async scheduled(_event, env, ctx) {
    const url = env.TARGET_URL || 'https://peerdsatracker.onrender.com/actuator/health';
    ctx.waitUntil(
      fetch(url, {
        method: 'GET',
        headers: { 'User-Agent': 'PeerDSATracker-KeepAlive-Worker/1.0' },
      }).then((res) => {
        console.log(`Keep-alive ping to ${url}: ${res.status}`);
      }).catch((err) => {
        console.error(`Keep-alive ping to ${url} failed:`, err);
      }),
    );
  },

  async fetch(_request, env) {
    const url = env.TARGET_URL || 'https://peerdsatracker.onrender.com/actuator/health';
    const res = await fetch(url, { method: 'GET' });
    return new Response(JSON.stringify({ target: url, status: res.status }), {
      headers: { 'content-type': 'application/json' },
    });
  },
};
