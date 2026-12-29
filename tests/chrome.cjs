/* Node 22+ with playwright-core and Chrome for Testing. Isolated test profile only.
   node chrome.cjs "path/to/chrome.exe" "path/to/temporary/workdir"
   Optional local JPEGs and preview portraits are described in README-tests.md. */
const hltv=require('./hltv.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const extension = path.resolve(process.argv[4] || path.join(__dirname, '../extension'));
const base = path.resolve(process.argv[3]);
const work = fs.mkdtempSync(path.join(base, 'trial-'));
const downloads = path.join(work, 'downloads');
fs.mkdirSync(downloads);
console.log(work);
const match = '1-94262435-7528-4624-899a-7fd822e29eb7';
const url = 'https://www.faceit.com/en/cs2/room/' + match + '/scoreboard';
const players = ['Vortex','noxvv','lyra','drift-','Frosted','daze','Orbit','RYZEN','klutch','zeroX'];
const cdn = 'https://distribution.faceit-cdn.net/images/';
const samples = ['4c0783eb-4e1c-4548-8ded-9067e13e9e81.jpeg','af16c75c-407e-4b43-96e6-badf2646c806.jpeg'];
const sampleBytes = [];
const asset = i => cdn + samples[i%2] + '?width=30&height=30&fit=crop';
const custom = i => 'https://assets.faceit-cdn.net/'+(i>5?'users_avatars':'avatars')+'/player-'+i+'.jpeg';
const img = '<img alt="avatar" src="' + cdn + 'decoy.jpeg">';
function fixture(mode) {
  const p = players.slice();
  if (mode==='duplicate') p[9]=p[0];
  if (mode==='short') p.pop();
  const rows=p.map((name,i)=>{
    let src=mode==='showcase'?custom(i):asset(i);
    if(mode==='partial') {
      if(i===0) src=cdn+'default-avatar.png';
      if(i===1) src=cdn+'broken.jpeg';
      if(i===2) src='https://untrusted.invalid/avatars/photo.png';
    }
    const user=i===1 ? '<a href="/en/players/noxvv">nox…</a>' : '<span>'+name+'</span>';
    let photo=mode==='mixed'
      ? '<img aria-label="avatar" src="'+custom(i)+'?w=30" srcset="'+custom(i)+'?w=30 30w, '+custom(i)+'?w=512 512w">'
      : '<img alt="avatar" src="'+src+'">';
    if(mode==='mixed' && i>5) {
      const origin=i%2?'https://faceit.com':'https://www.faceit.com';
      const label=name+(i%2?'’':"'")+'s avatar';
      photo='<img alt="'+label+'" src="'+origin+'/_next/image?url='+encodeURIComponent(custom(i))+'&w=30">';
    }
    return '<tr><td><svg></svg><div><img alt="Frame" src="'+cdn+'other.jpeg">'+photo+user+
      (i===9?'<span>KICKED</span>':'')+'</div></td><td><img alt="Skill level 10" src="'+cdn+'skill.jpeg">3500</td><td>2.3</td><td>13</td><td>9</td></tr>';
  });
  const table=(rows,team)=>(team?'<section data-team="'+team+'">'+img+team+'<span>Team avg</span><span data-testid="team-score">'+(team==='team_Vortex'?13:9)+'</span></section>':'')+'<table><thead><tr><th>Player</th><th>Rank</th><th>Rating</th><th>K</th><th>D</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  return '<!doctype html><meta charset="utf-8"><aside>'+img+'Unrelated</aside><div>'+img+'noxvv Most Kills</div>'+
    (mode==='combined'?table(rows,''):table(rows.slice(0,5),'team_Vortex')+table(rows.slice(5),'team_Orbit'))+
    '<table><tr><td>'+img+'Someone</td><td>1</td><td>1</td></tr></table>';
}
(async()=>{
  // Chrome's CDP override discards extension-specified subdirectories. Give this
  // disposable profile its own Downloads directory and exercise the normal path.
  const profile=path.join(work,'profile','Default');
  fs.mkdirSync(profile,{recursive:true});
  fs.writeFileSync(path.join(profile,'Preferences'),JSON.stringify({download:{default_directory:downloads}}));
  const context=await chromium.launchPersistentContext(path.join(work,'profile'), {
    executablePath:path.resolve(process.argv[2]), headless:true,
    args:['--enable-unsafe-extension-debugging','--disable-extensions-except='+extension,'--load-extension='+extension],
    acceptDownloads:'internal-browser-default'
  });
  try {
    const page=context.pages()[0];
    const root=await context.browser().newBrowserCDPSession();
    await root.send('Browser.setDownloadBehavior',{behavior:'default'});
    const sw=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:5000});
    const id=new URL(sw.url()).host;
    console.log(await root.send('Browser.getVersion').then(r=>r.product),id);
    for (const [i, file] of samples.entries()) {
      const sample=path.join(base,file);
      if (fs.existsSync(sample)) sampleBytes.push(fs.readFileSync(sample));
      else sampleBytes.push(Buffer.from(await page.evaluate(i=>{
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=160;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle=i?'#5b4acd':'#ed7228';
        ctx.fillRect(0,0,160,160);
        return canvas.toDataURL('image/jpeg').split(',')[1];
      },i),'base64'));
    }
    const assets=await hltv.media(page);
    let mode='full';
    const requests=[];
    let mixed=[];
    context.on('response', async res=>{
      const idx=samples.findIndex(f=>cdn+f===res.url());
      if (idx!==-1 && res.request().serviceWorker() && mode==='full' && process.env.LIVE==='1') {
        const bytes=await res.body();
        console.log('CDN',idx,bytes.length);
        sampleBytes[idx]=bytes;
      }
    });
    await context.route('**/*', async route=>{
      const request=route.request(), u=request.url();
      if(request.resourceType()==='document') return route.fulfill({contentType:'text/html',body:[hltv.url,hltv.secondURL].includes(u) ? hltv.fixture(mode) : fixture(mode)});
      if(request.serviceWorker()){
        requests.push(u);
        if(assets.has(u)) return route.fulfill(assets.get(u));
        if(mode==='showcase'){
          const i=players.findIndex((_,i)=>u===custom(i));
          if(i>=0) {
            await new Promise(resolve=>setTimeout(resolve,150));
            if(failures.has(i)) return route.fulfill({status:503,body:''});
            return route.fulfill({contentType:'image/jpeg',body:photos[i]});
          }
        }
        if(mode==='mixed'){
          if(u===custom(0)) return route.fulfill({status:404,body:''});
          const i=players.findIndex((_,i)=>u===custom(i)+(i===0?'?w=512':''));
          if(i>=0) return route.fulfill({contentType:'application/octet-stream',body:mixed[i]});
        }
        const idx=samples.findIndex(f=>cdn+f===u);
        if(idx!==-1){
          if(process.env.LIVE==='1' && mode==='full') return route.continue();
          return route.fulfill({contentType:'image/jpeg',body:sampleBytes[idx]});
        }
        if(u===cdn+'broken.jpeg') return route.fulfill({contentType:'image/jpeg',body:'<html>Not an image</html>'});
      }
      return route.abort();
    });
    const {targetInfos}=await root.send('Target.getTargets',{filter:[{type:'tab'}]});
    assert.equal(targetInfos.length,1);
    const targetId=targetInfos[0].targetId;
    const click=()=>root.send('Extensions.triggerAction',{id,targetId});
    // Chrome exposes toolbar popups as separate page targets, outside Playwright's
    // tab list. Attach before the popup runs and serve its preview requests locally.
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const popupUrl = 'chrome-extension://' + id + '/popup.html';
    let seq=0, session, error;
    const calls=new Map();
    function cdp(method, params={}, sessionId=session) {
      return new Promise((resolve,reject)=>{
        const id=++seq;
        calls.set(id,{resolve,reject});
        root.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method,params})}).catch(reject);
      });
    }
    const photos=players.map((_,i)=>process.env.PORTRAITS ?
      fs.readFileSync(path.join(process.env.PORTRAITS,i+'.jpg')) : sampleBytes[i%2]);
    root.on('Target.receivedMessageFromTarget', ({sessionId,message})=>{
      const {id,method,params,result,error:failure}=JSON.parse(message);
      if (id && calls.has(id)) {
        const c=calls.get(id);
        calls.delete(id);
        if (failure) c.reject(new Error(failure.message)); else c.resolve(result);
      }
      if(method==='Fetch.requestPaused'){
        const u=new URL(params.request.url);
        if(assets.has(u.href)) {
          const {body,contentType}=assets.get(u.href);
          cdp('Fetch.fulfillRequest',{requestId:params.requestId,responseCode:200,
            responseHeaders:[{name:'Content-Type',value:contentType}],body:body.toString('base64')},sessionId).catch(()=>{});
          return;
        }
        const i=players.findIndex((_,i)=>u.pathname==='/avatars/player-'+i+'.jpeg'||u.pathname==='/users_avatars/player-'+i+'.jpeg');
        const data=i>=0 ? photos[i] : sampleBytes[samples.indexOf(u.pathname.split('/').pop())];
        cdp('Fetch.fulfillRequest',{requestId:params.requestId,responseCode:data?200:404,
          responseHeaders:[{name:'Content-Type',value:'image/jpeg'}],body:data?.toString('base64')||''},sessionId).catch(()=>{});
      }
      if(method==='Runtime.exceptionThrown') error=params.exceptionDetails.exception?.description||params.exceptionDetails.text;
    });
    const evaluate=async expression=>{
      const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
      if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
      return r.result.value;
    };
    async function until(predicate,timeout=12000) {
      const end=Date.now()+timeout;
      do {
        if(error) throw Error(error);
        if(await predicate()) return;
        await pause(80);
      } while(Date.now()<end);
      throw Error('Timeout: '+ predicate);
    }
    const waitFor=expression=>until(()=>evaluate(expression)).catch(async e=>{console.log(expression,await evaluate('document.body.innerText'));await shot('failed');throw e});
    const press=(selector,index=0)=>evaluate('document.querySelectorAll('+JSON.stringify(selector)+')['+index+'].click()');
    async function openPopup(source='faceit'){
      session=null;
      await click();
      let target;
      await until(async()=> {
        const {targetInfos}=await root.send('Target.getTargets');
        target=targetInfos.find(t=>t.type==='page' && t.url===popupUrl);
        return target;
      });
      session=(await root.send('Target.attachToTarget',{targetId:target.targetId,flatten:false})).sessionId;
      await cdp('Fetch.enable',{patterns:[{urlPattern:'https://*'}]});
      await cdp('Runtime.enable');

      await waitFor('document.readyState==="complete" && !!document.querySelector("#save")');
      assert.equal(await evaluate('document.querySelector("#chooser").hidden'),false);
      if (source) await press('#'+source);
    }
    async function shot(name) {
      if (['chooser','preview','hltv'].includes(name)) {
        const size=await evaluate('[innerWidth,innerHeight,document.body.scrollWidth,document.body.scrollHeight]');
        console.log(name,size);
        assert.ok(size[0]<=380 && size[1]<=370 && size[0]>=size[2] && size[1]>=size[3]);
      }
      const snap=await cdp('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(work,name+'.png'),Buffer.from(snap.data,'base64'));
    }


    // Check Chrome's real root after every action, including repeats.
    const seen = new Set();
    function newFolder(prefix) {
      const added=fs.readdirSync(downloads).filter(f=>!seen.has(f));
      assert.equal(added.length,1,'expected exactly one new folder, got '+added.join(', '));
      const [name]=added;
      assert.ok(name.startsWith(prefix+' - '),name);
      assert.match(name,/ - \d{4}-\d\d-\d\d \d\d-\d\d-\d\d [a-f0-9]{6}$/);
      seen.add(name);
      return path.join(downloads,name);
    }
    const teamPrefix='team_Vortex vs team_Orbit';
    const hltvPrefix='FURIA vs Spirit';
    let folder;
    async function closed() {
      await until(async()=>!(await sw.evaluate(async()=> (await chrome.runtime.getContexts({contextTypes:['POPUP']})).length)));
    }
    async function closePopup() {
      await evaluate('setTimeout(()=>window.close(),20)');
      await closed();
    }
    const selectorText=s=>evaluate('document.querySelector('+JSON.stringify(s)+').innerText');
    const ready=()=>waitFor('!document.querySelector("#roster").hidden && document.querySelectorAll(".zoom:not([hidden])").length===10');
    const saved=n=>waitFor('document.querySelector("#status").innerText==='+JSON.stringify(n+(n===1?' avatar saved':' avatars saved')));
    const failures=new Set();
    mode='hltv';
    requests.length=0;
    await page.goto(hltv.url);
    await openPopup(null);
    await pause(200);
    await shot('chooser');
    assert.ok(await evaluate('Array.from(document.querySelectorAll("#chooser img")).every(i=>i.complete&&i.naturalWidth>0)'));
    assert.equal(requests.length,0);
    assert.equal(await evaluate('document.querySelectorAll(".card").length'),0);
    await press('#faceit');
    await waitFor('!document.querySelector("#again").hidden');
    await press('#back');
    assert.equal(await evaluate('document.querySelector("#chooser").hidden'),false);
    await press('#hltv');
    await waitFor('document.querySelectorAll(".zoom:not([hidden])").length+document.querySelectorAll(".missing").length===22');
    await pause(200);
    await shot('hltv');
    assert.equal(await evaluate('document.querySelector("#siteMark").getAttribute("src")'),'hltv.png');
    assert.ok(await evaluate('document.querySelector("#siteMark").naturalWidth>0'));
    await press('.portrait .zoom',2);
    await waitFor('document.querySelector("#preview[open] img").naturalWidth>0');
    assert.equal(await selectorText('#preview h2'),'KSCERATO');
    await press('#preview .dismiss');
    assert.ok(await evaluate('innerWidth<=800 && innerHeight<=600 && document.body.offsetHeight<=innerHeight'));
    assert.equal(await evaluate('document.querySelectorAll(".zoom:not([hidden])").length'),22);
    assert.equal(await selectorText('#save'),'Download all 22');
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".flag .name"),el=>el.innerText)'),hltv.players.map(p=>p[0]));
    await press('[data-filter=portrait]');
    assert.equal(await selectorText('#save'),'Download 10');
    await press('.portrait .pick',1);
    assert.equal(await selectorText('#save'),'Download 9');
    await press('[data-filter=logo]');
    assert.equal(await selectorText('#save'),'Download 2');
    await press('[data-filter=flag]');
    assert.equal(await selectorText('#save'),'Download 10');
    await press('.flag .pick');
    assert.equal(await selectorText('#save'),'Download 9');
    await press('.flag .zoom');
    await waitFor('document.querySelector("#preview[open] img").naturalWidth>0');
    assert.ok(await evaluate('document.querySelector("#preview img").naturalWidth>document.querySelector("#preview img").naturalHeight'));
    await shot('flag');
    await press('#preview .dismiss');
    await press('[data-filter=all]');
    await press('#save');
    await waitFor('!document.querySelector("progress").hidden');
    await press('#back');
    assert.ok(await evaluate('!document.querySelector("#chooser").hidden'));
    await press('#hltv');
    await waitFor('document.querySelector("#status").innerText==="22 files saved"');
    const dir=newFolder(hltvPrefix);
    assert.equal(fs.readdirSync(path.join(dir,'portraits')).length,10);
    for (const [i,[nick]] of hltv.players.entries())
      assert.deepEqual(fs.readFileSync(path.join(dir,'portraits',nick+'.png')),assets.get(hltv.portraitURL(i)).body);
    assert.equal(fs.readdirSync(path.join(dir,'logos')).length,2);
    assert.equal(fs.readdirSync(path.join(dir,'flags')).length,10);
    for(const team of hltv.teams)
      assert.deepEqual(fs.readFileSync(path.join(dir,'logos',team+'.svg')),assets.get(hltv.logoURL(team)).body);
    for(const [nick,cc] of hltv.players)
      assert.deepEqual(fs.readFileSync(path.join(dir,'flags',nick+'.png')),assets.get(hltv.flagURL(cc)).body);
    assert.ok(requests.every(u=>assets.has(u)));
    console.log('Chooser, back, two logos and ten per-player flags matched bytes');
    await closePopup();
    mode='raster';
    await page.goto(hltv.secondURL);
    await openPopup('hltv');
    await waitFor('document.querySelectorAll(".zoom:not([hidden])").length===22');
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".logo img,.flag img"),i=>[i.naturalWidth,i.naturalHeight])'),
      Array.from({length:12},(_,i)=>i%6===0?[300,280]:[30,20]));

    await press('[data-filter=logo]');
    await press('#save');
    await waitFor('document.querySelector("#status").innerText==="2 files saved"');
    const dir2=newFolder('Alpha vs Beta');
    assert.deepEqual(fs.readdirSync(dir2),['logos']);
    for (const team of ['Alpha','Beta'])
      assert.deepEqual(fs.readFileSync(path.join(dir2,'logos',team+'.png')),assets.get(hltv.pngURL(team)).body);
    await press('[data-filter=flag]');
    await press('#save');
    await waitFor('document.querySelector("#status").innerText==="10 files saved"');
    const flagDir=newFolder('Alpha vs Beta');
    assert.deepEqual(fs.readdirSync(flagDir),['flags']);
    for (const [i,[nick,cc]] of hltv.players.entries())
      assert.deepEqual(fs.readFileSync(path.join(flagDir,'flags',(i<2?'M'+(i+1):nick)+'.gif')),assets.get(hltv.flagURL('test-'+cc)).body);
    await press('[data-filter=portrait]');
    await press('#save');
    await waitFor('document.querySelector("#status").innerText==="10 files saved"');
    const portraitDir=newFolder('Alpha vs Beta');
    assert.deepEqual(fs.readdirSync(portraitDir),['portraits']);
    assert.deepEqual(fs.readFileSync(path.join(portraitDir,'portraits','M1.png')),assets.get(hltv.portraitURL(0)).body);
    console.log('Second match, transparent PNG originals, GIF proportions and separate category downloads passed');
    await closePopup();
    mode='missing';
    await page.goto(hltv.url);
    await openPopup('hltv');
    await waitFor('document.querySelectorAll(".missing").length===2');
    await press('[data-filter=flag]');
    await press('#save');
    await waitFor('document.querySelector("#save").innerText==="Retry 1 failed"');
    const retryDir=newFolder(hltvPrefix);
    assert.equal(fs.readdirSync(path.join(retryDir,'flags')).length,9);

    await page.evaluate(url=>{
      const row=[...document.querySelectorAll('#all-content .totalstats tr')].find(r=>r.textContent.includes("donk"));
      const img=document.createElement('img');
      img.className='flag'; img.src=url;
      row.cells[0].prepend(img);
    },hltv.flagURL('RU'));
    await press('#save');
    await waitFor('document.querySelector("#status").innerText==="1 file saved"');
    assert.equal(fs.readdirSync(path.join(retryDir,'flags')).length,10);
    assert.equal(fs.readdirSync(downloads).length,seen.size);
    await closePopup();
    mode='absent';
    await page.goto(hltv.url);
    await openPopup('hltv');
    await waitFor('document.querySelector("#empty p").innerText.includes("All maps")');
    await closePopup();
    await page.goto(url);
    await openPopup('hltv');
    await waitFor('document.querySelector("#empty h2").innerText.includes("Open an HLTV")');
    await closePopup();
    console.log('HLTV missing flags, missing stats and wrong page passed');
    mode='showcase';
    requests.length=0;
    await page.goto(url);
    await openPopup();
    await ready();
    await pause(250);
    assert.equal(await selectorText('#save'),'Download all 10');
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".name"),el=>el.innerText)'),players);
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".score"),el=>el.innerText)'),['13','9']);
    assert.ok(await evaluate('innerHeight<=600 && innerWidth<=800 && document.body.offsetHeight<=innerHeight'));
    await shot('preview');
    assert.equal(await evaluate('document.querySelector("#siteMark").getAttribute("src")'),'faceit.svg');
    assert.ok(await evaluate('document.querySelector("#siteMark").naturalWidth>0'));
    await press('.zoom');
    await waitFor('document.querySelector("#preview[open] img").naturalWidth>0');
    assert.equal(await selectorText('#preview h2'),players[0]);
    await shot('zoom');
    await press('#preview .dismiss');
    await press('#secondary');
    assert.ok(await evaluate('document.querySelector("#save").disabled'));
    await press('.team-head button',1);
    assert.equal(await selectorText('#save'),'Download 5');
    await press('.pick',7);
    assert.equal(await selectorText('#save'),'Download 4');
    await shot('selection');
    await press('#save');
    await waitFor('!document.querySelector("progress").hidden');
    await shot('progress');
    await saved(4);
    await shot('success');
    folder=newFolder(teamPrefix);
    const indices=[5,6,8,9];
    assert.deepEqual(requests.slice().sort(),indices.map(custom).sort());
    assert.deepEqual(fs.readdirSync(folder).sort(),indices.map(i=>players[i]+'.jpg').sort());
    for (const i of indices) assert.ok(fs.readFileSync(path.join(folder,players[i]+'.jpg')).equals(photos[i]));
    console.log('Popup selection, score, preview, progress and saved bytes passed');
    await press('.zoom',0);
    await press('#single');
    await saved(1);
    const single=newFolder(teamPrefix);
    assert.deepEqual(fs.readdirSync(single),[players[0]+'.jpg']);
    assert.ok(fs.readFileSync(path.join(single,players[0]+'.jpg')).equals(photos[0]));
    await press('.team-head button',1);
    failures.add(0);
    failures.add(6);
    await press('#save');
    await waitFor('document.querySelector("#save").innerText==="Retry 2 failed"');
    assert.equal(await selectorText('#status'),'4 saved · 2 failed');
    const partialDir=newFolder(teamPrefix);
    await shot('partial');
    await press('#secondary');
    assert.match(await selectorText('#failures ul'),/HTTP 503/);
    await press('#failures .dismiss');
    failures.clear();
    requests.length=0;
    await press('#save');
    await saved(2);
    assert.equal(fs.readdirSync(downloads).length,seen.size);
    assert.equal(fs.readdirSync(partialDir).length,6);
    assert.deepEqual(requests.slice().sort(),[custom(0), custom(6)].sort());
    await press('#reload');
    await ready();
    await press('#save');
    await waitFor('!document.querySelector("progress").hidden');
    await closePopup();
    await until(async()=> (await sw.evaluate(async()=>{
      const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      return chrome.action.getTitle({tabId:tab.id});
    })).includes('10 avatars saved'));
    folder=newFolder(teamPrefix);
    assert.equal(fs.readdirSync(folder).length,10);
    console.log('Single save, partial failure, retry only failures and popup close passed');
    mode='wrong';
    await page.goto('https://example.org/');
    await openPopup();
    await waitFor('document.querySelector("#empty h2").innerText.includes("Open a FACEIT")');
    await shot('wrong');
    await closePopup();
    mode='combined';
    await page.goto(url.replace('/scoreboard','/overview'));
    await openPopup();
    await waitFor('!document.querySelector("#stats").hidden');
    await shot('overview');
    await evaluate('setTimeout(()=>document.querySelector("#stats").click(),20)');
    await closed();
    await page.waitForURL(url);
    await openPopup();
    await ready();
    assert.equal(await evaluate('document.querySelectorAll(".team").length'),1);
    assert.equal(await evaluate('document.querySelectorAll(".score").length'),0);
    await closePopup();
    console.log('Wrong page and combined roster passed');
    async function test(state,expected,location=url) {
      mode=state;
      requests.length=0;
      await page.goto(location);
      if(mode==='mixed'){
        const colors=await page.evaluate(()=>Array.from({length:10},(_,i)=>{
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=96+i;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle='hsl('+i*30+',80%,50%)';
          ctx.fillRect(0,0,110,110);
          return canvas.toDataURL(i%2?'image/webp':'image/png').split(',')[1];
        }));
        mixed=colors.map(data=>Buffer.from(data,'base64'));
      }
      await page.bringToFront();
      await pause(150);
      await openPopup();
      if(expected==='!'){
        await waitFor(state==='wrong' ? '!document.querySelector("#stats").hidden' : '!document.querySelector("#again").hidden');
        assert.equal(requests.length,0);
        await closePopup();
        return;
      }
      await waitFor('!document.querySelector("#quick").disabled');
      await press('#quick');
      await waitFor('!document.querySelector("progress").hidden');
      if (state==='full') await press('#quick');
      await waitFor('document.querySelector("progress").hidden');
      const last=await sw.evaluate(async()=>{
        const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
        return {text:await chrome.action.getBadgeText({tabId:tab.id}),title:await chrome.action.getTitle({tabId:tab.id})};
      });
      assert.equal(last.text,expected);
      if(expected==='10') assert.match(last.title,/10 avatars saved/);
      if(state==='partial') {
        assert.ok(last.title.startsWith('7/10 saved to '));
        assert.ok(['Vortex','noxvv','lyra'].every(n=>last.title.includes(n)));
        assert.equal(await selectorText('#save'),'Retry 3 failed');
      }
      await closePopup();
      if(state==='mixed') {
        assert.equal(requests.length,11);
        assert.ok(requests.includes(custom(0)+'?w=512'));
      } else assert.ok(requests.every(u=>samples.some(f=>cdn+f===u)||u===cdn+'broken.jpeg'));
    }
    await test('full','10');
    folder=newFolder(teamPrefix);
    console.log(await sw.evaluate(async()=> (await chrome.downloads.search({limit:1}))[0].filename));
    assert.deepEqual(fs.readdirSync(folder).sort(),players.map(p=>p+'.jpg').sort());
    for (const [i,n] of players.entries()){
      const actual=fs.readFileSync(path.join(folder,n+'.jpg'));
      assert.ok(actual.equals(sampleBytes[i%2]),n+' mismatches CDN original');
    }
    console.log('All ten filenames and byte comparisons passed');
    await test('combined','10');
    const combinedFolder=newFolder('Vortex lobby 94262435');
    assert.deepEqual(fs.readdirSync(combinedFolder).sort(),players.map(p=>p+'.jpg').sort());
    await test('partial','7');
    assert.equal(fs.readdirSync(newFolder(teamPrefix)).length,7);
    assert.equal(fs.readdirSync(folder).length,10);
    await test('short','!');
    await test('duplicate','!');
    await test('wrong','!',url.replace('/scoreboard','/overview'));
    assert.equal(fs.readdirSync(folder).length,10);
    await test('mixed','10');
    folder=newFolder(teamPrefix);
    for (const [i,n] of players.entries())
      assert.ok(fs.readFileSync(path.join(folder,n+(i%2?'.webp':'.png'))).equals(mixed[i]));
    assert.equal(fs.readdirSync(folder).length,10);
    assert.deepEqual(fs.readdirSync(downloads).sort(),[...seen].sort());
    console.log('Verified unique Downloads folders', [...seen]);
    console.log('Ten distinct mixed-format fixtures and largest fallback passed');
    assert.equal(await sw.evaluate(()=>chrome.action.getPopup({})),popupUrl);
    console.log('PASS');
  } finally {await context.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
