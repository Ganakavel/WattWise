import net from 'node:net';

const server = net.createServer((client) => {
  const upstream = net.connect(8000, '127.0.0.1');
  client.pipe(upstream);
  upstream.pipe(client);
  client.on('error', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
});

server.listen(5173, '127.0.0.1', () => {
  console.log('WattWise local proxy listening on http://127.0.0.1:5173 -> 127.0.0.1:8000');
});
