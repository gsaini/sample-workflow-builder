// Test de fumée minimal, sans base de données.
// Objectif : garantir que le serveur démarre et que la sonde /healthz répond.
// Aucune connexion externe n'est ouverte : on écoute sur un port éphémère.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../index.js');

function get(port, path) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('timeout')));
  });
}

test('GET /healthz répond 200', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const res = await get(port, '/healthz');
  assert.strictEqual(res.status, 200);
  assert.match(res.body, /"status":"ok"/);
});
