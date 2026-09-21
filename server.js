const fs = require('fs');
const http = require('http');
const path = require('path');
const { exec } = require('child_process');

const PORT = 3333;
const ROOT_DIR = path.resolve(__dirname);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain'
};

const server = http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];

  // API Endpoint para guardar secciones, redes y publicidad en app/cscfgbuilder/index.html
  if (req.method === 'POST' && urlPath === '/api/save-networks') {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        // Los marcadores dinámicos viven en el CFG Builder, no en el index raíz
        const indexPath = path.join(ROOT_DIR, 'app', 'cscfgbuilder', 'index.html');
        let htmlContent = fs.readFileSync(indexPath, 'utf8');

        // Construir bloques HTML dinámicos para cada Sección
        const sectionsHtml = (data.sections || []).map(sec => {
          const linksHtml = (sec.links || []).map(link => {
            const isSelfToggle = link.url === '#';
            const actionAttr = isSelfToggle 
              ? 'href="#" onclick="event.preventDefault(); APP.toggleSidebarView(\'default\')"' 
              : `href="${link.url}" target="_blank" rel="noopener noreferrer"`;
            return `              <li><a ${actionAttr}><span>${link.icon}</span> ${link.label}</a></li>`;
          }).join('\n');

          return `            <div class="sidebar-section-label ${sec.styleColor || 'neon-pink-text'}">${sec.title}</div>
            <ul class="neon-list" style="margin-bottom: 20px;">
${linksHtml}
            </ul>`;
        }).join('\n\n');

        const newDynamicBlock = `<div id="social-networks-dynamic-section">
${sectionsHtml}
            <ul class="neon-list" style="margin-bottom: 20px;">
              <li><a href="#" id="btn-show-disclaimer" onclick="event.preventDefault();"><span>⚖️</span> Términos</a></li>
            </ul>
          </div>`;

        // Reemplazar bloque en index.html de manera 100% limpia y precisa usando posiciones
        const startMarker = '<div id="social-networks-dynamic-section">';
        const endMarker = '<div class="sidebar-footer">';
        const startIdx = htmlContent.indexOf(startMarker);
        const endIdx = htmlContent.indexOf(endMarker);

        if (startIdx !== -1 && endIdx !== -1) {
          htmlContent = htmlContent.substring(0, startIdx) + 
            newDynamicBlock + '\n        </div>\n\n        ' + 
            htmlContent.substring(endIdx);
        }

        // Reemplazar Client AdSense
        if (data.adsenseClient) {
          htmlContent = htmlContent.replace(/client=ca-pub-\d+/, `client=${data.adsenseClient}`);
        }

        // Reemplazar Título AdBlock (solo dentro de #adblock-modal)
        if (data.adblockTitle) {
          htmlContent = htmlContent.replace(
            /(<div id="adblock-modal"[\s\S]*?<h2[^>]*>)([\s\S]*?)(<\/h2>)/,
            `$1\n        ${data.adblockTitle}\n      $3`
          );
        }

        // Reemplazar Mensaje AdBlock si vino
        if (data.adblockMsg) {
          htmlContent = htmlContent.replace(
            /(<div id="adblock-modal"[\s\S]*?<p[^>]*>)([\s\S]*?)(<\/p>)/,
            `$1\n        ${data.adblockMsg}\n      $3`
          );
        }

        fs.writeFileSync(indexPath, htmlContent, 'utf8');

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: true }));
      } catch (err) {
        console.error('Error guardando secciones en index.html:', err);
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  // API Endpoint para publicar a GitHub ejecutando git push de Windows
  if (req.method === 'POST' && urlPath === '/api/publish-github') {
    console.log('🚀 Iniciando publicación a GitHub desde servidor local...');

    // Detectar la rama actual automáticamente
    exec('git rev-parse --abbrev-ref HEAD', { cwd: ROOT_DIR }, (branchErr, branchName) => {
      const branch = (branchErr || !branchName.trim()) ? 'main' : branchName.trim();

      exec('git add .', { cwd: ROOT_DIR }, (addErr) => {
        const commitMsg = `admin: update sections and ads (${new Date().toLocaleString()})`;
        exec(`git commit -m "${commitMsg}"`, { cwd: ROOT_DIR }, () => {
          
          exec(`git push origin ${branch}`, { cwd: ROOT_DIR }, (pushErr, stdout, stderr) => {
            res.setHeader('Content-Type', 'application/json');
            if (pushErr) {
              console.error('❌ Error o cancelación en git push:', stderr || pushErr.message);
              res.statusCode = 500;
              return res.end(JSON.stringify({
                success: false,
                message: 'Error al subir los cambios a GitHub. Verificá la ventana de credenciales de Windows.',
                details: stderr || pushErr.message
              }));
            }

            console.log('✅ Publicación a GitHub completada exitosamente.');
            res.statusCode = 200;
            return res.end(JSON.stringify({
              success: true,
              message: `¡Cambios subidos y publicados exitosamente en GitHub Pages! (rama: ${branch})`,
              details: stdout
            }));
          });

        });
      });
    });
    return;
  }

  // Servir archivos estáticos con soporte para subdirectorios e index.html
  let filePath = path.join(ROOT_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (urlPath === '/admin') filePath = path.join(ROOT_DIR, 'admin.html');

  fs.stat(filePath, (err, stats) => {
    if (!err && stats.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      return fs.stat(filePath, (subErr, subStats) => {
        if (subErr || !subStats.isFile()) {
          res.statusCode = 404;
          res.end('404 Not Found');
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        fs.createReadStream(filePath).pipe(res);
      });
    }

    if (err || !stats.isFile()) {
      // Intento alternativo añadiendo .html si no tiene extensión
      const htmlTry = filePath + '.html';
      if (fs.existsSync(htmlTry)) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return fs.createReadStream(htmlTry).pipe(res);
      }

      res.statusCode = 404;
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`
=============================================
🚀 Servidor Local de CS CFG Builder listo
=============================================
Accedé en: http://localhost:${PORT}
Admin en:  http://localhost:${PORT}/admin.html
=============================================
  `);
});
