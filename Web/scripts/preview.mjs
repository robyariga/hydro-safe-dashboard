import {readFileSync,writeFileSync} from 'node:fs';
const read=(name,enc='utf8')=>readFileSync('public/'+name,enc);
const css=read('style.css').replace('url(manrope.woff2)','url(data:font/woff2;base64,'+read('manrope.woff2','base64')+')').replace('url(toren.webp)','url(data:image/webp;base64,'+read('toren.webp','base64')+')');
const html=read('index.html').replace('<head>',"<head><meta http-equiv=\"Content-Security-Policy\" content=\"connect-src 'none'\">")
.replace('<!-- font license -->',()=>'<!-- '+read('LICENSE')+' -->')
.replace('<link rel="stylesheet" href="/style.css">',()=>'<style>'+css+'</style>')
.replace(/<script src="\/(\w+\.js)"><\/script>/g,(_,name)=>'<script>'+read(name).replace("const previewMode=location.protocol==='file:';",'const previewMode=true;')+'</script>');
writeFileSync(process.argv[2]||'HydroSafe-Preview.html',html);
