const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert');const S=process.argv[2];
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.csv':'text/csv'};
(async()=>{const srv=http.createServer((q,r)=>{const f=path.join(__dirname,'../docs',q.url==='/'?'index.html':q.url);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',T[path.extname(f)]||'');r.end(fs.readFileSync(f))}).listen(0);
const b=await chromium.launch();const errs=[];
for(const [n,w,scheme] of [['w1',1200,'light'],['w2',360,'dark']]){const p=await b.newPage({viewport:{width:w,height:850},colorScheme:scheme});p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));await p.route(/googleapis|gstatic/,r=>r.abort());
await p.goto(`http://localhost:${srv.address().port}/`,{waitUntil:'domcontentloaded'});await p.waitForSelector('#findings li');assert.equal(await p.evaluate(()=>scrollY),0);await p.screenshot({path:`${S}/${n}.png`,fullPage:true});
await p.fill('#paste','12, 45, 78, 33, 21');await p.click('#analyze');await p.waitForFunction(()=>document.querySelector('#name').textContent==='Your data');console.log(await p.innerText('#shape'),'|',await p.innerText('#chart h3'),'|',await p.innerText('#columns'));
await p.fill('#paste','Month, Sales\nJan 2026, 120\nFeb 2026, 145\nMar 2026, 190\nApr 2026, 230');await p.click('#analyze');await p.waitForFunction(()=>/4 rows/.test(document.querySelector('#shape').textContent));console.log(await p.innerText('#findings'));
await p.fill('#paste','');await p.click('#analyze');console.log(await p.innerText('#message'));
await p.fill('#ask','zzz');await p.press('#ask','Enter');assert.equal(await p.getByText('Ask Claude').count(),0);
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await p.close();}
console.log('site errors',errs);await b.close();srv.close()})().catch(e=>{console.error(e);process.exit(1)});
