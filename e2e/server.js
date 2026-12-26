// Serves the web build, sending unknown addresses to the app like a real host.
const http = require('http'), fs = require('fs'), path = require('path');

const root = path.join(__dirname, '../dist/web');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.ico': 'image/x-icon' };

http.createServer((request, response) => {
  let file = path.join(root, path.normalize(decodeURIComponent(request.url.split('?')[0])));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
  response.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
}).listen(4173);
