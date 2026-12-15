const { createServer, connect, isIPv4 } = require('node:net');
const { networkInterfaces } = require('node:os');

const relayPort = 51516;
const apiPort = 51515;

function windowsWslAddress() {
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    if (!name.startsWith('vEthernet (WSL')) continue;
    const address = addresses.find(item => isIPv4(item.address) && !item.internal);
    if (address) return address.address;
  }
  throw new Error('Adaptador de rede do WSL indisponível.');
}

function startRelay(kiriAddress) {
  if (!isIPv4(kiriAddress)) throw new Error('Endereço IPv4 do Kiri inválido.');
  const host = windowsWslAddress();
  const relay = createServer(client => {
    if (client.remoteAddress !== kiriAddress) {
      client.destroy();
      return;
    }
    const upstream = connect(apiPort, 'localhost');
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
    client.on('close', () => upstream.destroy());
    upstream.on('close', () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  relay.listen(relayPort, host, () => console.info(`Ponte Kiri ouvindo em ${host}:${relayPort}.`));
}

if (require.main === module) startRelay(process.argv[2]);

module.exports = { windowsWslAddress };
