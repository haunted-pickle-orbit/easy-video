// Assemble a single offline HTML file. No network or npm install needed.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const txt = file=>read(file,'utf8').replace(/^\uFEFF/,'').replaceAll('\r\n','\n');
const script=src=>'<script>\n'+src.replace(/<\/script/gi,'<\\/script')+'\n</script>';
const scripts=['vendor/icons.js','src/sharpen.js','src/model.js','src/avc.js','src/export.js','src/match.js','src/controls.js','src/save.js','src/album.js','src/shelf.js','src/app.js'];
const html=txt('src/page.html')
  .replace('/*CSS*/',()=>txt('src/style.css'))
  .replace('/*DEMO*/',()=>read('practice/demo.mp4').toString('base64'))
  .replace('<!--START-->',()=>script(txt('src/start.js')))
  .replace('<!--APP-->',()=>script("(function(){\n'use strict';\n"+scripts.map(txt).join('\n;\n')+'\n})();'))
  .replace('<!--ENGINE-->',()=>script(txt('vendor/mediabunny.js'))+'\n'+script('window.HaoJian.engine();'))
  .replace('<!--LICENSES-->',()=>['vendor/Mediabunny-LICENSE.txt','vendor/Lucide-LICENSE.txt'].map(f=>'\n<!--\n'+txt(f).replaceAll('--','—')+'\n-->').join('\n'));
write('index.html',html);
console.log('index.html',Buffer.byteLength(html),'bytes');
