const net = require('node:net');

/**
 * The page's saved settings (localStorage) belong to its address, port included, so the port must be the same at
 * every launch or they are lost. If another program has taken all of these, use any free port for this launch.
 */
const PORTS = [38417, 38418, 38419];

const isFree = (port, host) => new Promise((resolve) => {
  const probe = net.createServer();
  probe.once('error', () => resolve(false));
  probe.listen({ port, host, exclusive: true }, () => probe.close(() => resolve(true)));
});

async function pickPort(host, ports = PORTS) {
  for (const port of ports) if (await isFree(port, host)) return port;
  return 0;
}

module.exports = { pickPort, PORTS };
