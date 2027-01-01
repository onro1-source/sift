const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http');
(async()=>{const S=process.argv[2],ext=path.join(S,'ext');fs.rmSync(ext,{recursive:true,force:true});fs.cpSync(path.join(__dirname,'../sift'),ext,{recursive:true});
const m=JSON.parse(fs.readFileSync(ext+'/manifest.json'));m.host_permissions=['http://localhost/*'];fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m)); // stands in for the icon click
const srv=http.createServer((_,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(`<title>Cities</title><h2>Largest cities</h2><table><tr><th>Rank</th><th>City</th><th>Country</th><th>Population<sup class=reference>[1]</sup></th></tr>${[['Tokyo','Japan','37,400,000'],['Delhi','India','28,514,000'],['Shanghai','China','25,582,000'],['São Paulo','Brazil','21,650,000'],['<img src=x onerror=alert(1)>Cairo','Egypt','20,076,000']].map((r,i)=>`<tr><td>${i+1}<td>${r.join('<td>')}`).join('')}<tr><td>Total<td><td><td>133,222,000</table><h2>Small</h2><table><tr><th>A<th>B<tr><td rowspan=2>x<td>1<tr><td>2</table>`)}).listen(0);
const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`],viewport:{width:400,height:900}});
const sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const id=sw.url().split('/')[2];
const errs=[];const p=await c.newPage();p.setDefaultTimeout(5000);p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>x.type()==='error'&&errs.push(x.text()));
await p.goto(`chrome-extension://${id}/panel.html`);await p.screenshot({path:S+'/1.png'});
await p.click('#sample');await p.waitForSelector('#findings button');await p.screenshot({path:S+'/2.png',fullPage:true});
const shot=async(q,n)=>{await p.fill('#ask',q);await p.press('#ask','Enter');await p.locator('#chart').screenshot({path:`${S}/${n}.png`});console.log(q,'=>',await p.locator('#chart h3').innerText(),'|',await p.locator('.answer').innerText())};
await shot('top 3 products by revenue','3');await shot('units distribution','4');await shot('units vs revenue','5');await shot('average revenue in West','6');await shot('tell me a joke','7');
await p.emulateMedia({colorScheme:'dark'});await p.fill('#ask','revenue over time');await p.press('#ask','Enter');await p.locator('#chart svg').hover();await p.screenshot({path:S+'/8.png'});await p.emulateMedia({colorScheme:'light'});
const dl=p.waitForEvent('download');await p.click('#csv');console.log('csv',(await dl).suggestedFilename());
await p.setInputFiles('#file',{name:'x.csv',mimeType:'text/csv',buffer:Buffer.from('k,v\na,1\nb,-3\nc,5')});await p.waitForFunction(()=>document.querySelector('#name').textContent==='x.csv');
const t=await c.newPage();await t.goto(`http://localhost:${srv.address().port}`);await t.bringToFront();
await p.evaluate(()=>document.querySelector('#scan').click());await p.waitForTimeout(800);
console.log('scan:',await p.locator('#name').innerText(),'|',await p.locator('#shape').innerText(),'|',await p.locator('#tables option').allInnerTexts(),'|',await p.locator('#notes').innerText());
await p.bringToFront();await p.screenshot({path:S+'/9.png',fullPage:true});
console.log('overflow',await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),'errors',errs);await c.close();srv.close();})().catch(e=>{console.error(e);process.exit(1)});
