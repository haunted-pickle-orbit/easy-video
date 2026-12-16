// Assemble a single offline HTML file. No network or npm install needed.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const txt = file=>read(file,'utf8').replace(/^\uFEFF/,'');
const scripts=['vendor/mediabunny.js','vendor/icons.js','src/sharpen.js','src/model.js','src/export.js','src/match.js','src/app.js'];
const html=txt('src/page.html')
  .replace('/*CSS*/',()=>txt('src/style.css'))
  .replace('/*DEMO*/',()=>read('practice/demo.mp4').toString('base64'))
  .replace('<!--APP-->',()=>scripts.map(f=>'<script>\n'+txt(f).replace(/<\/script/gi,'<\\/script')+'\n</script>').join('\n'))
  .replace('<!--LICENSES-->',()=>['vendor/Mediabunny-LICENSE.txt','vendor/Lucide-LICENSE.txt'].map(f=>'\n<!--\n'+txt(f).replaceAll('--','—')+'\n-->').join('\n'));
write('index.html',html);
console.log('index.html',Buffer.byteLength(html),'bytes');
